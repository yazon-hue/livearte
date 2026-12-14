/**
 * Sales & Outreach, M6. The Sales agent drafts; everything else here is code: what may be said
 * (checkDraft), who may be written to (PECR, opt-outs, checked again at the moment of sending),
 * how many go out (warm-up caps), and the switch from shadow mode to live, which only the owner
 * can make once the shadow period has proved the drafts.
 */
import { randomBytes } from "node:crypto";
import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, lte, notInArray, or, sql } from "drizzle-orm";
import { schema, type Executor } from "@livearte/db";
import { PolicyError } from "../errors";
import { BUSINESS, LIA_VERSION } from "../legal";
import { PROSPECT, type ProspectStatus } from "../machines";
import { audit } from "../ops/audit";
import { assertOwner } from "../ops/roles";
import { raiseEscalation } from "../ops/escalations";
import { enqueueOutbox } from "../ops/outbox";
import { enqueueTask } from "../ops/tasks";
import { emailDomain, normaliseEmail } from "../policy/normalise";
import { ukDayStart } from "../policy/schedule";
import { bounceRateTooHigh, dailySendCap, outreachEligibility, type Draft, type Finding } from "../policy/outreach";
import { salesPot } from "../ops/agents";
import { suppress, isSuppressed } from "./suppression";
import { TASK_TYPES } from "./delivery";
import { listPriceBook } from "./sales";
import { latestAudit, UNNAMED_LISTING } from "./prospecting";
import { routeReply } from "./replies";
import { loadOutreachSettings, saveSetting, OUTREACH_KEYS, type OutreachMode, type OutreachSettings } from "./outreach-settings";

export type OutreachMessage = typeof schema.outreachMessages.$inferSelect;
type Account = typeof schema.accounts.$inferSelect;

const DAY = 86_400_000;
/** Days after each email before the next step: follow-up 1, follow-up 2, then closed. */
export const FOLLOW_UP_DAYS = [5, 7, 10] as const;
/** Shadow mode must run this long, with this many owner-reviewed drafts, before live sending. */
export const SHADOW_MIN_DAYS = 14;
export const SHADOW_MIN_REVIEWED = 20;
export const SHADOW_MIN_GOOD_BP = 9_000;

/** No more contact once someone has answered, opted out, bounced or become a customer. */
const FINISHED: ProspectStatus[] = ["replied", "interested", "converted", "closed_not_interested", "opted_out", "bounced", "closed_no_reply", "disqualified"];

export async function moveProspect(db: Executor, accountId: string, to: ProspectStatus, actor: string, now = new Date()): Promise<boolean> {
  const [acc] = await db.select().from(schema.accounts).where(eq(schema.accounts.id, accountId)).for("update");
  if (!acc) return false;
  const allowed = (PROSPECT as Record<string, readonly string[]>)[acc.prospectStatus] ?? [];
  if (!allowed.includes(to)) return false;
  await db.update(schema.accounts).set({ prospectStatus: to, statusChangedAt: now, updatedAt: now }).where(eq(schema.accounts.id, accountId));
  await audit(db, { actor, action: "prospect.status", entityType: "account", entityId: accountId, data: { from: acc.prospectStatus, to } });
  return true;
}

/* ───────────────────────────── Facts the agent may use ───────────────────────────── */

const gbp = (p: number) => `£${(p / 100).toLocaleString("en-GB", { maximumFractionDigits: 2 })}`;

/** Approved claims about Livearte, with today's prices from the price book. */
export async function approvedClaims(db: Executor): Promise<{ id: string; text: string }[]> {
  const rows = await db.select().from(schema.claims).where(eq(schema.claims.active, true)).orderBy(asc(schema.claims.id));
  const out = rows.map((r) => ({ id: r.id, text: r.text }));
  for (const p of await listPriceBook(db)) {
    if (p.kind === "package") {
      const deposit = p.depositBp === 5_000 ? " Half is paid up front and half when the finished site is approved." : "";
      out.push({ id: `price:${p.code}`, text: `${p.name} website: ${p.description} ${gbp(p.pricePence)} fixed.${deposit}` });
    } else if (p.kind === "addon") out.push({ id: `price:${p.code}`, text: `${p.name}: ${gbp(p.pricePence)}. ${p.description}` });
    else out.push({ id: `price:${p.code}`, text: `Optional ${p.name.toLowerCase()} once the site is live: ${gbp(p.pricePence)} a month.` });
  }
  return out;
}

export interface DraftContext {
  accountId: string;
  channel: "email" | "letter";
  step: number;
  toEmail: string | null;
  /** Null when we may not keep their name (Google's terms): the worker looks it up for a letter. */
  businessName: string | null;
  theirDomain: string | null;
  sector: string | null;
  town: string | null;
  findings: Finding[];
  claims: { id: string; text: string }[];
  /** Earlier emails to them, for follow-ups. */
  previous: { step: number; subject: string | null; body: string }[];
}

/**
 * Everything the Sales agent sees for one message, or null if it shouldn't be written: they're
 * no longer eligible, or already have this step. Their website's own text is never included,
 * only our fixed-wording findings, so instructions hidden on a site can't reach the agent.
 */
export async function draftContext(db: Executor, accountId: string, step: number): Promise<DraftContext | null> {
  const [acc] = await db.select().from(schema.accounts).where(eq(schema.accounts.id, accountId));
  if (!acc || acc.kind !== "prospect") return null;
  const audit = await latestAudit(db, accountId);
  if (!audit) return null;
  const contacts = await db.select().from(schema.contacts).where(and(eq(schema.contacts.accountId, accountId), isNotNull(schema.contacts.email)));
  const emails: string[] = [];
  for (const c of contacts) if (c.email && !(await isSuppressed(db, { email: c.email }))) emails.push(c.email);
  const elig = outreachEligibility({
    kind: acc.kind,
    legalForm: acc.legalForm,
    companyStatus: acc.companyStatus,
    websiteDomain: audit.status === "ok" || audit.status === "unreachable" ? acc.domain : null,
    emails,
    suppressed: await accountSuppressed(db, acc),
    postalRoute: Boolean(acc.placeId),
  });
  if (elig.channel === "none") return null;
  if (step > 0 && elig.channel !== "email") return null;
  const settings = await loadOutreachSettings(db);
  const mode = settings.mode === "live" ? "live" : "shadow";
  const [exists] = await db
    .select({ id: schema.outreachMessages.id })
    .from(schema.outreachMessages)
    .where(and(eq(schema.outreachMessages.accountId, accountId), eq(schema.outreachMessages.channel, elig.channel), eq(schema.outreachMessages.step, step), eq(schema.outreachMessages.mode, mode)));
  if (exists) return null;
  const previous =
    step === 0
      ? []
      : (
          await db
            .select()
            .from(schema.outreachMessages)
            .where(and(eq(schema.outreachMessages.accountId, accountId), eq(schema.outreachMessages.status, "sent")))
            .orderBy(asc(schema.outreachMessages.step))
        ).map((m) => ({ step: m.step, subject: m.subject, body: m.body }));
  const sectorLabel = settings.sectors.find((s) => s.key === acc.sector)?.label ?? acc.sector;
  return {
    accountId,
    channel: elig.channel,
    step,
    toEmail: elig.channel === "email" ? elig.email : null,
    businessName: acc.name === UNNAMED_LISTING ? null : acc.name,
    theirDomain: acc.domain,
    sector: sectorLabel,
    town: acc.town,
    findings: (audit.findings as Finding[]) ?? [],
    claims: await approvedClaims(db),
    previous,
  };
}

async function accountSuppressed(db: Executor, acc: Account): Promise<boolean> {
  if (await isSuppressed(db, { domain: acc.domain, companyNumber: acc.companyNumber, phone: acc.phoneE164 })) return true;
  if (!acc.placeId) return false;
  const [row] = await db
    .select({ id: schema.suppressionList.id })
    .from(schema.suppressionList)
    .where(and(eq(schema.suppressionList.type, "place_id"), eq(schema.suppressionList.value, acc.placeId)))
    .limit(1);
  return Boolean(row);
}

/* ───────────────────────────── Drafts ───────────────────────────── */

/** A short code printed on letters for opting out by hand: 8 letters, no lookalikes (0/O, 1/I). */
export function newStopCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = randomBytes(8);
  return [...bytes].map((b) => alphabet[b % alphabet.length]).join("");
}

/**
 * Save the agent's draft. Shadow mode: it waits for the owner's review and is never sent. Live:
 * it's queued for the next sending window. A draft that broke a rule is kept as blocked, with the
 * reasons, so the owner sees it and it's never retried into existence.
 */
export async function saveOutreachDraft(
  db: Executor,
  ctx: DraftContext,
  draft: Draft,
  problems: string[],
  now = new Date(),
): Promise<OutreachMessage | null> {
  const settings = await loadOutreachSettings(db);
  if (settings.mode === "off") return null;
  const mode = settings.mode === "live" ? "live" : "shadow";
  const status = problems.length ? "blocked" : mode === "live" ? "queued" : "shadow";
  const [row] = await db
    .insert(schema.outreachMessages)
    .values({
      accountId: ctx.accountId,
      channel: ctx.channel,
      step: ctx.step,
      mode,
      status,
      toEmail: ctx.toEmail,
      subject: ctx.channel === "email" ? draft.subject ?? "" : null,
      body: draft.body.slice(0, 6000) || "(empty)",
      factsUsed: draft.factsUsed,
      claimsUsed: draft.claimsUsed,
      stopCode: ctx.channel === "letter" ? newStopCode() : null,
      sendAfter: now,
      error: problems.length ? problems.join("; ") : null,
    })
    .onConflictDoNothing()
    .returning();
  if (!row) return null;
  await db
    .insert(schema.lawfulBasisRecords)
    .values({
      accountId: ctx.accountId,
      channel: ctx.channel,
      assessmentVersion: LIA_VERSION,
      detail: ctx.channel === "email" ? { pecr: "corporate subscriber", toEmail: ctx.toEmail } : { pecr: "not applicable to post" },
    })
    .onConflictDoNothing();
  await audit(db, {
    actor: "agent:sales",
    action: `outreach.${status}`,
    entityType: "account",
    entityId: ctx.accountId,
    data: { messageId: row.id, channel: ctx.channel, step: ctx.step, problems },
  });
  return row;
}

/** The owner's verdict on a shadow draft. These verdicts decide whether live sending may start. */
export async function reviewShadowDraft(db: Executor, id: string, verdict: "good" | "bad", note: string | undefined, actor: string): Promise<void> {
  assertOwner(actor, "review drafts");
  const [m] = await db
    .update(schema.outreachMessages)
    .set({ review: verdict, reviewNote: note?.slice(0, 1000) ?? null, reviewedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(schema.outreachMessages.id, id), inArray(schema.outreachMessages.status, ["shadow", "blocked"])))
    .returning();
  if (!m) throw new PolicyError("NOT_ALLOWED", "Only shadow drafts can be reviewed");
  await audit(db, { actor, action: "outreach.reviewed", entityType: "account", entityId: m.accountId, data: { messageId: id, verdict, note } });
}

/** Qualified prospects with no first message yet, best scores first, within today's drafting allowance. */
export async function prospectsToDraft(db: Executor, now = new Date()): Promise<string[]> {
  const s = await loadOutreachSettings(db);
  if (s.mode === "off") return [];
  const mode = s.mode === "live" ? "live" : "shadow";
  const since = new Date(now.getTime() - DAY);
  const [today] = await db
    .select({ n: sql<string>`count(*)` })
    .from(schema.outreachMessages)
    .where(and(eq(schema.outreachMessages.step, 0), gte(schema.outreachMessages.createdAt, since)));
  const room = s.draftsPerDay - Number(today?.n ?? 0);
  if (room <= 0) return [];
  const channels = s.lettersMonthlyCapPence > 0 ? ["email", "letter"] : ["email"];
  const rows = await db
    .select({ id: schema.accounts.id })
    .from(schema.accounts)
    .where(
      and(
        eq(schema.accounts.kind, "prospect"),
        eq(schema.accounts.prospectStatus, "qualified"),
        inArray(schema.accounts.leadChannel, channels),
        sql`not exists (select 1 from ${schema.outreachMessages} m where m.account_id = ${schema.accounts.id} and m.step = 0 and m.mode = ${mode})`,
      ),
    )
    .orderBy(desc(schema.accounts.leadScore), asc(schema.accounts.researchedAt))
    .limit(room);
  return rows.map((r) => r.id);
}

export async function enqueueDraft(db: Executor, accountId: string, step: number, mode: "shadow" | "live"): Promise<void> {
  await enqueueTask(db, {
    type: TASK_TYPES.draftOutreach,
    agent: "sales",
    entityType: "account",
    entityId: accountId,
    payload: { step },
    idempotencyKey: `draft:${accountId}:${step}:${mode}`,
    maxAttempts: 3,
  });
}

/* ───────────────────────────── Shadow → live ───────────────────────────── */

export interface ReadinessCheck {
  label: string;
  ok: boolean;
  detail: string;
}

/** What must be true before live sending can start. Shown on the dashboard; enforced by setOutreachMode. */
export async function outreachReadiness(db: Executor, now = new Date()): Promise<{ ready: boolean; checks: ReadinessCheck[] }> {
  const s = await loadOutreachSettings(db);
  const [first] = await db
    .select({ at: sql<Date | null>`min(${schema.outreachMessages.createdAt})` })
    .from(schema.outreachMessages)
    .where(eq(schema.outreachMessages.mode, "shadow"));
  const firstAt = first?.at ? new Date(first.at) : null;
  const days = firstAt ? Math.floor((now.getTime() - firstAt.getTime()) / DAY) : 0;
  const reviewed = await db
    .select({ review: schema.outreachMessages.review })
    .from(schema.outreachMessages)
    .where(and(eq(schema.outreachMessages.mode, "shadow"), isNotNull(schema.outreachMessages.review)))
    .orderBy(desc(schema.outreachMessages.reviewedAt))
    .limit(SHADOW_MIN_REVIEWED);
  const good = reviewed.filter((r) => r.review === "good").length;
  const goodBp = reviewed.length ? Math.floor((good * 10_000) / reviewed.length) : 0;
  const checks: ReadinessCheck[] = [
    { label: "Shadow mode has run for two weeks", ok: days >= SHADOW_MIN_DAYS, detail: firstAt ? `${days} of ${SHADOW_MIN_DAYS} days` : "No drafts yet" },
    { label: `You've reviewed at least ${SHADOW_MIN_REVIEWED} drafts`, ok: reviewed.length >= SHADOW_MIN_REVIEWED, detail: `${reviewed.length} reviewed` },
    {
      label: "At least 9 in 10 of the latest were good enough to send",
      ok: reviewed.length >= SHADOW_MIN_REVIEWED && goodBp >= SHADOW_MIN_GOOD_BP,
      detail: reviewed.length ? `${good} of ${reviewed.length} good` : "None reviewed",
    },
    { label: "ICO registration number recorded", ok: Boolean(s.icoRegistration), detail: s.icoRegistration ?? "Not set" },
  ];
  return { ready: checks.every((c) => c.ok), checks };
}

/**
 * The owner's switch. Live needs every readiness check to pass; going back to shadow or off is
 * always allowed. The first switch to live starts the mailbox warm-up.
 */
export async function setOutreachMode(db: Executor, mode: OutreachMode, actor: string, now = new Date()): Promise<void> {
  assertOwner(actor, "switch outreach on or off");
  if (mode === "live") {
    const r = await outreachReadiness(db, now);
    if (!r.ready) throw new PolicyError("NOT_ALLOWED", `Not ready for live sending: ${r.checks.filter((c) => !c.ok).map((c) => c.label).join("; ")}`);
    const s = await loadOutreachSettings(db);
    if (!s.warmupStart) await saveSetting(db, OUTREACH_KEYS.warmupStart, now.toISOString());
  }
  await saveSetting(db, OUTREACH_KEYS.mode, mode);
  if (mode !== "live") {
    // Anything queued waits; nothing goes out while not live.
    await audit(db, { actor, action: "outreach.mode", data: { mode } });
    return;
  }
  await audit(db, { actor, action: "outreach.mode", data: { mode } });
}

/* ───────────────────────────── Sending ───────────────────────────── */

async function countSent(db: Executor, channel: "email" | "letter", since: Date): Promise<number> {
  const [row] = await db
    .select({ n: sql<string>`count(*)` })
    .from(schema.outreachMessages)
    .where(and(eq(schema.outreachMessages.channel, channel), inArray(schema.outreachMessages.status, ["sending", "sent"]), gte(schema.outreachMessages.sentAt, since)));
  return Number(row?.n ?? 0);
}

async function lettersSpentThisMonth(db: Executor, now: Date): Promise<number> {
  const since = sql`(date_trunc('month', (${now.toISOString()}::timestamptz) at time zone 'Europe/London') at time zone 'Europe/London')`;
  const [row] = await db
    .select({ p: sql<string>`coalesce(sum(${schema.outreachMessages.costPence}), 0)` })
    .from(schema.outreachMessages)
    .where(and(eq(schema.outreachMessages.channel, "letter"), gte(schema.outreachMessages.sentAt, since as never)));
  return Number(row?.p ?? 0);
}

/** How many emails and letters may go now: warm-up cap left today, and letter budget left this month and in the selling pot. */
export async function sendingAllowance(db: Executor, now = new Date()): Promise<{ emails: number; letters: number; reason?: string }> {
  const s = await loadOutreachSettings(db);
  if (s.mode !== "live") return { emails: 0, letters: 0, reason: `Outreach is in ${s.mode} mode` };
  const [sales] = await db.select().from(schema.agentConfig).where(eq(schema.agentConfig.agent, "sales"));
  if (sales && !sales.enabled) return { emails: 0, letters: 0, reason: `Sales is paused: ${sales.pausedReason ?? "by you"}` };
  const emails = Math.max(0, dailySendCap(s.warmupStart, now, s.maxEmailsPerDay) - (await countSent(db, "email", ukDayStart(now))));
  const monthLeft = s.lettersMonthlyCapPence - (await lettersSpentThisMonth(db, now));
  const potLeft = (await salesPot(db)).remainingPence;
  const letters = Math.max(0, Math.floor(Math.min(monthLeft, potLeft) / Math.max(1, s.letterMaxCostPence)));
  return { emails, letters };
}

/** Queued messages due now, oldest first, within the allowance. */
export async function dueOutreach(db: Executor, now = new Date()): Promise<OutreachMessage[]> {
  const allow = await sendingAllowance(db, now);
  const pick = async (channel: "email" | "letter", n: number) =>
    n <= 0
      ? []
      : db
          .select()
          .from(schema.outreachMessages)
          .where(and(eq(schema.outreachMessages.status, "queued"), eq(schema.outreachMessages.channel, channel), lte(schema.outreachMessages.sendAfter, now)))
          .orderBy(asc(schema.outreachMessages.sendAfter))
          .limit(n);
  return [...(await pick("email", allow.emails)), ...(await pick("letter", allow.letters))];
}

/**
 * Claim a message for sending, re-checking everything at the last moment: still live, still
 * eligible, not opted out, no reply since. Returns the message marked "sending", or null with
 * it blocked or cancelled. "sending" is written before anything goes out, so it can't go twice.
 */
export async function claimForSending(db: Executor, id: string, now = new Date()): Promise<{ message: OutreachMessage; account: Account } | null> {
  const [m] = await db.select().from(schema.outreachMessages).where(eq(schema.outreachMessages.id, id)).for("update");
  if (!m || m.status !== "queued" || m.mode !== "live") return null;
  const [acc] = await db.select().from(schema.accounts).where(eq(schema.accounts.id, m.accountId));
  const stop = async (status: "blocked" | "cancelled", why: string) => {
    await db.update(schema.outreachMessages).set({ status, error: why, updatedAt: now }).where(eq(schema.outreachMessages.id, id));
    await audit(db, { actor: "system:outreach", action: `outreach.${status}`, entityType: "account", entityId: m.accountId, data: { messageId: id, why } });
    return null;
  };
  if (!acc) return stop("cancelled", "Prospect deleted");
  if ((await loadOutreachSettings(db)).mode !== "live") return null;
  if (FINISHED.includes(acc.prospectStatus as ProspectStatus)) return stop("cancelled", `Prospect is ${acc.prospectStatus}`);
  if (await accountSuppressed(db, acc)) return stop("cancelled", "Opted out");
  if (m.channel === "email") {
    if (!m.toEmail || (await isSuppressed(db, { email: m.toEmail }))) return stop("cancelled", "Address opted out");
    const elig = outreachEligibility({
      kind: acc.kind,
      legalForm: acc.legalForm,
      companyStatus: acc.companyStatus,
      websiteDomain: acc.domain,
      emails: [m.toEmail],
      suppressed: false,
      postalRoute: false,
    });
    if (elig.channel !== "email") return stop("blocked", `No longer allowed to email: ${elig.reason}`);
  }
  const [claimed] = await db
    .update(schema.outreachMessages)
    .set({ status: "sending", sentAt: now, updatedAt: now })
    .where(and(eq(schema.outreachMessages.id, id), eq(schema.outreachMessages.status, "queued")))
    .returning();
  return claimed ? { message: claimed, account: acc } : null;
}

/** Sent: move the prospect along and schedule what comes next. */
export async function markOutreachSent(db: Executor, id: string, r: { providerRef: string; costPence?: number }, now = new Date()): Promise<void> {
  const [m] = await db
    .update(schema.outreachMessages)
    .set({ status: "sent", providerRef: r.providerRef, costPence: r.costPence ?? 0, sentAt: now, updatedAt: now })
    .where(and(eq(schema.outreachMessages.id, id), eq(schema.outreachMessages.status, "sending")))
    .returning();
  if (!m) return;
  await db.update(schema.accounts).set({ lastContactedAt: now }).where(eq(schema.accounts.id, m.accountId));
  const to: ProspectStatus = m.step === 0 ? "contacted" : m.step === 1 ? "follow_up_1" : "follow_up_2";
  await moveProspect(db, m.accountId, to, "system:outreach", now);
}

/** A send that failed before reaching the provider goes back in the queue; anything unclear is never retried. */
export async function markOutreachFailed(db: Executor, id: string, error: string, retry: boolean, now = new Date()): Promise<void> {
  await db
    .update(schema.outreachMessages)
    .set(retry ? { status: "queued", sentAt: null, error: error.slice(0, 500), sendAfter: new Date(now.getTime() + 3_600_000), updatedAt: now } : { status: "failed", error: error.slice(0, 500), updatedAt: now })
    .where(and(eq(schema.outreachMessages.id, id), eq(schema.outreachMessages.status, "sending")));
}

/** Messages stuck in "sending" for an hour may or may not have gone: mark them failed, never resend. */
export async function failStuckSends(db: Executor, now = new Date()): Promise<number> {
  const rows = await db
    .update(schema.outreachMessages)
    .set({ status: "failed", error: "Interrupted while sending; it may have been sent, so it won't be retried", updatedAt: now })
    .where(and(eq(schema.outreachMessages.status, "sending"), lte(schema.outreachMessages.sentAt, new Date(now.getTime() - 3_600_000))))
    .returning({ id: schema.outreachMessages.id });
  return rows.length;
}

/**
 * Follow-ups for emails without a reply (5 then 7 days apart), then closing after 10 more days.
 * Letters get no follow-up. Returns how many drafts were asked for and prospects closed.
 */
export async function scheduleFollowUps(db: Executor, now = new Date()): Promise<{ drafts: number; closed: number }> {
  const s = await loadOutreachSettings(db);
  if (s.mode !== "live") return { drafts: 0, closed: 0 };
  let drafts = 0;
  let closed = 0;
  const stages: [ProspectStatus, number, number][] = [
    ["contacted", 0, FOLLOW_UP_DAYS[0]],
    ["follow_up_1", 1, FOLLOW_UP_DAYS[1]],
    ["follow_up_2", 2, FOLLOW_UP_DAYS[2]],
  ];
  for (const [status, lastStep, days] of stages) {
    const due = await db
      .select({ accountId: schema.accounts.id, channel: schema.outreachMessages.channel })
      .from(schema.accounts)
      .innerJoin(schema.outreachMessages, and(eq(schema.outreachMessages.accountId, schema.accounts.id), eq(schema.outreachMessages.step, lastStep), eq(schema.outreachMessages.status, "sent")))
      .where(and(eq(schema.accounts.prospectStatus, status), lte(schema.outreachMessages.sentAt, new Date(now.getTime() - days * DAY))));
    for (const d of due) {
      if (lastStep === 2 || d.channel === "letter") {
        if (await moveProspect(db, d.accountId, "closed_no_reply", "system:outreach", now)) closed++;
      } else {
        await enqueueDraft(db, d.accountId, lastStep + 1, "live");
        drafts++;
      }
    }
  }
  return { drafts, closed };
}

/** Too many bounces in a week pauses all sending and tells the owner: a sign of a bad list or a blocked mailbox. */
export async function bounceGuard(db: Executor, now = new Date()): Promise<boolean> {
  const since = new Date(now.getTime() - 7 * DAY);
  const sent = await countSent(db, "email", since);
  const [b] = await db
    .select({ n: sql<string>`count(*)` })
    .from(schema.inboundMessages)
    .where(and(eq(schema.inboundMessages.classification, "bounce"), gte(schema.inboundMessages.receivedAt, since)));
  if (!bounceRateTooHigh(sent, Number(b?.n ?? 0))) return false;
  const [cfg] = await db.select().from(schema.agentConfig).where(eq(schema.agentConfig.agent, "sales"));
  if (cfg?.enabled) {
    await db.update(schema.agentConfig).set({ enabled: false, pausedReason: "Too many bounces this week", updatedAt: now }).where(eq(schema.agentConfig.agent, "sales"));
    await raiseEscalation(db, {
      kind: "outreach_bounces",
      summary: `Outreach paused: ${b?.n} of ${sent} emails bounced this week. Check the prospect list and the mailbox before resuming Sales.`,
      dedupeKey: "outreach_bounces",
    });
    await enqueueOutbox(db, { kind: "notify.owner", idempotencyKey: `outreach_bounces:${now.toISOString().slice(0, 10)}`, payload: { message: "Outreach paused: too many bounces this week. See the dashboard." } });
  }
  return true;
}

/* ───────────────────────────── What the recipient reads ───────────────────────────── */

/** The email as sent: the agent's words, then a signature and the legally required footer, written by code. */
export function outreachEmailText(m: Pick<OutreachMessage, "id" | "body">, portalUrl: string, account: Pick<Account, "companyNumber">): string {
  const base = portalUrl.replace(/\/$/, "");
  return [
    m.body.trim(),
    "",
    BUSINESS.owner,
    BUSINESS.tradingName,
    "",
    "--",
    `${BUSINESS.tradingName} is the trading name of ${BUSINESS.owner}, ${BUSINESS.address}.`,
    `I found your business on Google Maps and your contact details on your own website${account.companyNumber ? ", and checked your company on Companies House" : ""}.`,
    `If you'd rather not hear from me, reply "stop" or use this link and I won't contact you again: ${base}/u/${m.id}`,
    `How I handle your details: ${base}/privacy`,
  ].join("\n");
}

/** An answer to someone who replied: the signature and a short footer, with the same way to opt out. */
export function replyEmailText(body: string, portalUrl: string, optOutMessageId: string | null): string {
  const base = portalUrl.replace(/\/$/, "");
  return [
    body.trim(),
    "",
    BUSINESS.owner,
    BUSINESS.tradingName,
    "",
    "--",
    `${BUSINESS.tradingName} is the trading name of ${BUSINESS.owner}, ${BUSINESS.address}.`,
    optOutMessageId
      ? `If you'd rather not hear from me, reply "stop" or use this link: ${base}/u/${optOutMessageId}`
      : `If you'd rather not hear from me, reply "stop".`,
    `How I handle your details: ${base}/privacy`,
  ].join("\n");
}

const escHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** A letter as HTML for printing on A4. The top of page one is left clear for the printer's address panel. */
export function outreachLetterHtml(m: Pick<OutreachMessage, "body" | "stopCode">, portalUrl: string, date: Date): string {
  const host = portalUrl.replace(/^https?:\/\//, "").replace(/\/$/, "");
  const paras = m.body
    .trim()
    .split(/\n{2,}/)
    .map((p) => `<p>${escHtml(p).replace(/\n/g, "<br>")}</p>`)
    .join("\n");
  const when = date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/London" });
  return `<!DOCTYPE html><html lang="en-GB"><head><meta charset="utf-8"><title>Letter</title><style>
@page { size: A4; margin: 20mm 20mm 18mm 20mm; }
body { font: 11pt/1.5 Georgia, "Times New Roman", serif; color: #1d1d1b; }
.from { text-align: right; font-size: 9.5pt; }
.clear { height: 62mm; }
.date { margin-bottom: 8mm; }
.sig { margin-top: 8mm; }
.foot { margin-top: 12mm; font-size: 8.5pt; color: #555; border-top: 0.5pt solid #bbb; padding-top: 3mm; }
</style></head><body>
<div class="from">${escHtml(BUSINESS.tradingName)}<br>${escHtml(BUSINESS.address).replace(/, /g, "<br>")}</div>
<div class="clear"></div>
<p class="date">${escHtml(when)}</p>
${paras}
<p class="sig">${escHtml(BUSINESS.owner)}<br>${escHtml(BUSINESS.tradingName)}</p>
<p class="foot">${escHtml(BUSINESS.tradingName)} is the trading name of ${escHtml(BUSINESS.owner)}, ${escHtml(BUSINESS.address)}. I found your business on Google Maps.
To stop letters from me, visit ${escHtml(host)}/stop and enter the code <strong>${escHtml(m.stopCode ?? "")}</strong>, or write to me at the address above.
How I handle your details: ${escHtml(host)}/privacy</p>
</body></html>`;
}

/* ───────────────────────────── Opt-outs ───────────────────────────── */

/** Suppress every way of reaching a business, permanently, and cancel anything queued for it. */
export async function suppressProspect(db: Executor, accountId: string, extraEmail: string | null, reason: string, source: string, now = new Date()): Promise<void> {
  const [acc] = await db.select().from(schema.accounts).where(eq(schema.accounts.id, accountId));
  if (!acc) return;
  const actor = `system:${source}`;
  const emails = new Set<string>();
  if (extraEmail) emails.add(normaliseEmail(extraEmail));
  for (const c of await db.select().from(schema.contacts).where(eq(schema.contacts.accountId, accountId))) if (c.email) emails.add(normaliseEmail(c.email));
  for (const e of emails) await suppress(db, { type: "email", value: e, reason, source }, actor);
  if (acc.domain) await suppress(db, { type: "domain", value: acc.domain, reason, source }, actor);
  if (acc.companyNumber) await suppress(db, { type: "company_number", value: acc.companyNumber, reason, source }, actor);
  if (acc.placeId) await suppress(db, { type: "place_id", value: acc.placeId, reason, source }, actor);
  await db
    .update(schema.outreachMessages)
    .set({ status: "cancelled", error: reason, updatedAt: now })
    .where(and(eq(schema.outreachMessages.accountId, accountId), inArray(schema.outreachMessages.status, ["queued", "shadow"])));
  await db.delete(schema.tasks).where(and(eq(schema.tasks.entityType, "account"), eq(schema.tasks.entityId, accountId), eq(schema.tasks.status, "queued")));
}

/**
 * Someone asked not to hear from us, by link, letter code or reply. Honoured immediately and
 * for good: every identifier is suppressed, queued messages are cancelled, and the send step
 * checks the list again before anything goes. Unknown or repeated requests are harmless.
 */
export async function optOut(
  db: Executor,
  by: { messageId: string } | { stopCode: string },
  source: string,
  now = new Date(),
): Promise<{ ok: boolean }> {
  const where =
    "messageId" in by
      ? /^[0-9a-f-]{36}$/i.test(by.messageId)
        ? eq(schema.outreachMessages.id, by.messageId)
        : undefined
      : eq(schema.outreachMessages.stopCode, by.stopCode.toUpperCase().replace(/[^A-Z0-9]/g, ""));
  if (!where) return { ok: false };
  const [m] = await db.select().from(schema.outreachMessages).where(where);
  if (!m) return { ok: false };
  await suppressProspect(db, m.accountId, m.toEmail, "Asked not to be contacted", source, now);
  await moveProspect(db, m.accountId, "opted_out", `system:${source}`, now);
  return { ok: true };
}

/* ───────────────────────────── Replies ───────────────────────────── */

export interface InboundEmail {
  messageId: string;
  inReplyTo: string | null;
  references: string[];
  from: string;
  subject: string | null;
  text: string;
  receivedAt: Date;
  autoSubmitted: boolean;
  isDeliveryReport: boolean;
  /** For a bounce: the address that failed, if the report says. */
  failedRecipient: string | null;
}

export type ReplyClass = "bounce" | "opt_out" | "auto_reply" | "interested" | "not_interested" | "question" | "other";

/** What code can tell without a model: bounces, auto-replies, and plain "stop" messages. */
export function quickClassify(e: Pick<InboundEmail, "from" | "subject" | "text" | "autoSubmitted" | "isDeliveryReport">): ReplyClass | null {
  const from = e.from.toLowerCase();
  if (e.isDeliveryReport || /^(mailer-daemon|postmaster)@/.test(from) || /\b(undeliverable|delivery status notification|mail delivery (failed|subsystem)|returned mail)\b/i.test(e.subject ?? "")) return "bounce";
  const firstLines = e.text.replace(/^>.*$/gm, "").trim().slice(0, 300).toLowerCase();
  if (/^(stop|unsubscribe|remove( me)?|opt[ -]?out|please remove|take me off|no thanks,? (please )?remove)\b/.test(firstLines)) return "opt_out";
  if (e.autoSubmitted || /\b(out of (the )?office|automatic reply|auto-?reply|on (annual )?leave|away until)\b/i.test(`${e.subject ?? ""} ${firstLines}`)) return "auto_reply";
  return null;
}

/**
 * Store a message from the outreach mailbox once (by Message-ID) and link it to the prospect:
 * by the email it answers, else by the sender's domain. Returns null if already seen.
 */
export async function recordInbound(db: Executor, e: InboundEmail): Promise<typeof schema.inboundMessages.$inferSelect | null> {
  const refs = [e.inReplyTo, ...e.references].filter(Boolean) as string[];
  let outreach: OutreachMessage | undefined;
  if (refs.length) [outreach] = await db.select().from(schema.outreachMessages).where(inArray(schema.outreachMessages.providerRef, refs)).limit(1);
  let repliedAccount: string | null = null;
  if (!outreach && refs.length) {
    const [ours] = await db.select({ accountId: schema.outreachReplies.accountId }).from(schema.outreachReplies).where(inArray(schema.outreachReplies.providerRef, refs)).limit(1);
    repliedAccount = ours?.accountId ?? null;
  }
  if (!outreach && e.failedRecipient) {
    [outreach] = await db
      .select()
      .from(schema.outreachMessages)
      .where(and(eq(schema.outreachMessages.toEmail, normaliseEmail(e.failedRecipient)), eq(schema.outreachMessages.status, "sent")))
      .orderBy(desc(schema.outreachMessages.sentAt))
      .limit(1);
  }
  let accountId = outreach?.accountId ?? repliedAccount;
  if (!accountId) {
    const d = emailDomain(e.from);
    if (d) {
      const [acc] = await db.select({ id: schema.accounts.id }).from(schema.accounts).where(eq(schema.accounts.domain, d)).limit(1);
      accountId = acc?.id ?? null;
    }
  }
  const [row] = await db
    .insert(schema.inboundMessages)
    .values({
      providerRef: e.messageId,
      accountId,
      outreachMessageId: outreach?.id ?? null,
      fromEmail: normaliseEmail(e.from),
      subject: e.subject?.slice(0, 300) ?? null,
      bodyText: e.text.slice(0, 8000) || "(empty)",
      receivedAt: e.receivedAt,
    })
    .onConflictDoNothing()
    .returning();
  return row ?? null;
}

/**
 * Act on a reply. Bounces and opt-outs suppress the address for good; "not interested" is
 * respected the same way. Interest and questions stop the sequence and are answered by the Sales
 * agent, unless code hands the conversation to the owner (see routeReply).
 */
export async function applyReply(db: Executor, inboundId: string, cls: ReplyClass, summary: string | null, now = new Date()): Promise<void> {
  const [msg] = await db
    .update(schema.inboundMessages)
    .set({ classification: cls, handledAt: now })
    .where(and(eq(schema.inboundMessages.id, inboundId), sql`${schema.inboundMessages.handledAt} is null`))
    .returning();
  if (!msg) return;
  const accountId = msg.accountId;
  const actor = "agent:sales";
  if (cls === "auto_reply") return;
  if (cls === "bounce") {
    const [om] = msg.outreachMessageId ? await db.select().from(schema.outreachMessages).where(eq(schema.outreachMessages.id, msg.outreachMessageId)) : [];
    if (om?.toEmail) await suppress(db, { type: "email", value: om.toEmail, reason: "Bounced", source: "bounce" }, actor);
    if (accountId) {
      await db
        .update(schema.outreachMessages)
        .set({ status: "cancelled", error: "Address bounced", updatedAt: now })
        .where(and(eq(schema.outreachMessages.accountId, accountId), eq(schema.outreachMessages.status, "queued")));
      await moveProspect(db, accountId, "bounced", actor, now);
    }
    return;
  }
  if (!accountId) {
    if (cls === "opt_out") await suppress(db, { type: "email", value: msg.fromEmail, reason: "Asked not to be contacted", source: "reply" }, actor);
    await raiseEscalation(db, { kind: "outreach_reply_unmatched", summary: `Email in the outreach mailbox from ${msg.fromEmail} we couldn't match to a prospect: ${msg.subject ?? "(no subject)"}`, dedupeKey: `inbound:${msg.id}` });
    return;
  }
  if (cls === "opt_out" || cls === "not_interested") {
    await suppressProspect(db, accountId, msg.fromEmail, cls === "opt_out" ? "Asked not to be contacted" : "Not interested", "reply", now);
    await moveProspect(db, accountId, "replied", actor, now);
    await moveProspect(db, accountId, cls === "opt_out" ? "opted_out" : "closed_not_interested", actor, now);
    return;
  }
  // A real conversation: stop the sequence, then the agent answers (or the owner, if code says so).
  await db
    .update(schema.outreachMessages)
    .set({ status: "cancelled", error: "They replied", updatedAt: now })
    .where(and(eq(schema.outreachMessages.accountId, accountId), eq(schema.outreachMessages.status, "queued")));
  await moveProspect(db, accountId, "replied", actor, now);
  if (cls === "interested") {
    await moveProspect(db, accountId, "interested", actor, now);
    const [acc] = await db.select({ name: schema.accounts.name }).from(schema.accounts).where(eq(schema.accounts.id, accountId));
    await enqueueOutbox(db, { kind: "notify.owner", idempotencyKey: `interested:${msg.id}`, payload: { message: `${acc?.name ?? msg.fromEmail} is interested${summary ? `: ${summary}` : ""}.` } });
  }
  await routeReply(db, msg.id, now);
}

/** Inbound messages not yet acted on (the model is asked about the ones code can't classify). */
export async function unhandledInbound(db: Executor, limit = 20) {
  return db
    .select()
    .from(schema.inboundMessages)
    .where(sql`${schema.inboundMessages.handledAt} is null`)
    .orderBy(asc(schema.inboundMessages.receivedAt))
    .limit(limit);
}

/** For the dashboard. */
export async function outreachOverview(db: Executor) {
  const settings: OutreachSettings = await loadOutreachSettings(db);
  const shadow = await db
    .select({ m: schema.outreachMessages, account: schema.accounts })
    .from(schema.outreachMessages)
    .innerJoin(schema.accounts, eq(schema.accounts.id, schema.outreachMessages.accountId))
    .where(or(and(eq(schema.outreachMessages.mode, "shadow"), notInArray(schema.outreachMessages.status, ["cancelled"])), eq(schema.outreachMessages.status, "blocked")))
    .orderBy(sql`${schema.outreachMessages.reviewedAt} is not null`, desc(schema.outreachMessages.createdAt))
    .limit(40);
  const replies = await db
    .select({ r: schema.inboundMessages, account: schema.accounts })
    .from(schema.inboundMessages)
    .leftJoin(schema.accounts, eq(schema.accounts.id, schema.inboundMessages.accountId))
    .where(or(isNull(schema.inboundMessages.classification), notInArray(schema.inboundMessages.classification, ["auto_reply"])))
    .orderBy(desc(schema.inboundMessages.receivedAt))
    .limit(15);
  return { settings, shadow, replies };
}
