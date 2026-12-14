import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { schema } from "@livearte/db";
import {
  acceptQuote,
  agentHeadroomPence,
  assertAgentMayRun,
  createProject,
  currentPrivacyNotice,
  currentTerms,
  fundingPhase,
  moneySummary,
  PolicyError,
  projectAiBudget,
  quotePackage,
  recordAgentRun,
  registerManualLead,
  seedAgentConfig,
  setTestAllowance,
  ValidationError,
} from "@livearte/core";
import { buildServer } from "../apps/api/src/server";
import { freshDb } from "./helpers";

/**
 * M8 test run (owner decision, 14 Dec 2026): before going live, Stripe runs in test mode and AI is
 * paid from an owner allowance of at most £15. Test payments are never money; the first live
 * payment ends the allowance for good.
 */
let h: Awaited<ReturnType<typeof freshDb>>;
let app: ReturnType<typeof buildServer>;

beforeAll(async () => {
  h = await freshDb();
  await seedAgentConfig(h.db);
  app = buildServer({
    version: "test",
    checkDb: async () => true,
    portal: { db: h.db, publicUrl: "https://portal.test", terms: () => currentTerms(), privacy: () => currentPrivacyNotice(), verifyStripe: (raw: Buffer) => JSON.parse(raw.toString()) } as never,
  });
});
afterAll(async () => {
  delete process.env.STRIPE_SECRET_KEY;
  await app?.close();
  await h?.close();
});

let n = 0;
async function quoted(code = "sketch") {
  n++;
  const { accountId } = await registerManualLead(h.db, { businessName: `Test Cafe ${n}`, contactName: "Sam", email: `sam@testcafe${n}.example` }, "owner");
  const q = await quotePackage(h.db, { accountId, packageCode: code }, "system:sales");
  await acceptQuote(h.db, q.quoteId, "webhook:portal");
  return q;
}
const paid = (q: Awaited<ReturnType<typeof quoted>>, livemode: boolean) => ({
  id: `evt_${randomUUID()}`,
  object: "event",
  type: "checkout.session.completed",
  livemode,
  data: {
    object: {
      id: `cs_${randomUUID()}`,
      payment_status: "paid",
      amount_total: q.totals.depositPence,
      payment_intent: `pi_${randomUUID().slice(0, 8)}`,
      metadata: { kind: "deposit", quoteId: q.quoteId, engagementId: q.engagementId, expectedPence: String(q.totals.depositPence) },
    },
  },
});
const webhook = (event: object) => app.inject({ method: "POST", url: "/webhooks/stripe", payload: JSON.stringify(event), headers: { "content-type": "application/json", "stripe-signature": "x" } });

describe("the test run", () => {
  it("a test-mode payment runs the journey but funds no AI by itself", async () => {
    process.env.STRIPE_SECRET_KEY = "sk_test_x";
    const q = await quoted();
    const r = await webhook(paid(q, false));
    expect(r.json()).toMatchObject({ outcome: "deposit_cleared" });
    const [p] = await h.db.select().from(schema.payments).where(eq(schema.payments.engagementId, q.engagementId));
    expect(p!.livemode).toBe(false);
    await expect(assertAgentMayRun(h.db, "sales")).rejects.toMatchObject({ code: "UNFUNDED" });
    const m = await moneySummary(h.db, { from: new Date(Date.now() - 86_400_000), to: new Date(Date.now() + 60_000) });
    expect(m.cashInPence).toBe(0);
    expect(m.testPaymentsPence).toBe(q.totals.depositPence);
    expect(await fundingPhase(h.db)).toEqual({ liveSince: null, testAllowancePence: 0 });
  });

  it("only the owner sets the allowance, at most £15", async () => {
    await expect(setTestAllowance(h.db, 1_500, "agent:sales")).rejects.toBeInstanceOf(PolicyError);
    await expect(setTestAllowance(h.db, 1_501, "owner:dashboard")).rejects.toBeInstanceOf(ValidationError);
    await setTestAllowance(h.db, 1_500, "owner:dashboard");
    expect((await fundingPhase(h.db)).testAllowancePence).toBe(1_500);
  });

  it("the allowance pays for selling and project work, and no more than £15 in all", async () => {
    expect(await assertAgentMayRun(h.db, "sales")).toEqual({ model: "claude-sonnet-5-5" });
    const [e] = await h.db.select().from(schema.engagements).limit(1);
    const project = await createProject(h.db, e!.id, "agent:crm");
    // The project's own cap comes from its test deposit (10% of £197.50) while testing.
    expect((await projectAiBudget(h.db, project)).capPence).toBe(1_975);
    expect(await agentHeadroomPence(h.db, "builder", { projectId: project })).toBe(1_500);
    // ~£15.40 of Sonnet output uses the allowance up.
    await recordAgentRun(h.db, { agent: "builder", model: "claude-sonnet-5-5", projectId: project, usage: { inputTokens: 0, outputTokens: 2_000_000 }, outcome: "ok" });
    await expect(assertAgentMayRun(h.db, "qa", { projectId: project })).rejects.toMatchObject({ code: "UNFUNDED" });
    await expect(assertAgentMayRun(h.db, "sales")).rejects.toMatchObject({ code: "UNFUNDED" });
  });

  it("with live keys, a test-mode event is ignored entirely", async () => {
    process.env.STRIPE_SECRET_KEY = "sk_live_x";
    const q = await quoted();
    expect((await webhook(paid(q, false))).json()).toEqual({ received: true, ignored: "test_mode" });
    expect(await h.db.select().from(schema.payments).where(eq(schema.payments.engagementId, q.engagementId))).toHaveLength(0);
  });

  it("the first live payment ends the test run for good; test spend doesn't count against real money", async () => {
    const q = await quoted("portrait");
    expect((await webhook(paid(q, true))).json()).toMatchObject({ outcome: "deposit_cleared" });
    const phase = await fundingPhase(h.db);
    expect(phase.liveSince).toBeInstanceOf(Date);
    expect(phase.testAllowancePence).toBe(0);
    await expect(setTestAllowance(h.db, 1_000, "owner:dashboard")).rejects.toBeInstanceOf(PolicyError);
    // Real money: £475 deposit. Selling gets 5% (£23.75); the £15.40 spent while testing isn't owed.
    expect(await assertAgentMayRun(h.db, "sales")).toEqual({ model: "claude-sonnet-5-5" });
    // The test-run project's test deposit no longer funds anything.
    const [testProject] = await h.db.select().from(schema.projects).limit(1);
    expect((await projectAiBudget(h.db, testProject!.id)).capPence).toBe(0);
  });
});
