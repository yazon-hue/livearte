import { and, asc, eq } from "drizzle-orm";
import { chromium } from "playwright";
import { schema, type Db } from "@livearte/db";
import {
  applyReply,
  bounceGuard,
  claimReplyForSending,
  dueReplies,
  failStuckReplies,
  handOffThread,
  markReplyFailed,
  markReplySent,
  replyContext,
  replyEmailText,
  saveReplyDraft,
  claimForSending,
  draftContext,
  dueOutreach,
  enqueueDraft,
  enqueueTask,
  failStuckSends,
  loadOutreachSettings,
  markOutreachFailed,
  markOutreachSent,
  outreachEmailText,
  outreachLetterHtml,
  placesCallsLeft,
  prospectsToDraft,
  quickClassify,
  raiseEscalation,
  resolveEscalation,
  recordApiCall,
  recordDiscoveredPlace,
  recordInbound,
  recordResearch,
  saveOutreachDraft,
  scheduleFollowUps,
  TASK_TYPES,
  unhandledInbound,
  unresearchedProspects,
  type ResearchResult,
  type Task,
} from "@livearte/core";
import { answerReply, claudeCaller, classifyReply, draftOutreach, MissingCredentialError, type ModelCaller } from "@livearte/agents";
import {
  companiesHouse,
  distanceKm,
  googlePlaces,
  IntegrationRejectedError,
  MissingIntegrationError,
  outreachInbox,
  outreachMailer,
  pageSpeed,
  stannpLetters,
  visitSite,
  type CompaniesHouseApi,
  type LetterService,
  type OutreachInbox,
  type OutreachMailer,
  type PlacesApi,
  type SiteVisit,
  type SpeedResult,
} from "@livearte/integrations";
import type { TaskHandler } from "./dispatcher";

/**
 * Prospecting and outreach (M6). Each outside service is built on first use, so a missing key
 * stops only the work that needs it and tells the owner, rather than stopping the worker.
 */
export interface OutreachDeps {
  call: ModelCaller;
  places: () => PlacesApi;
  companies: () => CompaniesHouseApi;
  speed: (url: string) => Promise<SpeedResult>;
  visit: (website: string) => Promise<SiteVisit>;
  mailer: () => OutreachMailer;
  inbox: () => OutreachInbox;
  letters: () => LetterService;
  renderPdf: (html: string) => Promise<Buffer>;
  portalUrl: () => string;
}

const lazy = <T>(make: () => T): (() => T) => {
  let v: T | undefined;
  return () => (v ??= make());
};

export async function renderPdf(html: string): Promise<Buffer> {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: "load" });
    return await page.pdf({ format: "A4", printBackground: true, preferCSSPageSize: true });
  } finally {
    await browser.close();
  }
}

export function productionOutreach(db: Db, portalUrl: string | undefined): OutreachDeps {
  const speed = pageSpeed();
  return {
    call: claudeCaller(db),
    places: lazy(() => googlePlaces()),
    companies: lazy(() => companiesHouse()),
    speed: (u) => speed.run(u),
    visit: (w) => visitSite(w),
    mailer: lazy(() => outreachMailer()),
    inbox: lazy(() => outreachInbox()),
    letters: lazy(() => stannpLetters()),
    renderPdf,
    portalUrl: () => {
      if (!portalUrl) throw new MissingIntegrationError("PUBLIC_PORTAL_URL", "opt-out links and the privacy notice link in outreach");
      return portalUrl;
    },
  };
}

/** A missing key becomes one owner escalation (per key) and stops only this piece of work. */
async function needs<T>(db: Db, what: string, fn: () => Promise<T>): Promise<T | null> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof MissingIntegrationError || err instanceof MissingCredentialError) {
      await raiseEscalation(db, { kind: "missing_credential", summary: `${err.message}. ${what} is waiting for it.`, dedupeKey: `credential:${err.variable}` });
      return null;
    }
    throw err;
  }
}

/**
 * A key the service turns down becomes one owner alert (per key), not a new error each time.
 * The task still fails and retries with backoff, so the waiting work carries on once the key is fixed,
 * and the first lookup that works closes the alert.
 */
async function rejectedKeyAlert<T>(db: Db, variable: string, fn: () => Promise<T>): Promise<T> {
  let result: T;
  try {
    result = await fn();
  } catch (err) {
    if (err instanceof IntegrationRejectedError) {
      await raiseEscalation(db, {
        kind: "credential_rejected",
        summary: `${err.service} is turning down ${err.variable} (HTTP ${err.status}), so prospect research is waiting. Copy the key again from the ${err.service} developer site and paste it into ${err.variable} on the Railway worker, with no quotes or spaces. Waiting research retries by itself once it works.`,
        dedupeKey: `credential-rejected:${err.variable}`,
      });
    }
    throw err;
  }
  // The key works again: close the alert so it doesn't sit open.
  await resolveEscalation(db, `credential-rejected:${variable}`);
  return result;
}

/* ───────────────────────────── Discovery (daily) ───────────────────────────── */

/**
 * Find up to the day's quota of new local businesses in the target sectors, a few searches a day
 * in rotation, inside the Google Places call cap. Each new one gets a research task.
 */
export async function runDiscovery(db: Db, deps: OutreachDeps, now = new Date()): Promise<{ searched: number; added: number; known: number; outOfArea: number }> {
  const s = await loadOutreachSettings(db);
  const out = { searched: 0, added: 0, known: 0, outOfArea: 0 };
  if (s.mode === "off") return out;
  const queries = s.sectors.flatMap((sec) => sec.queries.map((q) => ({ sector: sec.key, text: `${q} near ${s.area.label.split(" and ")[0]}` })));
  if (!queries.length) return out;
  const places = await needs(db, "Finding new prospects", async () => deps.places());
  if (!places) return out;
  const day = Math.floor(now.getTime() / 86_400_000);
  for (let i = 0; i < queries.length && out.added < s.discoveryPerDay; i++) {
    const q = queries[(day * 3 + i) % queries.length]!;
    let pageToken: string | undefined;
    for (let page = 0; page < 3 && out.added < s.discoveryPerDay; page++) {
      if ((await placesCallsLeft(db, now)) <= 0) {
        await raiseEscalation(db, { kind: "places_cap", summary: "This month's Google Places allowance is used up; discovery resumes next month.", dedupeKey: `places_cap:${now.toISOString().slice(0, 7)}` });
        return out;
      }
      const res = await places.search({ text: q.text, lat: s.area.lat, lng: s.area.lng, radiusM: s.area.radiusKm * 1000, pageToken });
      await recordApiCall(db, "google_places", "text_search_enterprise");
      out.searched++;
      for (const hit of res.places) {
        if (out.added >= s.discoveryPerDay) break;
        if (!hit.operational) continue;
        if (hit.lat === null || hit.lng === null || distanceKm(s.area, { lat: hit.lat, lng: hit.lng }) > s.area.radiusKm) {
          out.outOfArea++;
          continue;
        }
        const r = await recordDiscoveredPlace(db, { placeId: hit.id, website: hit.website, sector: q.sector });
        if (r.outcome === "new") out.added++;
        else out.known++;
      }
      if (!res.nextPageToken) break;
      pageToken = res.nextPageToken;
    }
  }
  // Research that never got done (a task lost before M6's queue existed, say) is picked up again.
  for (const id of await unresearchedProspects(db, 50)) {
    await enqueueTask(db, { type: TASK_TYPES.researchProspect, agent: "business_development", entityType: "account", entityId: id, idempotencyKey: `research:${id}` });
  }
  return out;
}

/* ───────────────────────────── Research and drafting (tasks) ───────────────────────────── */

export async function researchAccount(db: Db, deps: OutreachDeps, accountId: string, now = new Date()) {
  const [acc] = await db.select().from(schema.accounts).where(eq(schema.accounts.id, accountId));
  if (!acc || acc.prospectStatus !== "discovered") return { skipped: acc?.prospectStatus ?? "missing" };
  let result: ResearchResult;
  if (!acc.domain) {
    result = { audit: { status: "no_site", emails: [], companyNumber: null, siteName: null }, company: null };
  } else {
    const v = await deps.visit(acc.domain);
    const speed = v.status === "ok" && v.finalUrl ? await deps.speed(v.finalUrl) : { performance: null, lcpMs: null };
    let company = null;
    if (v.facts?.companyNumber) {
      const ch = await needs(db, "Checking companies on Companies House (which decides who may be emailed)", async () => deps.companies());
      if (ch) company = await rejectedKeyAlert(db, "COMPANIES_HOUSE_API_KEY", () => ch.profile(v.facts!.companyNumber!));
    }
    result = {
      audit: {
        status: v.status,
        url: v.finalUrl ?? acc.domain,
        httpStatus: v.httpStatus,
        https: v.https,
        mobileViewport: v.facts?.mobileViewport ?? null,
        performance: speed.performance,
        lcpMs: speed.lcpMs,
        copyrightYear: v.facts?.copyrightYear ?? null,
        hasContactForm: v.facts?.hasContactForm ?? null,
        emails: v.facts?.emails ?? [],
        companyNumber: v.facts?.companyNumber ?? null,
        siteName: v.facts?.siteName ?? null,
        error: v.error,
      },
      company,
    };
  }
  return db.transaction((tx) => recordResearch(tx, accountId, result, now));
}

export async function draftFor(db: Db, deps: OutreachDeps, accountId: string, step: number, taskId?: string) {
  const ctx = await draftContext(db, accountId, step);
  if (!ctx) return { skipped: "not eligible, or already drafted" };
  if (ctx.channel === "letter" && !ctx.businessName) {
    // Their name, looked up now for the letter and not kept (Google's terms).
    const [acc] = await db.select({ placeId: schema.accounts.placeId }).from(schema.accounts).where(eq(schema.accounts.id, accountId));
    const places = await needs(db, "Writing letters", async () => deps.places());
    if (!places || !acc?.placeId) return { skipped: "no way to look up their name" };
    if ((await placesCallsLeft(db)) <= 0) return { skipped: "Google Places allowance used up this month" };
    const addr = await places.address(acc.placeId);
    await recordApiCall(db, "google_places", "place_details_pro");
    if (!addr) return { skipped: "no postal address on their listing" };
    ctx.businessName = addr.name;
  }
  const { draft, problems } = await draftOutreach(deps.call, ctx, taskId);
  const saved = await saveOutreachDraft(db, ctx, draft, problems);
  return { messageId: saved?.id ?? null, status: saved?.status ?? "not saved", problems };
}

export function outreachHandlers(deps: OutreachDeps): Record<string, TaskHandler> {
  return {
    [TASK_TYPES.researchProspect]: (task: Task, { db }) => researchAccount(db, deps, task.entityId!),
    [TASK_TYPES.draftOutreach]: (task: Task, { db }) => draftFor(db, deps, task.entityId!, Number((task.payload as { step?: number }).step ?? 0), task.id),
    [TASK_TYPES.classifyReply]: async (task: Task, { db }) => {
      const { inboundId } = task.payload as { inboundId: string };
      const [msg] = await db.select().from(schema.inboundMessages).where(eq(schema.inboundMessages.id, inboundId));
      if (!msg || msg.handledAt) return { skipped: true };
      const r = await classifyReply(deps.call, { subject: msg.subject, text: msg.bodyText }, task.id);
      await db.transaction((tx) => applyReply(tx, inboundId, r.classification, r.summary));
      return r;
    },
    [TASK_TYPES.answerReply]: (task: Task, { db }) => answerFor(db, deps, String((task.payload as { inboundId: string }).inboundId), task.id),
  };
}

/**
 * The Sales agent answers one reply. Code already decided a person isn't needed (routeReply);
 * the agent may still hand off, and an answer that breaks the rules goes to the owner instead.
 */
export async function answerFor(db: Db, deps: OutreachDeps, inboundId: string, taskId?: string, now = new Date()) {
  const ctx = await replyContext(db, inboundId);
  if (!ctx) return { skipped: true };
  const a = await answerReply(deps.call, ctx, taskId);
  if (a.action === "handoff") {
    await db.transaction((tx) => handOffThread(tx, ctx.accountId, a.handoffReason ?? "the agent couldn't answer it", "agent:sales"));
    return { handedOff: a.handoffReason };
  }
  const row = await db.transaction((tx) =>
    saveReplyDraft(tx, { inboundId, subject: a.subject, body: a.body, claimsUsed: a.claimsUsed, quotePackage: a.quotePackage, theirName: a.theirName, problems: a.problems }, now),
  );
  return { replyId: row.id, status: row.status };
}

/**
 * Every five minutes: send answers that are due (agent answers in office hours, the owner's own
 * straight away). Each is re-checked first, and marked "sending" before it goes.
 */
export async function runReplyWindow(db: Db, deps: OutreachDeps, now = new Date()) {
  const out = { sent: 0, stopped: 0, failed: 0, quotes: 0, interrupted: await failStuckReplies(db, now) };
  const due = await dueReplies(db, now);
  if (!due.length) return out;
  const portal = await needs(db, "Answering replies", async () => deps.portalUrl());
  const mailer = portal && (await needs(db, "Answering replies", async () => deps.mailer()));
  if (!portal || !mailer) return out;
  for (const r of due) {
    const claimed = await db.transaction((tx) => claimReplyForSending(tx, r.id, now));
    if (!claimed) {
      out.stopped++;
      continue;
    }
    const [theirs] = await db.select().from(schema.inboundMessages).where(eq(schema.inboundMessages.id, claimed.inboundId));
    const [first] = await db
      .select({ id: schema.outreachMessages.id, providerRef: schema.outreachMessages.providerRef })
      .from(schema.outreachMessages)
      .where(and(eq(schema.outreachMessages.accountId, claimed.accountId), eq(schema.outreachMessages.status, "sent")))
      .orderBy(asc(schema.outreachMessages.sentAt))
      .limit(1);
    const messageId = `<reply-${claimed.id}@${mailer.address.split("@")[1]}>`;
    try {
      await mailer.send({
        to: claimed.toEmail,
        subject: claimed.subject,
        text: replyEmailText(claimed.body, portal, first?.id ?? null),
        messageId,
        unsubscribeUrl: first ? `${portal.replace(/\/$/, "")}/u/${first.id}` : null,
        inReplyTo: theirs?.providerRef ?? null,
        references: first?.providerRef ? [first.providerRef] : [],
      });
    } catch (err) {
      await markReplyFailed(db, claimed.id, (err as Error).message, notSent(err), now);
      out.failed++;
      continue;
    }
    const { quoteId } = await markReplySent(db, claimed.id, messageId, now);
    out.sent++;
    if (quoteId) out.quotes++;
  }
  return out;
}

/* ───────────────────────────── Daily plan, sending windows, inbox ───────────────────────────── */

/** 08:00: ask for today's first-contact drafts and due follow-ups; pause if bounces are high. */
export async function runOutreachPlan(db: Db, now = new Date()) {
  const s = await loadOutreachSettings(db);
  const paused = await bounceGuard(db, now);
  const ids = paused ? [] : await prospectsToDraft(db, now);
  for (const id of ids) await enqueueDraft(db, id, 0, s.mode === "live" ? "live" : "shadow");
  const followUps = paused ? { drafts: 0, closed: 0 } : await scheduleFollowUps(db, now);
  return { firstContactDrafts: ids.length, followUpDrafts: followUps.drafts, closed: followUps.closed, paused };
}

/**
 * Weekdays 09:30 and 13:30: send what's queued, within the warm-up cap and letter budget.
 * Every message is re-checked at the moment of sending (opt-outs, PECR, replies).
 */
export async function runOutreachWindow(db: Db, deps: OutreachDeps, now = new Date()) {
  const out = { sent: 0, letters: 0, stopped: 0, failed: 0, interrupted: await failStuckSends(db, now) };
  const due = await dueOutreach(db, now);
  if (!due.length) return out;
  const portal = await needs(db, "Outreach sending", async () => deps.portalUrl());
  if (!portal) return out;
  for (const m of due) {
    if (m.channel === "email") {
      const mailer = await needs(db, "Outreach email", async () => deps.mailer());
      if (!mailer) continue;
      const claimed = await db.transaction((tx) => claimForSending(tx, m.id, now));
      if (!claimed) {
        out.stopped++;
        continue;
      }
      const messageId = `<outreach-${m.id}@${mailer.address.split("@")[1]}>`;
      try {
        await mailer.send({
          to: claimed.message.toEmail!,
          subject: claimed.message.subject!,
          text: outreachEmailText(claimed.message, portal, claimed.account),
          messageId,
          unsubscribeUrl: `${portal.replace(/\/$/, "")}/u/${m.id}`,
        });
        await markOutreachSent(db, m.id, { providerRef: messageId }, now);
        out.sent++;
      } catch (err) {
        await markOutreachFailed(db, m.id, (err as Error).message, notSent(err), now);
        out.failed++;
      }
    } else {
      const letters = await needs(db, "Posting letters", async () => deps.letters());
      const places = letters && (await needs(db, "Posting letters", async () => deps.places()));
      if (!letters || !places) continue;
      const claimed = await db.transaction((tx) => claimForSending(tx, m.id, now));
      if (!claimed) {
        out.stopped++;
        continue;
      }
      try {
        const addr = claimed.account.placeId ? await places.address(claimed.account.placeId) : null;
        await recordApiCall(db, "google_places", "place_details_pro");
        if (!addr) {
          await markOutreachFailed(db, m.id, "No postal address on their Google listing", false, now);
          out.failed++;
          continue;
        }
        const pdf = await deps.renderPdf(outreachLetterHtml(claimed.message, portal, now));
        const r = await letters.send({ recipient: { company: addr.name, addressLines: addr.addressLines, town: addr.town, postcode: addr.postcode! }, pdf, idempotencyKey: m.id, test: false });
        await markOutreachSent(db, m.id, { providerRef: `stannp:${r.id}`, costPence: r.costPence }, now);
        const s = await loadOutreachSettings(db);
        if (r.costPence > s.letterMaxCostPence) {
          await raiseEscalation(db, { kind: "letter_cost", summary: `A letter cost £${(r.costPence / 100).toFixed(2)}, over your £${(s.letterMaxCostPence / 100).toFixed(2)} limit per letter. Check Stannp's prices.`, dedupeKey: "letter_cost" });
        }
        out.letters++;
      } catch (err) {
        await markOutreachFailed(db, m.id, (err as Error).message, false, now);
        out.failed++;
      }
    }
  }
  return out;
}

/** Every 5 minutes: read the outreach mailbox. Bounces, auto-replies and "stop" are handled by code; the rest by the Sales agent. */
export async function runInboxPoll(db: Db, deps: OutreachDeps) {
  const s = await loadOutreachSettings(db);
  if (s.mode !== "live") return { read: 0 };
  const inbox = await needs(db, "Reading replies", async () => deps.inbox());
  if (!inbox) return { read: 0 };
  const read = await inbox.poll(async (mail) => {
    await db.transaction(async (tx) => {
      const row = await recordInbound(tx, mail);
      if (!row) return;
      const quick = quickClassify(mail);
      if (quick) await applyReply(tx, row.id, quick, null);
      else await enqueueTask(tx, { type: TASK_TYPES.classifyReply, agent: "sales", entityType: "account", entityId: row.accountId ?? undefined, payload: { inboundId: row.id }, idempotencyKey: `classify:${row.id}`, maxAttempts: 3 });
    });
  });
  // Anything left unhandled (a classify task that died) is retried.
  for (const m of await unhandledInbound(db)) {
    await enqueueTask(db, { type: TASK_TYPES.classifyReply, agent: "sales", payload: { inboundId: m.id }, idempotencyKey: `classify:${m.id}`, maxAttempts: 3 });
  }
  return { read };
}

/**
 * Errors that prove an email never left: the server refused it (an SMTP reply code), or we never
 * reached or signed in to the server at all (mail down). Those are retried in the next window.
 * A timeout mid-send is not on the list: it may have gone, and a prospect is never emailed twice.
 */
const NOT_CONNECTED = new Set(["ECONNECTION", "EDNS", "EAUTH", "ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN"]);
export function notSent(err: unknown): boolean {
  const e = err as { responseCode?: unknown; code?: unknown };
  return typeof e.responseCode === "number" || (typeof e.code === "string" && NOT_CONNECTED.has(e.code));
}
