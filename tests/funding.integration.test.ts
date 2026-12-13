import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { schema } from "@livearte/db";
import {
  acceptQuote,
  agentHeadroomPence,
  assertAgentMayRun,
  createProject,
  createQuote,
  getOrCreateEngagement,
  projectAiBudget,
  recordAgentRun,
  recordPayment,
  requestSendQuote,
  seedAgentConfig,
  upsertAccount,
} from "@livearte/core";
import { freshDb } from "./helpers";

/**
 * Owner rule (13 Dec 2026): customers pay for the AI, never the owner. Agents can't spend
 * until a customer's money has cleared, and a project's work spends only that customer's share.
 */
let h: Awaited<ReturnType<typeof freshDb>>;
beforeAll(async () => {
  h = await freshDb();
  await seedAgentConfig(h.db);
});
afterAll(async () => {
  await h?.close();
});

async function paidProject(name: string, depositPence: number): Promise<string> {
  const { account } = await upsertAccount(h.db, { name, domain: `${name.toLowerCase().replace(/\W+/g, "")}.example`, legalForm: "ltd" }, "test");
  const e = await getOrCreateEngagement(h.db, account.id, "agent:sales");
  const q = await createQuote(h.db, { engagementId: e, lines: [{ description: "Website", unitPricePence: depositPence * 2 }] }, "agent:sales");
  await requestSendQuote(h.db, q, "agent:sales");
  await acceptQuote(h.db, q, "webhook:portal");
  await recordPayment(h.db, { engagementId: e, kind: "deposit", amountPence: depositPence, status: "succeeded", providerRef: `pi_${e}` }, "webhook:stripe");
  return createProject(h.db, e, "agent:crm");
}
const escalation = async (key: string) => (await h.db.select().from(schema.escalations).where(eq(schema.escalations.dedupeKey, key)))[0];

describe("AI is funded by sales, not the owner", () => {
  it("before the first sale, every agent is refused and the owner told once", async () => {
    await expect(assertAgentMayRun(h.db, "sales")).rejects.toMatchObject({ code: "UNFUNDED" });
    await expect(assertAgentMayRun(h.db, "business_development")).rejects.toMatchObject({ code: "UNFUNDED" });
    expect(await agentHeadroomPence(h.db, "builder")).toBe(0);
    expect(await escalation("ai_unfunded")).toBeDefined();
    // Refused, not paused: agents carry on by themselves once a payment clears.
    const [cfg] = await h.db.select().from(schema.agentConfig).where(eq(schema.agentConfig.agent, "sales"));
    expect(cfg!.enabled).toBe(true);
  });

  it("a cleared deposit funds that project's work, up to its own share", async () => {
    const p = await paidProject("Funded Joinery", 47_500); // £475 deposit on a £950 job
    expect(await assertAgentMayRun(h.db, "strategist", { projectId: p })).toEqual({ model: "claude-sonnet-5-5" });
    expect(await projectAiBudget(h.db, p)).toEqual({ capPence: 4_750, spentPence: 0, remainingPence: 4_750 }); // 10%
    // The Builder's session cap can't exceed what this project has left.
    expect(await agentHeadroomPence(h.db, "builder", { projectId: p })).toBe(4_000); // the Builder's £40 daily cap is tighter

    // Spend the project's whole allowance (~£47.75 of Sonnet output).
    await recordAgentRun(h.db, { agent: "builder", model: "claude-sonnet-5-5", projectId: p, usage: { inputTokens: 0, outputTokens: 6_200_000 }, outcome: "ok" });
    await expect(assertAgentMayRun(h.db, "qa", { projectId: p })).rejects.toMatchObject({ code: "BUDGET_EXCEEDED" });
    expect(await escalation(`project:${p}:ai_budget`)).toBeDefined();
  });

  it("one customer's money can't be spent on another customer's project", async () => {
    const a = await paidProject("First Plumbing", 20_000);
    const b = await paidProject("Second Plumbing", 20_000);
    // Project A's allowance is £20 (10% of £200); spend ~£20.79 on it.
    await recordAgentRun(h.db, { agent: "delivery", model: "claude-sonnet-5-5", projectId: a, usage: { inputTokens: 0, outputTokens: 2_700_000 }, outcome: "ok" });
    await expect(assertAgentMayRun(h.db, "strategist", { projectId: a })).rejects.toMatchObject({ code: "BUDGET_EXCEEDED" });
    await expect(assertAgentMayRun(h.db, "strategist", { projectId: b })).resolves.toBeDefined();
  });

  it("refunded money stops counting as funding", async () => {
    const before = await agentHeadroomPence(h.db, "sales");
    await h.db.update(schema.payments).set({ status: "refunded" });
    expect(before).toBeGreaterThan(0);
    await expect(assertAgentMayRun(h.db, "sales")).rejects.toMatchObject({ code: "UNFUNDED" });
  });
});
