import { execFileSync } from "node:child_process";
import { createHmac, randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { schema } from "@livearte/db";
import {
  acceptQuoteWithTerms,
  allowExtraRound,
  applyPaymentEvent,
  applySubscriptionEvent,
  approveSite,
  composeCustomerEmail,
  currentPrivacyNotice,
  domainPurchaseDecision,
  EXAMPLE_BRIEF,
  EXAMPLE_REQUIREMENTS,
  finishBuild,
  issuePortalLink,
  markPublished,
  openTicket,
  PolicyError,
  quotePackage,
  quoteView,
  recordDomainHosting,
  recordMonitorCheck,
  recordQaRun,
  recordTicketAnswer,
  registerManualLead,
  requestDomain,
  requestRevision,
  revisionSummary,
  saveBrief,
  saveRequirements,
  startBuild,
  TASK_TYPES,
  ValidationError,
  type Task,
} from "@livearte/core";
import { enforceTicketRules } from "@livearte/agents";
import { verifyStripeEvent, type CheckoutRequest, type DomainRegistrar, type PagesDomains, type SubscriptionCheckoutRequest } from "@livearte/integrations";
import { aftercareHandlers, type AftercareDeps } from "../apps/worker/src/aftercare";
import { buildServer } from "../apps/api/src/server";
import { freshDb } from "./helpers";

/**
 * M5: client review and revision rounds, the balance and go-live, the customer's domain, the
 * care plan, uptime monitoring and help requests. Stripe, Porkbun and Cloudflare are recording
 * stand-ins (no network); everything else, the database guards included, is real.
 */
const WEBHOOK_SECRET = "whsec_test_aftercare";
let h: Awaited<ReturnType<typeof freshDb>>;
let app: ReturnType<typeof buildServer>;
const checkouts: CheckoutRequest[] = [];
const subCheckouts: SubscriptionCheckoutRequest[] = [];
const cancelled: string[] = [];
const registrarCalls: string[] = [];
let priceUsdCents = 973;
const registrar: DomainRegistrar = {
  check: async (name) => ({ available: !name.startsWith("taken"), priceUsdCents, renewalUsdCents: 1_100 }),
  register: async (name, cost) => (registrarCalls.push(`register ${name} ${cost}`), { orderRef: "ord_1" }),
  setRegistrant: async (name, c) => void registrarCalls.push(`registrant ${name} ${c.firstName} ${c.lastName} ${c.postalCode}`),
  addCname: async (name, sub, target) => void registrarCalls.push(`cname ${sub}.${name} ${target}`),
  forwardApex: async (name, loc) => void registrarCalls.push(`forward ${name} ${loc}`),
};
const pagesCalls: string[] = [];
const pagesStatus = "pending";
const pages: PagesDomains = {
  add: async (project, host) => (pagesCalls.push(`add ${project} ${host}`), { status: pagesStatus }),
  get: async () => ({ status: pagesStatus }),
};

beforeAll(async () => {
  h = await freshDb();
  process.env.STRIPE_WEBHOOK_SECRET = WEBHOOK_SECRET;
  app = buildServer({
    version: "test",
    checkDb: async () => true,
    portal: {
      db: h.db,
      payments: { createCheckout: async (r) => (checkouts.push(r), { id: `cs_${checkouts.length}`, url: `https://checkout.stripe.com/c/pay/cs_${checkouts.length}` }) },
      subscriptions: {
        createSubscriptionCheckout: async (r) => (subCheckouts.push(r), { id: "cs_sub", url: "https://checkout.stripe.com/c/pay/cs_sub" }),
        cancelAtPeriodEnd: async (ref) => void cancelled.push(ref),
      },
      registrar,
      publicUrl: "https://portal.example",
      terms: () => ({ version: "test-1", markdown: "# Terms", unconfirmed: [] }),
      privacy: () => currentPrivacyNotice(),
      verifyStripe: verifyStripeEvent,
      store: { put: async () => {}, get: async () => new Uint8Array() },
      contactEmail: "hello@livearte.example",
    },
  });
});
afterAll(async () => {
  await app?.close();
  await h?.close();
});

let n = 0;
/** A customer who accepted a package, paid the deposit, and whose first build just passed QA. */
async function inReview(packageCode = "portrait", withDomain = false) {
  n++;
  const { accountId } = await registerManualLead(h.db, { businessName: `Aftercare Plumbing ${n}`, contactName: "Sam Test", email: `sam${n}@aftercare${n}.example` }, "owner");
  const q = await quotePackage(h.db, { accountId, packageCode, withDomain }, "system:sales");
  await acceptQuoteWithTerms(h.db, { engagementId: q.engagementId, quoteId: q.quoteId, signerName: "Sam Test", termsVersion: "test-1" }, "customer:portal");
  const paid = await applyPaymentEvent(
    h.db,
    { status: "succeeded", kind: "deposit", engagementId: q.engagementId, quoteId: q.quoteId, amountPence: q.totals.depositPence, expectedPence: q.totals.depositPence, providerRef: `pi_dep_${n}` },
    "webhook:stripe",
  );
  const projectId = paid.projectId!;
  const r = await saveRequirements(h.db, projectId, EXAMPLE_REQUIREMENTS, "customer:portal");
  const b = await saveBrief(h.db, projectId, r.id, EXAMPLE_BRIEF, "agent:strategist");
  await passBuild(projectId, b.id);
  const token = await issuePortalLink(h.db, q.engagementId, "test");
  return { ...q, projectId, briefId: b.id, token };
}

async function passBuild(projectId: string, briefId: string, revisionId: string | null = null) {
  const build = await startBuild(h.db, projectId, briefId, "sesn_test", "agent:builder", revisionId);
  await finishBuild(h.db, build.id, { ok: true, previewUrl: `https://build-${build.attempt}.la-test.pages.dev`, artifactKey: `builds/${projectId}/${build.id}` }, "agent:builder");
  await recordQaRun(h.db, build.id, { rubricVersion: "1.0.0", findings: [], report: {} }, "agent:qa");
  return build.id;
}

const project = async (id: string) => (await h.db.select().from(schema.projects).where(eq(schema.projects.id, id)))[0]!;
const outboxKinds = async (projectId: string) =>
  (await h.db.select().from(schema.outbox)).filter((o) => (o.payload as { projectId?: string }).projectId === projectId).map((o) => o.kind);
const tasks = (projectId: string, type: string) => h.db.select().from(schema.tasks).where(and(eq(schema.tasks.entityId, projectId), eq(schema.tasks.type, type)));
const openEscalations = (kind: string) => h.db.select().from(schema.escalations).where(and(eq(schema.escalations.kind, kind), eq(schema.escalations.status, "open")));

async function payBalanceAndPublish(c: Awaited<ReturnType<typeof inReview>>) {
  await approveSite(h.db, c.projectId, "customer:portal");
  const v = await quoteView(h.db, c.quoteId);
  await applyPaymentEvent(
    h.db,
    { status: "succeeded", kind: "final", engagementId: c.engagementId, quoteId: c.quoteId, amountPence: v.totals.balancePence, expectedPence: v.totals.balancePence, providerRef: `pi_bal_${c.projectId}` },
    "webhook:stripe",
  );
  const [publish] = await tasks(c.projectId, TASK_TYPES.publish);
  return markPublished(h.db, c.projectId, { buildId: (publish!.payload as { buildId: string }).buildId, url: "https://la-test.pages.dev" }, "agent:delivery");
}

/** A stored site archive holding one index.html, as the publish step reads it. */
function siteArchive(html: string): Uint8Array {
  const dir = mkdtempSync(join(tmpdir(), "la-site-"));
  try {
    mkdirSync(join(dir, "site"));
    writeFileSync(join(dir, "site", "index.html"), html);
    execFileSync("tar", ["-czf", "site.tar.gz", "-C", "site", "."], { cwd: dir });
    return new Uint8Array(readFileSync(join(dir, "site.tar.gz")));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe("publishing", () => {
  it("a site with photo spaces or [CLIENT TO SUPPLY] markers is held and you're told; a finished one goes live", async () => {
    const c = await inReview();
    await approveSite(h.db, c.projectId, "customer:portal");
    const v = await quoteView(h.db, c.quoteId);
    await applyPaymentEvent(
      h.db,
      { status: "succeeded", kind: "final", engagementId: c.engagementId, quoteId: c.quoteId, amountPence: v.totals.balancePence, expectedPence: v.totals.balancePence, providerRef: `pi_bal_hold_${c.projectId}` },
      "webhook:stripe",
    );
    const [publish] = await tasks(c.projectId, TASK_TYPES.publish);
    let archive = siteArchive('<h1>Plumber in Poole</h1><figure data-photo-slot="van"><figcaption>Your photo · the van</figcaption></figure><p>Gas Safe [CLIENT TO SUPPLY]</p>');
    const published: string[] = [];
    const deps: AftercareDeps = {
      call: null as never,
      store: { put: async () => {}, get: async () => archive },
      publish: async (dir) => { published.push(readFileSync(join(dir, "index.html"), "utf8")); return "https://la-test.pages.dev"; },
      registrar,
      pages,
      probe: async () => ({ ok: true }),
    };
    const handler = aftercareHandlers(deps)[TASK_TYPES.publish]!;

    expect(await handler(publish as unknown as Task, { db: h.db } as never)).toMatchObject({ held: true });
    expect(published).toHaveLength(0);
    expect((await project(c.projectId)).wentLiveAt).toBeNull();
    const held = (await openEscalations("site_unfinished")).filter((e) => e.entityId === c.projectId);
    expect(held).toHaveLength(1);
    expect(held[0]!.summary).toContain("1 photo space and 1 [CLIENT TO SUPPLY] marker on index.html");

    archive = siteArchive("<h1>Plumber in Poole</h1><p>Gas Safe 123456</p>");
    expect(await handler(publish as unknown as Task, { db: h.db } as never)).toMatchObject({ url: "https://la-test.pages.dev" });
    expect(published).toHaveLength(1);
    expect((await project(c.projectId)).wentLiveAt).toBeInstanceOf(Date);
  });
});

describe("client review and revision rounds", () => {
  it("QA passing puts the site in front of the customer, with the package's rounds fixed at the start", async () => {
    const c = await inReview("portrait");
    const p = await project(c.projectId);
    expect(p).toMatchObject({ status: "client_review", revisionAllowance: 2 });
    expect(await outboxKinds(c.projectId)).toContain("email.review_ready");
    const mail = await composeCustomerEmail(h.db, "email.review_ready", (await h.db.select().from(schema.outbox).where(eq(schema.outbox.kind, "email.review_ready"))).at(-1)!.payload as Record<string, unknown>, {
      portalUrl: "https://portal.example",
      businessName: "Livearte",
      businessEmail: "hello@livearte.example",
    });
    expect(mail.text).toContain("you have 2 left");
    expect(mail.text).toContain("with nothing made up");
    expect(mail.text).toMatch(/https:\/\/build-\d+\.la-test\.pages\.dev/);
  });

  it("each request for changes is one round; past the allowance nothing is built and you're asked", async () => {
    const c = await inReview("portrait");
    for (const round of [1, 2]) {
      const r = await requestRevision(h.db, c.projectId, { changes: `Round ${round}: make the phone number bigger`, source: "portal" }, "customer:portal");
      expect(r).toMatchObject({ outcome: "building", round });
      expect((await project(c.projectId)).status).toBe("building");
      const [task] = (await tasks(c.projectId, TASK_TYPES.build)).filter((t) => (t.payload as { revisionId?: string }).revisionId === r.revisionId);
      expect(task).toBeDefined();
      await passBuild(c.projectId, c.briefId, r.revisionId);
      expect((await project(c.projectId)).status).toBe("client_review");
    }
    expect(await revisionSummary(h.db, c.projectId)).toEqual({ allowance: 2, used: 2, remaining: 0 });

    const over = await requestRevision(h.db, c.projectId, { changes: "And a new gallery page please", source: "portal" }, "customer:portal");
    expect(over.outcome).toBe("over_limit");
    expect((await project(c.projectId)).status).toBe("client_review");
    expect((await tasks(c.projectId, TASK_TYPES.build)).some((t) => (t.payload as { revisionId?: string }).revisionId === over.revisionId)).toBe(false);
    expect((await openEscalations("revision_limit")).some((e) => e.entityId === c.projectId)).toBe(true);
    expect(await outboxKinds(c.projectId)).toContain("email.changes_over_limit");

    // You allow one more: the held request is built as round 3.
    const extra = await allowExtraRound(h.db, over.revisionId, "owner:dashboard");
    expect(extra).toMatchObject({ outcome: "building", round: 3 });
    expect((await project(c.projectId)).revisionAllowance).toBe(3);
  });

  it("changes can't be asked for while the site is being built, and empty or huge requests are refused", async () => {
    const c = await inReview("sketch");
    await expect(requestRevision(h.db, c.projectId, { changes: "   ", source: "portal" }, "c")).rejects.toBeInstanceOf(ValidationError);
    await expect(requestRevision(h.db, c.projectId, { changes: "x".repeat(4_001), source: "portal" }, "c")).rejects.toBeInstanceOf(ValidationError);
    await requestRevision(h.db, c.projectId, { changes: "New photo on the home page", source: "portal" }, "c");
    await expect(requestRevision(h.db, c.projectId, { changes: "Another change", source: "portal" }, "c")).rejects.toBeInstanceOf(ValidationError);
  });
});

describe("balance and go-live", () => {
  it("approval asks for the balance; the site can't go live until it clears; then it's published and monitored", async () => {
    const c = await inReview("sketch");
    expect(await approveSite(h.db, c.projectId, "customer:portal")).toMatchObject({ outcome: "balance_due" });
    expect((await project(c.projectId)).status).toBe("final_payment");
    expect(await outboxKinds(c.projectId)).toContain("email.balance_due");
    await expect(markPublished(h.db, c.projectId, { buildId: randomUUID(), url: "https://x.pages.dev" }, "agent:delivery")).rejects.toBeInstanceOf(PolicyError);

    // A wrong amount is held, not published.
    const v = await quoteView(h.db, c.quoteId);
    const short = await applyPaymentEvent(
      h.db,
      { status: "succeeded", kind: "final", engagementId: c.engagementId, quoteId: c.quoteId, amountPence: 100, expectedPence: 100, providerRef: `pi_short_${n}` },
      "webhook:stripe",
    );
    expect(short.outcome).toBe("held_amount_mismatch");
    expect(await tasks(c.projectId, TASK_TYPES.publish)).toHaveLength(0);

    const paid = await applyPaymentEvent(
      h.db,
      { status: "succeeded", kind: "final", engagementId: c.engagementId, quoteId: c.quoteId, amountPence: v.totals.balancePence, expectedPence: v.totals.balancePence, providerRef: `pi_bal_${n}` },
      "webhook:stripe",
    );
    expect(paid.outcome).toBe("balance_cleared");
    const [publish] = await tasks(c.projectId, TASK_TYPES.publish);
    expect(publish).toBeDefined();
    const r = await markPublished(h.db, c.projectId, { buildId: (publish!.payload as { buildId: string }).buildId, url: "https://la-test.pages.dev" }, "agent:delivery");
    expect(r.first).toBe(true);
    const p = await project(c.projectId);
    expect(p).toMatchObject({ status: "aftercare", liveUrl: "https://la-test.pages.dev" });
    expect(p.wentLiveAt).toBeInstanceOf(Date);
    expect(await h.db.select().from(schema.monitors).where(eq(schema.monitors.projectId, c.projectId))).toHaveLength(1);
    expect(await outboxKinds(c.projectId)).toContain("email.site_live");
  });
});

describe("domains", () => {
  it("registering a domain needs the add-on on the quote; an existing domain doesn't", async () => {
    const c = await inReview("sketch");
    await expect(requestDomain(h.db, c.projectId, { mode: "register", name: "newname.co.uk", registrant: {} }, "c")).rejects.toBeInstanceOf(ValidationError);
    await expect(requestDomain(h.db, c.projectId, { mode: "existing", name: "not a domain" }, "c")).rejects.toBeInstanceOf(ValidationError);
    const d = await requestDomain(h.db, c.projectId, { mode: "existing", name: "https://www.Already-Mine.co.uk/home" }, "c");
    expect(d.name).toBe("already-mine.co.uk");
  });

  it("a paid-for domain is bought only after the balance clears, only within what the customer paid, in their name", async () => {
    const c = await inReview("sketch", true);
    const registrant = { firstName: "Sam", lastName: "Test", address1: "1 High Street", city: "Bournemouth", postalCode: "BH1 1AA", email: "sam@example.com", phone: "01202 123456" };
    await expect(requestDomain(h.db, c.projectId, { mode: "register", name: "aftercare-new.co.uk", registrant: { ...registrant, postalCode: "nope" } }, "c")).rejects.toBeInstanceOf(ValidationError);
    const d = await requestDomain(h.db, c.projectId, { mode: "register", name: "aftercare-new.co.uk", registrant }, "c");
    expect(await domainPurchaseDecision(h.db, d.id, 973)).toMatchObject({ allowed: false, reason: expect.stringContaining("hasn't cleared") });

    await payBalanceAndPublish(c);
    expect(await domainPurchaseDecision(h.db, d.id, 973)).toEqual({ allowed: true, costPence: 750 });
    expect((await domainPurchaseDecision(h.db, d.id, 2_500)).allowed).toBe(false);

    const [connect] = await tasks(c.projectId, TASK_TYPES.connectDomain);
    expect(connect).toBeDefined();
    const deps: AftercareDeps = { call: (async () => { throw new Error("no model here"); }) as never, store: { put: async () => {}, get: async () => new Uint8Array() }, publish: async () => "", registrar, pages, probe: async () => ({ ok: true }) };
    registrarCalls.length = 0;
    await aftercareHandlers(deps)[TASK_TYPES.connectDomain]!(connect as unknown as Task, { db: h.db } as never);
    expect(registrarCalls).toEqual([
      "register aftercare-new.co.uk 973",
      "registrant aftercare-new.co.uk Sam Test BH1 1AA",
      expect.stringMatching(/^cname www\.aftercare-new\.co\.uk la-[a-z0-9-]+\.pages\.dev$/),
      "forward aftercare-new.co.uk https://www.aftercare-new.co.uk",
    ]);
    expect(pagesCalls.at(-1)).toMatch(/ www\.aftercare-new\.co\.uk$/);
    const [row] = await h.db.select().from(schema.domains).where(eq(schema.domains.id, d.id));
    expect(row).toMatchObject({ status: "awaiting_dns", costUsdCents: 973 });
    expect(row!.registeredAt).toBeInstanceOf(Date);

    // A second run can't buy it again.
    expect((await domainPurchaseDecision(h.db, d.id, 973)).allowed).toBe(false);

    expect(await recordDomainHosting(h.db, d.id, { status: "active" }, "system:sweep")).toBe("active");
    expect((await project(c.projectId)).liveUrl).toBe("https://www.aftercare-new.co.uk");
    const [m] = await h.db.select().from(schema.monitors).where(eq(schema.monitors.projectId, c.projectId));
    expect(m!.url).toBe("https://www.aftercare-new.co.uk");
    expect(await outboxKinds(c.projectId)).toContain("email.domain_active");
  });

  it("a domain dearer than the customer paid is not bought; you're asked instead", async () => {
    const c = await inReview("sketch", true);
    await requestDomain(h.db, c.projectId, { mode: "register", name: "pricey-name.com", registrant: { firstName: "A", lastName: "B", address1: "1 Road", city: "Poole", postalCode: "BH15 1AA", email: "a@b.example", phone: "01202 123456" } }, "c");
    await payBalanceAndPublish(c);
    const [connect] = await tasks(c.projectId, TASK_TYPES.connectDomain);
    priceUsdCents = 4_999;
    registrarCalls.length = 0;
    const deps = { call: null as never, store: null as never, publish: null as never, registrar, pages, probe: null as never };
    await aftercareHandlers(deps)[TASK_TYPES.connectDomain]!(connect as unknown as Task, { db: h.db } as never);
    priceUsdCents = 973;
    expect(registrarCalls.some((x) => x.startsWith("register"))).toBe(false);
    const [row] = await h.db.select().from(schema.domains).where(eq(schema.domains.projectId, c.projectId));
    expect(row!.status).toBe("failed");
    expect((await openEscalations("domain_failed")).some((e) => e.entityId === c.projectId)).toBe(true);
  });
});

describe("care plan", () => {
  it("changes after go-live need the plan; on it, they're built, reviewed and capped per month", async () => {
    const c = await inReview("sketch");
    await payBalanceAndPublish(c);
    await expect(requestRevision(h.db, c.projectId, { changes: "New prices", source: "portal" }, "c")).rejects.toBeInstanceOf(ValidationError);

    // Stripe often sends the first invoice before the plan is recorded: that must not be lost.
    // It fails (so the webhook answers 500 and Stripe resends it), then records on the resend.
    const early = { type: "invoice_paid" as const, providerRef: `sub_${n}`, invoiceRef: `in_first_${n}`, amountPence: 2_900 };
    await expect(applySubscriptionEvent(h.db, early, "webhook:stripe")).rejects.toThrow(/isn't recorded yet/);
    await applySubscriptionEvent(h.db, { type: "started", providerRef: `sub_${n}`, engagementId: c.engagementId, projectId: c.projectId, planCode: "care", pricePence: 2_900 }, "webhook:stripe");
    expect(await outboxKinds(c.projectId)).toContain("email.care_started");
    await applySubscriptionEvent(h.db, early, "webhook:stripe");
    const [firstMonth] = await h.db.select().from(schema.payments).where(eq(schema.payments.providerRef, `in_first_${n}`));
    expect(firstMonth).toMatchObject({ kind: "recurring", status: "succeeded", amountPence: 2_900 });

    const first = await requestRevision(h.db, c.projectId, { changes: "New prices", source: "portal" }, "c");
    expect(first).toMatchObject({ outcome: "building", round: null });
    await passBuild(c.projectId, c.briefId, first.revisionId);
    expect((await project(c.projectId)).status).toBe("client_review");
    // Approving a change on a live site publishes it straight away: no second balance.
    expect(await approveSite(h.db, c.projectId, "customer:portal")).toMatchObject({ outcome: "publishing" });
    const publishes = await tasks(c.projectId, TASK_TYPES.publish);
    await markPublished(h.db, c.projectId, { buildId: (publishes.at(-1)!.payload as { buildId: string }).buildId, url: "https://la-test.pages.dev" }, "agent:delivery");
    expect((await project(c.projectId)).status).toBe("aftercare");
    expect(await outboxKinds(c.projectId)).toContain("email.changes_live");

    const second = await requestRevision(h.db, c.projectId, { changes: "New photo", source: "portal" }, "c");
    await passBuild(c.projectId, c.briefId, second.revisionId);
    await approveSite(h.db, c.projectId, "customer:portal");
    await markPublished(h.db, c.projectId, { buildId: ((await tasks(c.projectId, TASK_TYPES.publish)).at(-1)!.payload as { buildId: string }).buildId, url: "https://la-test.pages.dev" }, "agent:delivery");
    const third = await requestRevision(h.db, c.projectId, { changes: "One more", source: "portal" }, "c");
    expect(third.outcome).toBe("over_limit");

    await applySubscriptionEvent(h.db, { type: "invoice_paid", providerRef: `sub_${n}`, invoiceRef: `in_${n}`, amountPence: 2_900 }, "webhook:stripe");
    const [pay] = await h.db.select().from(schema.payments).where(eq(schema.payments.providerRef, `in_${n}`));
    expect(pay).toMatchObject({ kind: "recurring", status: "succeeded", amountPence: 2_900 });

    await applySubscriptionEvent(h.db, { type: "updated", providerRef: `sub_${n}`, status: "cancelled", currentPeriodEnd: null, cancelAtPeriodEnd: false }, "webhook:stripe");
    expect(await outboxKinds(c.projectId)).toContain("email.care_ended");
  });
});

describe("monitoring and help requests", () => {
  it("two failed checks open a ticket, tell you and the customer; recovery closes it", async () => {
    const c = await inReview("sketch");
    await payBalanceAndPublish(c);
    expect(await recordMonitorCheck(h.db, c.projectId, { ok: false, statusCode: 503 })).toBe("up");
    expect(await recordMonitorCheck(h.db, c.projectId, { ok: false, statusCode: 503 })).toBe("went_down");
    expect(await recordMonitorCheck(h.db, c.projectId, { ok: false, error: "timed out" })).toBe("down");
    const [ticket] = await h.db.select().from(schema.supportTickets).where(eq(schema.supportTickets.projectId, c.projectId));
    expect(ticket).toMatchObject({ source: "monitor", category: "fault" });
    expect((await openEscalations("site_down")).some((e) => e.entityId === c.projectId)).toBe(true);
    expect((await outboxKinds(c.projectId)).filter((k) => k === "email.site_down")).toHaveLength(1);

    expect(await recordMonitorCheck(h.db, c.projectId, { ok: true, statusCode: 200 })).toBe("recovered");
    const [closed] = await h.db.select().from(schema.supportTickets).where(eq(schema.supportTickets.id, ticket!.id));
    expect(closed!.status).toBe("closed");
    expect(await outboxKinds(c.projectId)).toContain("email.site_recovered");
  });

  it("a help request goes to the Delivery agent; money, complaints and unplanned changes come to you", async () => {
    const c = await inReview("sketch");
    await expect(openTicket(h.db, c.projectId, { subject: "Hi", body: "Help", source: "customer" }, "c")).rejects.toBeInstanceOf(ValidationError);
    await payBalanceAndPublish(c);
    const t1 = await openTicket(h.db, c.projectId, { subject: "Opening hours", body: "How do I change my opening hours?", source: "customer" }, "c");
    expect((await tasks(c.projectId, TASK_TYPES.answerTicket)).map((t) => (t.payload as { ticketId: string }).ticketId)).toContain(t1);

    const base = { category: "question" as const, action: "reply" as const, reply: "Reply with your new hours and we'll update them.", changes: "", reason: "" };
    expect(enforceTicketRules(base, false)).toMatchObject({ action: "reply" });
    expect(enforceTicketRules({ ...base, reply: "We'll refund £50." }, true)).toMatchObject({ action: "escalate" });
    expect(enforceTicketRules({ ...base, category: "complaint" }, true)).toMatchObject({ action: "escalate" });
    expect(enforceTicketRules({ ...base, category: "change_request", action: "change_request", changes: "New hours" }, false)).toMatchObject({ action: "escalate" });

    expect(await recordTicketAnswer(h.db, t1, enforceTicketRules(base, false), "agent:delivery")).toBe("replied");
    expect(await outboxKinds(c.projectId)).toContain("email.ticket_reply");

    const t2 = await openTicket(h.db, c.projectId, { subject: "Refund", body: "I want my money back", source: "customer" }, "c");
    expect(await recordTicketAnswer(h.db, t2, { action: "escalate", category: "billing", reason: "Refund request" }, "agent:delivery")).toBe("escalated");
    expect((await openEscalations("ticket")).some((e) => e.dedupeKey === `ticket:${t2}`)).toBe(true);
    expect(await outboxKinds(c.projectId)).toContain("email.ticket_received");
  });
});

describe("the customer's page", () => {
  const form = (o: Record<string, string>) => new URLSearchParams(o).toString();
  const post = (url: string, body: Record<string, string> = {}) =>
    app.inject({ method: "POST", url, payload: form(body), headers: { "content-type": "application/x-www-form-urlencoded" } });

  it("review, changes, approval, balance, web address, care plan and help all work from the private link", async () => {
    const c = await inReview("portrait");
    // The draft is held to its paced send time: until then the page doesn't show it.
    const early = await app.inject(`/portal/${c.token}`);
    expect(early.body).toContain("Your site is nearly ready");
    expect(early.body).not.toContain("Approve my site");
    const [held] = await h.db.select().from(schema.outbox).where(and(eq(schema.outbox.kind, "email.review_ready"), sql`${schema.outbox.payload}->>'projectId' = ${c.projectId}`));
    expect(held!.nextAttemptAt.getTime()).toBeGreaterThan(Date.now());
    expect(held!.nextAttemptAt.getUTCMinutes() % 15).not.toBe(0);
    // At least 4 hours after the details were complete, and a "we've started" email went first.
    expect(held!.nextAttemptAt.getTime()).toBeGreaterThanOrEqual(held!.createdAt.getTime() + 4 * 3_600_000 - 60_000);
    const [ack] = await h.db.select().from(schema.outbox).where(eq(schema.outbox.idempotencyKey, `details-received:${c.projectId}`));
    expect(ack!.nextAttemptAt.getTime()).toBeLessThan(held!.nextAttemptAt.getTime());
    const ackMail = await composeCustomerEmail(h.db, "email.details_received", ack!.payload as Record<string, unknown>, { portalUrl: "https://example.test", businessName: "Livearte", businessEmail: "hello@example.test" });
    expect(ackMail.subject).toBe("We've started on your website");
    expect(ackMail.text).toContain("within 2 working days");
    await h.db.update(schema.outbox).set({ nextAttemptAt: new Date(Date.now() - 1000) }).where(eq(schema.outbox.id, held!.id));

    const home = await app.inject(`/portal/${c.token}`);
    expect(home.statusCode).toBe(200);
    expect(home.body).toContain("ready to review");
    expect(home.body).toContain("You have 2 left");
    expect(home.headers["cache-control"]).toBe("no-store");

    const changes = await post(`/portal/${c.token}/changes`, { changes: "Swap the hero photo" });
    expect(changes.body).toContain("we're on it");
    await passBuild(c.projectId, c.briefId);

    expect((await post(`/portal/${c.token}/approve`)).statusCode).toBe(400);
    expect((await post(`/portal/${c.token}/approve`, { confirm: "yes" })).body).toContain("Pay the balance");
    const pay = await post(`/portal/${c.token}/balance`);
    expect(pay.statusCode).toBe(303);
    const v = await quoteView(h.db, c.quoteId);
    expect(checkouts.at(-1)).toMatchObject({ kind: "final", amountPence: v.totals.balancePence, quoteId: c.quoteId });

    const domainForm = await app.inject(`/portal/${c.token}/domain`);
    expect(domainForm.body).toContain("Do you already own it?");
    expect(domainForm.body).not.toContain("register it for me");
    expect((await post(`/portal/${c.token}/domain`, { mode: "existing", name: "portal-own.co.uk" })).body).toContain("portal-own.co.uk");

    // The balance arrives through Stripe's signed webhook.
    const event = {
      id: `evt_${randomUUID()}`,
      object: "event",
      type: "checkout.session.completed",
      data: { object: { id: "cs_x", object: "checkout.session", mode: "payment", payment_status: "paid", amount_total: v.totals.balancePence, payment_intent: `pi_portal_bal_${n}`, metadata: { kind: "final", quoteId: c.quoteId, engagementId: c.engagementId, expectedPence: String(v.totals.balancePence) } } },
    };
    const payload = JSON.stringify(event);
    const ts = Math.floor(Date.now() / 1000);
    const sig = createHmac("sha256", WEBHOOK_SECRET).update(`${ts}.${payload}`).digest("hex");
    const hook = await app.inject({ method: "POST", url: "/webhooks/stripe", payload, headers: { "content-type": "application/json", "stripe-signature": `t=${ts},v1=${sig}` } });
    expect(hook.json()).toMatchObject({ outcome: "balance_cleared" });
    const [publish] = await tasks(c.projectId, TASK_TYPES.publish);
    await markPublished(h.db, c.projectId, { buildId: (publish!.payload as { buildId: string }).buildId, url: "https://la-portal.pages.dev" }, "agent:delivery");

    const live = await app.inject(`/portal/${c.token}`);
    expect(live.body).toContain("https://la-portal.pages.dev");
    expect(live.body).toContain("Start my care plan");
    expect((await post(`/portal/${c.token}/care`)).statusCode).toBe(303);
    expect(subCheckouts.at(-1)).toMatchObject({ projectId: c.projectId, planCode: "care", pricePence: 2_900 });

    // Stripe confirms the subscription through the signed webhook too.
    const subEvent = JSON.stringify({
      id: `evt_${randomUUID()}`,
      object: "event",
      type: "checkout.session.completed",
      data: { object: { id: "cs_sub", object: "checkout.session", mode: "subscription", subscription: `sub_portal_${n}`, payment_status: "paid", metadata: { kind: "care", engagementId: c.engagementId, projectId: c.projectId, planCode: "care", pricePence: "2900" } } },
    });
    const ts2 = Math.floor(Date.now() / 1000);
    const sig2 = createHmac("sha256", WEBHOOK_SECRET).update(`${ts2}.${subEvent}`).digest("hex");
    expect((await app.inject({ method: "POST", url: "/webhooks/stripe", payload: subEvent, headers: { "content-type": "application/json", "stripe-signature": `t=${ts2},v1=${sig2}` } })).json()).toMatchObject({ outcome: "started" });

    const onPlan = await app.inject(`/portal/${c.token}`);
    expect(onPlan.body).toContain("Cancel my care plan");
    expect(onPlan.body).toContain("Ask for a change");
    expect((await post(`/portal/${c.token}/care/cancel`)).body).toContain("will stop");
    expect(cancelled).toContain(`sub_portal_${n}`);

    expect((await post(`/portal/${c.token}/help`, { subject: "Question", body: "Can I add a page?" })).body).toContain("We've got your message");
  });
});
