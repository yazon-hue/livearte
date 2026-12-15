import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { schema } from "@livearte/db";
import {
  acceptQuote,
  createProject,
  createQuote,
  EXAMPLE_BRIEF,
  EXAMPLE_REQUIREMENTS,
  finishBuild,
  getOrCreateEngagement,
  MAX_QA_LOOPS,
  recordPayment,
  recordQaRun,
  requestSendQuote,
  saveBrief,
  saveRequirements,
  startBuild,
  TASK_TYPES,
  upsertAccount,
  ValidationError,
} from "@livearte/core";
import { freshDb } from "./helpers";

let h: Awaited<ReturnType<typeof freshDb>>;
beforeAll(async () => {
  h = await freshDb();
});
afterAll(async () => {
  await h?.close();
});

let n = 0;
async function paidProject(): Promise<string> {
  n++;
  const { account } = await upsertAccount(h.db, { name: `Delivery Co ${n}`, domain: `delivery${n}.example`, legalForm: "ltd" }, "test");
  const e = await getOrCreateEngagement(h.db, account.id, "agent:sales");
  const q = await createQuote(h.db, { engagementId: e, lines: [{ description: "5-page website", unitPricePence: 80_000 }] }, "agent:sales");
  await requestSendQuote(h.db, q, "agent:sales");
  await acceptQuote(h.db, q, "webhook:portal");
  await recordPayment(h.db, { engagementId: e, kind: "deposit", amountPence: 40_000, status: "succeeded", providerRef: `pi_d_${e}` }, "webhook:stripe");
  return createProject(h.db, e, "agent:crm");
}
const status = async (p: string) => (await h.db.select().from(schema.projects).where(eq(schema.projects.id, p)))[0]!.status;
const tasksFor = (p: string) => h.db.select().from(schema.tasks).where(eq(schema.tasks.entityId, p));
const blocker = (ruleId: string) => ({ ruleId, severity: "blocker" as const, level: "fail" as const, source: "browser" as const, page: "/", message: "x" });

describe("delivery pipeline records", () => {
  it("incomplete requirements are saved but don't start the brief", async () => {
    const p = await paidProject();
    const r = await saveRequirements(h.db, p, { ...EXAMPLE_REQUIREMENTS, business: { ...EXAMPLE_REQUIREMENTS.business, team: [] } }, "portal:customer");
    expect(r.complete).toBe(false);
    expect(await status(p)).toBe("requirements");
    expect(await tasksFor(p)).toHaveLength(0);
  });

  it("invalid requirements are refused with field-level issues", async () => {
    const p = await paidProject();
    await expect(saveRequirements(h.db, p, { business: {} }, "portal:customer")).rejects.toBeInstanceOf(ValidationError);
  });

  it("requirements → brief → build → preview → QA pass, each step queuing the next agent", async () => {
    const p = await paidProject();
    const r = await saveRequirements(h.db, p, EXAMPLE_REQUIREMENTS, "portal:customer");
    expect(r).toMatchObject({ complete: true, version: 1 });
    expect(await status(p)).toBe("brief");
    expect((await tasksFor(p)).map((t) => t.type)).toEqual([TASK_TYPES.writeBrief]);

    const b = await saveBrief(h.db, p, r.id, EXAMPLE_BRIEF, "agent:strategist");
    expect(await status(p)).toBe("building");
    expect((await tasksFor(p)).map((t) => t.type)).toContain(TASK_TYPES.build);

    const build = await startBuild(h.db, p, b.id, "sesn_test", "agent:builder");
    await finishBuild(h.db, build.id, { ok: true, previewUrl: "https://abc.livearte-previews.pages.dev" }, "agent:builder");
    expect(await status(p)).toBe("qa");

    const qa = await recordQaRun(h.db, build.id, { rubricVersion: "1.0.0", findings: [], report: {} }, "agent:qa");
    expect(qa).toMatchObject({ verdict: "pass", projectStatus: "client_review" });
  });

  it("a brief with an invented claim is refused and the project stays in brief", async () => {
    const p = await paidProject();
    const r = await saveRequirements(h.db, p, EXAMPLE_REQUIREMENTS, "portal:customer");
    const bad = { ...EXAMPLE_BRIEF, claims: [{ text: "Award-winning", source: "business.awards" }] };
    await expect(saveBrief(h.db, p, r.id, bad, "agent:strategist")).rejects.toThrow(/issue/);
    expect(await status(p)).toBe("brief");
  });

  it("a brief written from stale requirements is refused", async () => {
    const p = await paidProject();
    const r1 = await saveRequirements(h.db, p, EXAMPLE_REQUIREMENTS, "portal:customer");
    await saveRequirements(h.db, p, { ...EXAMPLE_REQUIREMENTS, competitors: ["x"] }, "portal:customer");
    await expect(saveBrief(h.db, p, r1.id, EXAMPLE_BRIEF, "agent:strategist")).rejects.toThrow(/requirements changed/);
  });

  it("QA failure sends findings back to the Builder, and repeated failure escalates to the owner", async () => {
    const p = await paidProject();
    const r = await saveRequirements(h.db, p, EXAMPLE_REQUIREMENTS, "portal:customer");
    const b = await saveBrief(h.db, p, r.id, EXAMPLE_BRIEF, "agent:strategist");

    let last = "";
    for (let i = 0; i <= MAX_QA_LOOPS; i++) {
      const build = await startBuild(h.db, p, b.id, null, "agent:builder");
      await finishBuild(h.db, build.id, { ok: true, previewUrl: `https://p${i}.pages.dev` }, "agent:builder");
      const qa = await recordQaRun(h.db, build.id, { rubricVersion: "1.0.0", findings: [blocker("K9")], report: {} }, "agent:qa");
      expect(qa.verdict).toBe("fail");
      last = qa.projectStatus;
      if (i < MAX_QA_LOOPS) expect(last).toBe("building");
    }
    expect(last).toBe("escalated");
    const fixTasks = (await tasksFor(p)).filter((t) => (t.payload as { fixQaRunId?: string }).fixQaRunId);
    expect(fixTasks).toHaveLength(MAX_QA_LOOPS);
    const esc = await h.db.select().from(schema.escalations).where(eq(schema.escalations.entityId, p));
    expect(esc.map((e) => e.kind)).toContain("project_escalated");
  });

  it("the verdict is recomputed from findings, never taken from the agent", async () => {
    const p = await paidProject();
    const r = await saveRequirements(h.db, p, EXAMPLE_REQUIREMENTS, "portal:customer");
    const b = await saveBrief(h.db, p, r.id, EXAMPLE_BRIEF, "agent:strategist");
    const build = await startBuild(h.db, p, b.id, null, "agent:builder");
    await finishBuild(h.db, build.id, { ok: true, previewUrl: "https://x.pages.dev" }, "agent:builder");
    const qa = await recordQaRun(h.db, build.id, { rubricVersion: "1.0.0", findings: [blocker("R1")], report: { verdict: "pass" } }, "agent:qa");
    expect(qa.verdict).toBe("fail");
    const findings = await h.db.select().from(schema.qaFindings).where(eq(schema.qaFindings.qaRunId, qa.id));
    expect(findings).toHaveLength(1);
  });

  it("a failed build escalates instead of looping", async () => {
    const p = await paidProject();
    const r = await saveRequirements(h.db, p, EXAMPLE_REQUIREMENTS, "portal:customer");
    const b = await saveBrief(h.db, p, r.id, EXAMPLE_BRIEF, "agent:strategist");
    const build = await startBuild(h.db, p, b.id, null, "agent:builder");
    await finishBuild(h.db, build.id, { ok: false, error: "npm install failed" }, "agent:builder");
    expect(await status(p)).toBe("escalated");
  });
});
