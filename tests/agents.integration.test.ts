import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { schema } from "@livearte/db";
import {
  acceptQuote,
  createProject,
  createQuote,
  EXAMPLE_BRIEF,
  EXAMPLE_REQUIREMENTS,
  getOrCreateEngagement,
  recordPayment,
  requestSendQuote,
  saveRequirements,
  upsertAccount,
} from "@livearte/core";
import { writeBrief } from "@livearte/agents";
import { scripted } from "../packages/agents/src/testing";
import { freshDb } from "./helpers";

let h: Awaited<ReturnType<typeof freshDb>>;
beforeAll(async () => {
  h = await freshDb();
});
afterAll(async () => {
  await h?.close();
});

let n = 0;
async function projectWithRequirements(): Promise<string> {
  n++;
  const { account } = await upsertAccount(h.db, { name: `Agent Co ${n}`, domain: `agent${n}.example`, legalForm: "ltd" }, "test");
  const e = await getOrCreateEngagement(h.db, account.id, "agent:sales");
  const q = await createQuote(h.db, { engagementId: e, lines: [{ description: "Website", unitPricePence: 90_000 }] }, "agent:sales");
  await requestSendQuote(h.db, q, "agent:sales");
  await acceptQuote(h.db, q, "webhook:portal");
  await recordPayment(h.db, { engagementId: e, kind: "deposit", amountPence: 45_000, status: "succeeded", providerRef: `pi_a_${e}` }, "webhook:stripe");
  const p = await createProject(h.db, e, "agent:crm");
  await saveRequirements(h.db, p, EXAMPLE_REQUIREMENTS, "portal:customer");
  return p;
}
const status = async (p: string) => (await h.db.select().from(schema.projects).where(eq(schema.projects.id, p)))[0]!.status;
const invented = { ...EXAMPLE_BRIEF, claims: [...EXAMPLE_BRIEF.claims, { text: "Which? Trusted Trader", source: "business.whichTrustedTrader" }] };

describe("Strategist", () => {
  it("gets the rejection reasons back, fixes the brief, and the build starts", async () => {
    const p = await projectWithRequirements();
    const call = scripted([invented, EXAMPLE_BRIEF]);
    const r = await writeBrief(h.db, call, p);
    expect(r.attempts).toBe(2);
    expect(await status(p)).toBe("building");
    const second = JSON.stringify(call.requests[1]!.messages);
    expect(second).toContain("business.whichTrustedTrader");
    expect(second).toContain("C11");
  });

  it("escalates to the owner after three invalid briefs", async () => {
    const p = await projectWithRequirements();
    await expect(writeBrief(h.db, scripted([invented, invented, invented]), p)).rejects.toThrow(/maximum attempts/);
    expect(await status(p)).toBe("escalated");
    const esc = await h.db.select().from(schema.escalations).where(eq(schema.escalations.entityId, p));
    expect(esc.map((e) => e.kind)).toContain("brief_rejected");
  });
});
