import { execFileSync } from "node:child_process";
import { createHmac, randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { schema } from "@livearte/db";
import {
  approveReply,
  assertAgentMayRun,
  currentPrivacyNotice,
  currentTerms,
  decideApproval,
  EXAMPLE_BRIEF,
  EXAMPLE_REQUIREMENTS,
  issuePortalLink,
  quotePackage,
  registerManualLead,
  saveRequirements,
  seedAgentConfig,
  setOutreachMode,
  setTestAllowance,
  upsertAccount,
  writeOutreachSetting,
  type Task,
} from "@livearte/core";
import { REVIEW_RULES, type ModelCaller } from "@livearte/agents";
import { serveDir } from "@livearte/qa";
import { verifyStripeEvent, type AssetStore, type CheckoutRequest, type MailboxMessage, type SiteVisit, type SubscriptionCheckoutRequest } from "@livearte/integrations";
import { scripted } from "../packages/agents/src/testing";
import { CSS, page } from "../packages/qa/fixtures/browser/site";
import { runOnce, type TaskHandler } from "../apps/worker/src/dispatcher";
import { pipelineHandlers } from "../apps/worker/src/pipeline";
import { aftercareHandlers, runAftercareSweep } from "../apps/worker/src/aftercare";
import { outreachHandlers, runDiscovery, runInboxPoll, runOutreachPlan, runOutreachWindow, runReplyWindow, type OutreachDeps } from "../apps/worker/src/outreach";
import { buildServer } from "../apps/api/src/server";
import { freshDb } from "./helpers";

/**
 * Phase 9: the whole business in one story, through the real worker (task queue, dispatcher and
 * agent handlers), the real API (portal and signed Stripe webhooks) and the real QA (Chromium).
 * Only the outside world is stood in: Google, Companies House, the mailbox, Stripe's servers,
 * Cloudflare and the model's replies. Stripe events are test-mode, as on the cloud test run, so
 * AI is paid from the owner's £15 test allowance.
 *
 * Each test is one step and depends on the ones before it, like the business itself.
 */
const WEBHOOK_SECRET = "whsec_phase9";
let h: Awaited<ReturnType<typeof freshDb>>;
let app: ReturnType<typeof buildServer>;
let defectSite: string;
let fixedSite: string;
const servers: Awaited<ReturnType<typeof serveDir>>[] = [];

/* ── The outside world ── */
const emails: { to: string; subject: string; text: string; messageId: string }[] = [];
let inbox: MailboxMessage[] = [];
const checkouts: CheckoutRequest[] = [];
const careCheckouts: SubscriptionCheckoutRequest[] = [];
const published: string[] = [];
const memory = new Map<string, Uint8Array>();
const store: AssetStore = { put: async (k, b) => void memory.set(k, b), get: async (k) => memory.get(k)! };
let model: ModelCaller & { requests: unknown[] } = scripted([]);
const call: ModelCaller = (req) => model(req);
let builds = 0;

const SMITH: SiteVisit = {
  status: "ok",
  finalUrl: "https://smithplumbing.co.uk/",
  httpStatus: 200,
  https: true,
  error: null,
  facts: { siteName: "Smith Plumbing", emails: ["info@smithplumbing.co.uk"], companyNumber: "12345678", mobileViewport: false, copyrightYear: 2017, hasContactForm: true, contactUrl: null },
};
const outreach: OutreachDeps = {
  call,
  places: () => ({
    // The same plumber listed twice on Google Maps (Phase 9: "a duplicate lead is discovered").
    search: async () => ({
      places: [
        { id: "P1", website: "https://smithplumbing.co.uk/", operational: true, lat: 50.72, lng: -1.9 },
        { id: "P2", website: "https://www.smithplumbing.co.uk/contact", operational: true, lat: 50.73, lng: -1.9 },
      ],
      nextPageToken: null,
    }),
    address: async () => null,
  }),
  companies: () => ({ profile: async () => ({ number: "12345678", name: "SMITH PLUMBING LTD", type: "ltd", status: "active", town: "Poole", postcode: "BH15 1AA" }) }),
  speed: async () => ({ performance: 34, lcpMs: 6200 }),
  visit: async () => SMITH,
  mailer: () => ({ address: "vincent@livearte-mail.co.uk", send: async (m: (typeof emails)[number]) => (emails.push(m), { messageId: m.messageId }) }),
  inbox: () => ({
    poll: async (handle) => {
      const batch = inbox;
      inbox = [];
      for (const m of batch) await handle(m);
      return batch.length;
    },
  }),
  letters: () => ({ send: async () => ({ id: "L1", costPence: 89, previewUrl: null }) }),
  renderPdf: async (html) => Buffer.from(html),
  portalUrl: () => "https://portal.test",
} as unknown as OutreachDeps;

let handlers: Record<string, TaskHandler>;
/** The worker: run every queued task until the queue is empty. */
async function drain(max = 30): Promise<string[]> {
  const ran: string[] = [];
  for (let i = 0; i < max; i++) {
    const before = await h.db.select({ id: schema.tasks.id, type: schema.tasks.type }).from(schema.tasks).where(eq(schema.tasks.status, "queued"));
    if (!(await runOnce(h.db, "worker-1", handlers))) break;
    const after = await h.db.select({ id: schema.tasks.id }).from(schema.tasks).where(eq(schema.tasks.status, "queued"));
    ran.push(...before.filter((t) => !after.some((a) => a.id === t.id)).map((t) => t.type));
  }
  return ran;
}

function webhook(event: object) {
  const payload = JSON.stringify(event);
  const t = Math.floor(Date.now() / 1000);
  const v1 = createHmac("sha256", WEBHOOK_SECRET).update(`${t}.${payload}`).digest("hex");
  return app.inject({ method: "POST", url: "/webhooks/stripe", payload, headers: { "content-type": "application/json", "stripe-signature": `t=${t},v1=${v1}` } });
}
/** Stripe says a Checkout payment went through, in test mode. */
const checkoutPaid = (c: CheckoutRequest) => ({
  id: `evt_${randomUUID()}`,
  object: "event",
  livemode: false,
  type: "checkout.session.completed",
  data: {
    object: {
      id: `cs_${randomUUID()}`,
      object: "checkout.session",
      mode: "payment",
      payment_status: "paid",
      amount_total: c.amountPence,
      payment_intent: `pi_${randomUUID().slice(0, 12)}`,
      metadata: { kind: c.kind, quoteId: c.quoteId, engagementId: c.engagementId, expectedPence: String(c.amountPence) },
    },
  },
});
const form = (o: Record<string, string>) => new URLSearchParams(o).toString();
const post = (url: string, body: Record<string, string> = {}) =>
  app.inject({ method: "POST", url, payload: form(body), headers: { "content-type": "application/x-www-form-urlencoded", "user-agent": "vitest" } });

const passReview = { summary: "ok", findings: REVIEW_RULES.map((ruleId) => ({ ruleId, page: "/", verdict: "pass", evidence: "", fix: "" })) };
const smith = async () => (await h.db.select().from(schema.accounts).where(eq(schema.accounts.placeId, "P1")))[0]!;
const projectRow = async (id: string) => (await h.db.select().from(schema.projects).where(eq(schema.projects.id, id)))[0]!;

function writeSite(dir: string, contrast: string) {
  writeFileSync(join(dir, "styles.css"), CSS);
  writeFileSync(
    join(dir, "index.html"),
    page("Kirkstall Heating: boiler repairs in Leeds", {
      footerExtra: "<p>Registered office: Unit 4, Abbey Mills, Leeds LS5 3HP.</p>",
      sections: `<section style="padding:24px 0"><p style="color:${contrast}">Gas Safe registered 512345.</p></section>`,
    }),
  );
  for (const p of ["contact", "privacy"]) {
    mkdirSync(join(dir, p));
    writeFileSync(join(dir, p, "index.html"), page(p));
  }
}

beforeAll(async () => {
  h = await freshDb();
  await seedAgentConfig(h.db);
  process.env.STRIPE_WEBHOOK_SECRET = WEBHOOK_SECRET;
  delete process.env.STRIPE_SECRET_KEY;

  // Two versions of the built site: the first with a text-contrast defect QA must catch.
  defectSite = mkdtempSync(join(tmpdir(), "la-p9-defect-"));
  fixedSite = mkdtempSync(join(tmpdir(), "la-p9-fixed-"));
  writeSite(defectSite, "#b5b5b5");
  writeSite(fixedSite, "#3d3d3a");
  // The Builder hands back the site as an archive too; that's what gets published.
  const archives = new Map<string, string>();
  for (const dir of [defectSite, fixedSite]) {
    const out = mkdtempSync(join(tmpdir(), "la-p9-tar-"));
    execFileSync("tar", ["-czf", join("..", out.split(/[\\/]/).pop()!, "site.tar.gz"), "."], { cwd: dir });
    archives.set(dir, join(out, "site.tar.gz"));
  }
  const urls = new Map<string, string>();
  for (const dir of [defectSite, fixedSite]) {
    const s = await serveDir(dir);
    servers.push(s);
    urls.set(dir, s.url);
  }

  handlers = {
    ...outreachHandlers(outreach),
    ...pipelineHandlers({
      call,
      // The Builder: the first build has the defect, the fix pass doesn't.
      build: async () => {
        const siteDir = ++builds === 1 ? defectSite : fixedSite;
        return { sessionId: `sesn_${builds}`, siteDir, siteArchive: archives.get(siteDir), outcome: "satisfied", usd: 0 };
      },
      deploy: async (dir) => urls.get(dir) ?? urls.get(fixedSite)!,
      store,
    }),
    ...aftercareHandlers({
      call,
      store,
      publish: async (_dir, project) => (published.push(project), `https://${project}.pages.dev`),
      registrar: {} as never,
      pages: {} as never,
      probe: async () => ({ ok: true, statusCode: 200 }),
    }),
  };

  app = buildServer({
    version: "test",
    checkDb: async () => true,
    portal: {
      db: h.db,
      payments: { createCheckout: async (r) => (checkouts.push(r), { id: `cs_${checkouts.length}`, url: `https://checkout.stripe.com/c/pay/cs_${checkouts.length}` }) },
      subscriptions: {
        createSubscriptionCheckout: async (r) => (careCheckouts.push(r), { id: "cs_care", url: "https://checkout.stripe.com/c/pay/cs_care" }),
        cancelAtPeriodEnd: async () => {},
      },
      registrar: {} as never,
      publicUrl: "https://portal.test",
      terms: () => currentTerms(),
      privacy: () => currentPrivacyNotice(),
      verifyStripe: verifyStripeEvent,
      store,
      contactEmail: "hello@livearte.example",
    },
  });
}, 60_000);

afterAll(async () => {
  for (const s of servers) await s.close();
  await app?.close();
  await h?.close();
  for (const d of [defectSite, fixedSite]) rmSync(d, { recursive: true, force: true });
});

describe("Phase 9: lead to live site, on test-mode money", () => {
  let inboundId = "";
  let quoteId = "";
  let engagementId = "";
  let token = "";
  let projectId = "";

  it("before anything: the owner allows £15 of AI for the test run", async () => {
    await expect(assertAgentMayRun(h.db, "sales")).rejects.toMatchObject({ code: "UNFUNDED" });
    await setTestAllowance(h.db, 1_500, "owner:dashboard");
    await expect(assertAgentMayRun(h.db, "sales")).resolves.toBeDefined();
  });

  it("1. a prospect is discovered, once, though Google lists it twice", async () => {
    const r = await runDiscovery(h.db, outreach);
    expect(r.added).toBe(1);
    expect(await drain()).toEqual(["bd.research"]);
    expect(await smith()).toMatchObject({ name: "SMITH PLUMBING LTD", prospectStatus: "qualified", leadChannel: "email" });
    expect((await runDiscovery(h.db, outreach)).added).toBe(0);
  });

  it("2. a personalised outreach message is written, checked and sent", async () => {
    // The owner has reviewed two weeks of shadow drafts and switched outreach on.
    const old = new Date(Date.now() - 15 * 86_400_000);
    for (let i = 0; i < 20; i++) {
      const { account } = await upsertAccount(h.db, { name: `Reviewed ${i}`, domain: `reviewed${i}.co.uk` }, "test");
      await h.db.insert(schema.outreachMessages).values({ accountId: account.id, channel: "email", step: 0, mode: "shadow", status: "shadow", toEmail: `info@reviewed${i}.co.uk`, subject: "s", body: "b", review: "good", reviewedAt: new Date(), createdAt: old });
    }
    await writeOutreachSetting(h.db, "icoRegistration", "ZB123456", "owner:dashboard");
    await setOutreachMode(h.db, "live", "owner:dashboard");

    expect((await runOutreachPlan(h.db)).firstContactDrafts).toBe(1);
    model = scripted([
      {
        subject: "Your website on phones",
        body:
          "I was looking at plumbers around Bournemouth and had a look at smithplumbing.co.uk. On a phone it shows as a shrunken desktop page, so anyone searching on the move has to pinch and zoom to find your number, and the footer still says © 2017, which can make people wonder if you're still trading.\n\n" +
          "I build websites for local businesses at a fixed price, agreed in writing before I start. A site like yours would be £950.\n\nIf that's useful, just reply and I'll put a quote together.",
        factsUsed: ["not_mobile", "old_copyright"],
        claimsUsed: ["fixed_price", "price:portrait"],
      },
    ]);
    expect(await drain()).toEqual(["sales.draft"]);
    expect(await runOutreachWindow(h.db, outreach)).toMatchObject({ sent: 1 });
    expect(emails[0]).toMatchObject({ to: "info@smithplumbing.co.uk", subject: "Your website on phones" });
    expect(emails[0]!.text).toContain("https://portal.test/u/");
  });

  it("3. the customer replies, and 4. asks for a website", async () => {
    inbox = [
      {
        messageId: "<dave-1@smithplumbing.co.uk>",
        inReplyTo: emails[0]!.messageId,
        references: [emails[0]!.messageId],
        from: "dave@smithplumbing.co.uk",
        subject: "Re: Your website on phones",
        text: "Hi, yes please, what would it cost for 3 pages? Dave",
        receivedAt: new Date(),
        autoSubmitted: false,
        isDeliveryReport: false,
        failedRecipient: null,
      },
    ];
    model = scripted([
      { classification: "interested", summary: "Wants a price for a three-page site" },
      {
        action: "reply",
        handoffReason: "",
        body: "Thanks Dave. For three pages the Portrait website fits: it's £950, fixed, for up to five pages, and you see it on a preview link before it goes live. I'll send the quote over now with a link to accept it.",
        claimsUsed: ["price:portrait", "preview"],
        quotePackage: "portrait",
        theirName: "Dave",
      },
    ]);
    expect(await runInboxPoll(h.db, outreach)).toEqual({ read: 1 });
    expect(await drain()).toEqual(["sales.classify_reply", "sales.answer_reply"]);
    expect((await smith()).prospectStatus).toBe("interested");
    const [answer] = await h.db.select().from(schema.outreachReplies);
    expect(answer).toMatchObject({ author: "agent", status: "draft", quotePackage: "portrait" });
    inboundId = answer!.inboundId;
    // Review mode: the owner's OK on the Inbox.
    await approveReply(h.db, answer!.id, {}, "owner:dashboard");
  });

  it("5. a quotation is created from the price book and 6. a £950 job goes ahead with no owner involvement", async () => {
    expect(await runReplyWindow(h.db, outreach)).toMatchObject({ sent: 1, quotes: 1 });
    expect(emails.at(-1)!.subject).toBe("Re: Your website on phones");
    const [reply] = await h.db.select().from(schema.outreachReplies).where(eq(schema.outreachReplies.inboundId, inboundId));
    const [q] = await h.db.select().from(schema.quotes).where(eq(schema.quotes.id, reply!.quoteId!));
    expect(q!.status).toBe("sent"); // within £1,000: sent at once
    quoteId = q!.id;
    engagementId = q!.engagementId;
    expect(await h.db.select().from(schema.approvalRequests).where(eq(schema.approvalRequests.engagementId, engagementId))).toHaveLength(0);

    // The customer opens the link in the quote email, accepts the terms and pays the deposit.
    token = await issuePortalLink(h.db, engagementId, "system:sales");
    expect((await post(`/portal/${token}/accept`, { quoteId, signerName: "Dave Smith", agree: "yes" })).statusCode).toBe(303);
    expect(checkouts.at(-1)).toMatchObject({ kind: "deposit", amountPence: 47_500 });
    const paid = await webhook(checkoutPaid(checkouts.at(-1)!));
    expect(paid.json()).toMatchObject({ outcome: "deposit_cleared" });
    projectId = paid.json().projectId;
    const [payment] = await h.db.select().from(schema.payments).where(eq(schema.payments.engagementId, engagementId));
    expect(payment!.livemode).toBe(false); // test-mode money, as on the cloud test run
  });

  it("7. a job over £1,000 waits for the owner, and goes out only when approved", async () => {
    const { accountId } = await registerManualLead(h.db, { businessName: "Bigger Builders Ltd", contactName: "Jo", email: "jo@biggerbuilders.example" }, "owner");
    const q = await quotePackage(h.db, { accountId, packageCode: "masterpiece" }, "agent:sales");
    const [held] = await h.db.select().from(schema.quotes).where(eq(schema.quotes.id, q.quoteId));
    expect(held!.status).toBe("awaiting_approval");
    const [approval] = await h.db.select().from(schema.approvalRequests).where(and(eq(schema.approvalRequests.engagementId, q.engagementId), eq(schema.approvalRequests.status, "pending")));
    expect(approval).toBeDefined();
    const [ping] = await h.db.select().from(schema.outbox).where(eq(schema.outbox.kind, "notify.approval_needed"));
    expect(ping ?? (await h.db.select().from(schema.outbox).where(eq(schema.outbox.kind, "notify.owner")))[0]).toBeDefined();
    await decideApproval(h.db, approval!.id, { approve: true }, "owner:dashboard");
    const [sent] = await h.db.select().from(schema.quotes).where(eq(schema.quotes.id, q.quoteId));
    expect(sent!.status).toBe("sent");
  });

  it("8. the site is planned and built, 9. QA finds a problem, 10. the Builder fixes it", async () => {
    await saveRequirements(h.db, projectId, EXAMPLE_REQUIREMENTS, "customer:portal");
    model = scripted([EXAMPLE_BRIEF, passReview, passReview]);
    const ran = await drain();
    expect(ran).toEqual(["strategist.write_brief", "builder.build", "qa.run", "builder.build", "qa.run"]);
    const runs = (await h.db.select().from(schema.qaRuns).innerJoin(schema.builds, eq(schema.builds.id, schema.qaRuns.buildId)).where(eq(schema.builds.projectId, projectId))).map((r) => r.qa_runs);
    expect(runs.map((r) => r.verdict).sort()).toEqual(["fail", "pass"]);
    const failed = runs.find((r) => r.verdict === "fail")!;
    const findings = await h.db.select().from(schema.qaFindings).where(eq(schema.qaFindings.qaRunId, failed.id));
    expect(findings.some((f) => f.ruleId === "K9" && f.level === "fail")).toBe(true);
    expect((await projectRow(projectId)).status).toBe("client_review");
  }, 300_000);

  it("11. the customer approves, pays the balance, and the site is delivered", async () => {
    expect((await post(`/portal/${token}/approve`, { confirm: "yes" })).body).toContain("Pay the balance");
    expect((await post(`/portal/${token}/balance`)).statusCode).toBe(303);
    const balance = checkouts.at(-1)!;
    expect(balance).toMatchObject({ kind: "final", amountPence: 47_500 });
    expect((await webhook(checkoutPaid(balance))).json()).toMatchObject({ received: true });
    expect(await drain()).toEqual(["delivery.publish"]);
    const p = await projectRow(projectId);
    // Published: live, then straight into aftercare with an uptime monitor.
    expect(p.status).toBe("aftercare");
    expect(p.wentLiveAt).toBeInstanceOf(Date);
    expect(p.liveUrl).toMatch(/^https:\/\/la-.+\.pages\.dev$/);
    expect(await h.db.select().from(schema.outbox).where(eq(schema.outbox.idempotencyKey, `site-live:${projectId}`))).toHaveLength(1);
  });

  it("12. aftercare takes over: care plan, monitoring", async () => {
    expect((await post(`/portal/${token}/care`)).statusCode).toBe(303);
    expect(careCheckouts.at(-1)).toMatchObject({ projectId, pricePence: 2_900 });
    const started = await webhook({
      id: `evt_${randomUUID()}`,
      object: "event",
      livemode: false,
      type: "checkout.session.completed",
      data: { object: { id: "cs_care", object: "checkout.session", mode: "subscription", subscription: "sub_p9", metadata: { kind: "care", engagementId, projectId, planCode: "care", pricePence: "2900" } } },
    });
    expect(started.json()).toMatchObject({ received: true });
    const [plan] = await h.db.select().from(schema.subscriptions).where(eq(schema.subscriptions.projectId, projectId));
    expect(plan).toMatchObject({ status: "active", pricePence: 2_900 });
    const sweep = await runAftercareSweep(h.db, { call, store, publish: async () => "", registrar: {} as never, pages: {} as never, probe: async () => ({ ok: true, statusCode: 200 }) });
    expect(sweep).toMatchObject({ checked: 1, down: 0 });
  });

  it("the run stayed inside the owner's £15, and nothing waits on the owner but the big job's customer", async () => {
    const [spent] = await h.db.execute<{ total: string }>(sql`select coalesce(sum(cost_millipence), 0)::text as total from agent_runs`);
    expect(Number(spent!.total) / 1000).toBeLessThanOrEqual(1_500);
    const left = await h.db.select().from(schema.tasks).where(sql`${schema.tasks.status} <> 'succeeded'`);
    expect(left.map((t: Task) => `${t.type} ${t.status} ${t.lastError ?? ""}`)).toEqual([]);
  });
});
