import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { schema } from "@livearte/db";
import {
  assertAgentMayRun,
  claimTask,
  completeTask,
  createProject,
  enqueueOutbox,
  enqueueTask,
  escalateStuckProjects,
  failTask,
  flushOutbox,
  getOrCreateEngagement,
  isSuppressed,
  PolicyError,
  raiseEscalation,
  recordAgentRun,
  renewLease,
  resumeAgent,
  runWatchdog,
  seedAgentConfig,
  setProspectStatus,
  suppress,
  TransitionError,
  upsertAccount,
} from "@livearte/core";
import { freshDb } from "./helpers";

let h: Awaited<ReturnType<typeof freshDb>>;
beforeAll(async () => {
  h = await freshDb();
  await seedAgentConfig(h.db);
});
afterAll(async () => {
  await h?.close();
});

const task = async (id: string) => (await h.db.select().from(schema.tasks).where(eq(schema.tasks.id, id)))[0]!;
const openEscalations = (key: string) =>
  h.db.select().from(schema.escalations).where(sql`${schema.escalations.dedupeKey} = ${key} and status = 'open'`);

describe("tasks: crash recovery (Phase 9 'an agent crashes')", () => {
  it("a task whose worker dies is reclaimed and finished by another worker", async () => {
    const id = await enqueueTask(h.db, { type: "test.crash", payload: { n: 1 } });
    const claimed = await claimTask(h.db, "worker-A", ["test.crash"], 60_000);
    expect(claimed?.id).toBe(id);
    // worker-A crashes: no complete/fail. Its lease runs out.
    await h.db.update(schema.tasks).set({ leaseExpiresAt: new Date(Date.now() - 1000) }).where(eq(schema.tasks.id, id));
    const report = await runWatchdog(h.db);
    expect(report.requeued).toBeGreaterThanOrEqual(1);
    // Backoff: make it due now, then worker-B picks it up.
    await h.db.update(schema.tasks).set({ runAt: new Date() }).where(eq(schema.tasks.id, id));
    const again = await claimTask(h.db, "worker-B", ["test.crash"], 60_000);
    expect(again?.id).toBe(id);
    expect(again?.attempts).toBe(2);
    // The dead worker can't complete it any more…
    expect(await completeTask(h.db, id, "worker-A")).toBe(false);
    expect(await renewLease(h.db, id, "worker-A", 60_000)).toBe(false);
    // …the live one can.
    expect(await renewLease(h.db, id, "worker-B", 60_000)).toBe(true);
    expect(await completeTask(h.db, id, "worker-B", { ok: true })).toBe(true);
    expect((await task(id)).status).toBe("succeeded");
    const events = await h.db.select().from(schema.taskEvents).where(eq(schema.taskEvents.taskId, id));
    expect(events.map((e) => e.event)).toEqual(["queued", "claimed", "lease_expired", "retry_scheduled", "claimed", "succeeded"]);
  });

  it("two workers never get the same task", async () => {
    const ids = await Promise.all([1, 2, 3, 4].map((i) => enqueueTask(h.db, { type: "test.race", payload: { i } })));
    const claims = await Promise.all(["w1", "w2", "w3", "w4", "w5", "w6"].map((w) => claimTask(h.db, w, ["test.race"], 60_000)));
    const got = claims.filter(Boolean).map((t) => t!.id);
    expect(new Set(got).size).toBe(got.length);
    expect(got.sort()).toEqual([...ids].sort());
  });

  it("retries with backoff, then dead-letters and tells the owner", async () => {
    const id = await enqueueTask(h.db, { type: "test.flaky", maxAttempts: 2 });
    await claimTask(h.db, "w", ["test.flaky"], 60_000);
    expect(await failTask(h.db, id, "w", "API 529 overloaded", { retryable: true })).toBe("retry");
    const t1 = await task(id);
    expect(t1.status).toBe("queued");
    expect(t1.runAt.getTime()).toBeGreaterThan(Date.now() + 50_000);
    await h.db.update(schema.tasks).set({ runAt: new Date() }).where(eq(schema.tasks.id, id));
    await claimTask(h.db, "w", ["test.flaky"], 60_000);
    expect(await failTask(h.db, id, "w", "API 529 overloaded", { retryable: true })).toBe("dead_letter");
    expect((await task(id)).status).toBe("dead_letter");
    expect(await openEscalations(`task:${id}`)).toHaveLength(1);
    expect(await failTask(h.db, id, "w", "again", { retryable: true })).toBe("lost_lease");
  });

  it("permanent failures dead-letter immediately", async () => {
    const id = await enqueueTask(h.db, { type: "test.bad" });
    await claimTask(h.db, "w", ["test.bad"], 60_000);
    expect(await failTask(h.db, id, "w", "invalid input", { retryable: false })).toBe("dead_letter");
  });

  it("a lease expiring on the last attempt dead-letters via the watchdog", async () => {
    const id = await enqueueTask(h.db, { type: "test.lastgasp", maxAttempts: 1 });
    await claimTask(h.db, "w", ["test.lastgasp"], 60_000);
    await h.db.update(schema.tasks).set({ leaseExpiresAt: new Date(Date.now() - 1000) }).where(eq(schema.tasks.id, id));
    expect((await runWatchdog(h.db)).deadLettered).toBeGreaterThanOrEqual(1);
    expect((await task(id)).status).toBe("dead_letter");
  });

  it("idempotency keys stop duplicate work (Phase 9 'duplicate project creation')", async () => {
    const a = await enqueueTask(h.db, { type: "test.once", idempotencyKey: "inbound-email:abc" });
    const b = await enqueueTask(h.db, { type: "test.once", idempotencyKey: "inbound-email:abc" });
    expect(a).toBe(b);
    const e = await getOrCreateEngagement(h.db, (await upsertAccount(h.db, { name: "Dup Ltd", domain: "dup.example" }, "t")).account.id, "t");
    expect(await createProject(h.db, e, "t")).toBe(await createProject(h.db, e, "t"));
  });

  it("claiming with no handled types returns nothing", async () => {
    expect(await claimTask(h.db, "w", [], 60_000)).toBeNull();
  });
});

describe("outbox: external effects are delivered exactly once", () => {
  it("delivers, retries failures, and never re-sends a delivered item", async () => {
    await enqueueOutbox(h.db, { kind: "test.email", idempotencyKey: "mail-1", payload: { to: "a@example.com" } });
    await enqueueOutbox(h.db, { kind: "test.email", idempotencyKey: "mail-1", payload: { to: "a@example.com" } });
    const sent: string[] = [];
    let fail = true;
    const handlers = {
      "test.email": async (_p: Record<string, unknown>, ctx: { idempotencyKey: string }) => {
        if (fail) throw new Error("Postmark down");
        sent.push(ctx.idempotencyKey);
      },
    };
    expect(await flushOutbox(h.db, handlers)).toEqual({ sent: 0, retried: 1, dead: 0 });
    fail = false;
    expect((await flushOutbox(h.db, handlers)).sent).toBe(0); // not due yet (backoff)
    await h.db.update(schema.outbox).set({ nextAttemptAt: new Date() }).where(eq(schema.outbox.idempotencyKey, "mail-1"));
    expect((await flushOutbox(h.db, handlers)).sent).toBe(1);
    expect(await flushOutbox(h.db, handlers)).toEqual({ sent: 0, retried: 0, dead: 0 });
    expect(sent).toEqual(["mail-1"]);
  });

  it("recovers items stuck in 'sending' after a sender crash", async () => {
    await enqueueOutbox(h.db, { kind: "test.crashy", idempotencyKey: "crashy-1", payload: {} });
    await h.db
      .update(schema.outbox)
      .set({ status: "sending", leaseExpiresAt: new Date(Date.now() - 1000) })
      .where(eq(schema.outbox.idempotencyKey, "crashy-1"));
    expect((await flushOutbox(h.db, { "test.crashy": async () => {} })).sent).toBe(1);
  });

  it("gives up after max attempts and reports it", async () => {
    await enqueueOutbox(h.db, { kind: "test.doomed", idempotencyKey: "doomed-1", payload: {} });
    await h.db.update(schema.outbox).set({ attempts: 5 }).where(eq(schema.outbox.idempotencyKey, "doomed-1"));
    const dead: string[] = [];
    const r = await flushOutbox(h.db, { "test.doomed": async () => { throw new Error("nope"); } }, async (d) => {
      dead.push(d.kind);
    });
    expect(r.dead).toBe(1);
    expect(dead).toEqual(["test.doomed"]);
  });

  it("leaves kinds with no handler pending (nothing is faked as sent)", async () => {
    await enqueueOutbox(h.db, { kind: "email.not_built_yet", idempotencyKey: "nb-1", payload: {} });
    await flushOutbox(h.db, { "test.email": async () => {} });
    const [row] = await h.db.select().from(schema.outbox).where(eq(schema.outbox.idempotencyKey, "nb-1"));
    expect(row!.status).toBe("pending");
    expect(await flushOutbox(h.db, {})).toEqual({ sent: 0, retried: 0, dead: 0 });
  });
});

describe("agent budgets and pausing (Phase 9 'a project exceeds its budget')", () => {
  // These tests are about the daily and monthly caps, so AI is funded here with an owner seed.
  // Funding from customer payments has its own tests (funding.integration.test.ts).
  const setSeed = (pence: number) =>
    h.db.insert(schema.policySettings).values({ key: "ai_seed_pence", value: pence }).onConflictDoUpdate({ target: schema.policySettings.key, set: { value: pence } });

  it("records a builder session whose run time is fractional (Managed Agents reports e.g. 551.176s)", async () => {
    const cost = await recordAgentRun(h.db, {
      agent: "builder",
      model: "claude-opus-5-5",
      usage: { inputTokens: 1000, outputTokens: 200, runtimeSeconds: 551.176 },
      outcome: "session:satisfied",
    });
    expect(cost).toBeGreaterThan(0);
    const [run] = await h.db.select().from(schema.agentRuns).where(eq(schema.agentRuns.outcome, "session:satisfied"));
    expect(run!.runtimeSeconds).toBe(552);
  });

  it("an agent over its daily cap is paused and the owner told", async () => {
    await setSeed(100_000);
    await assertAgentMayRun(h.db, "qa");
    // QA's cap is £5.00/day. Spend ~£6.16 in one run.
    await recordAgentRun(h.db, { agent: "qa", model: "claude-opus-5-5", usage: { inputTokens: 2_000_000, outputTokens: 0 }, outcome: "ok" });
    await expect(assertAgentMayRun(h.db, "qa")).rejects.toMatchObject({ code: "BUDGET_EXCEEDED" });
    const [cfg] = await h.db.select().from(schema.agentConfig).where(eq(schema.agentConfig.agent, "qa"));
    expect(cfg!.enabled).toBe(false);
    expect(await openEscalations("agent_paused:qa")).toHaveLength(1);
    await expect(assertAgentMayRun(h.db, "qa")).rejects.toMatchObject({ code: "AGENT_PAUSED" });
    await resumeAgent(h.db, "qa", "owner");
    await expect(assertAgentMayRun(h.db, "qa")).rejects.toBeInstanceOf(PolicyError); // still over today's cap
  });

  it("the global monthly cap stops every agent", async () => {
    await h.db.update(schema.policySettings).set({ value: 1 }).where(eq(schema.policySettings.key, "monthly_ai_cap_pence"));
    await expect(assertAgentMayRun(h.db, "delivery")).rejects.toThrow(/monthly AI cap/);
    await h.db.update(schema.policySettings).set({ value: 30_000 }).where(eq(schema.policySettings.key, "monthly_ai_cap_pence"));
    await setSeed(0);
  });
});

describe("leads: duplicates and opt-outs (Phase 9 'a duplicate lead is discovered')", () => {
  it("the same business found by different routes is one account", async () => {
    const a = await upsertAccount(h.db, { name: "Smith Plumbing Ltd", placeId: "ChIJ123", phone: "01632 960 777" }, "agent:bd");
    const b = await upsertAccount(h.db, { name: "Smith Plumbing", domain: "https://www.smithplumbing.example/", phone: "+44 1632 960777" }, "agent:bd");
    const c = await upsertAccount(h.db, { name: "SMITH PLUMBING LTD", companyNumber: "1234567", domain: "smithplumbing.example", legalForm: "ltd" }, "agent:bd");
    expect(a.created).toBe(true);
    expect(b.created).toBe(false);
    expect(b.account.id).toBe(a.account.id);
    expect(c.account.id).toBe(a.account.id);
    expect(c.account.companyNumber).toBe("01234567");
    expect(c.account.legalForm).toBe("ltd");
  });

  it("opt-outs are honoured across identifiers and are permanent", async () => {
    await suppress(h.db, { type: "email", value: "Owner@Joes-Cafe.example", reason: "unsubscribe link", source: "email" }, "webhook:postmark");
    await suppress(h.db, { type: "domain", value: "blocked.example", reason: "asked us to stop", source: "reply" }, "agent:sales");
    expect(await isSuppressed(h.db, { email: "owner@joes-cafe.example" })).toBe(true);
    expect(await isSuppressed(h.db, { email: "other@joes-cafe.example" })).toBe(false);
    expect(await isSuppressed(h.db, { email: "anyone@blocked.example" })).toBe(true);
    expect(await isSuppressed(h.db, { domain: "www.blocked.example" })).toBe(true);
    expect(await isSuppressed(h.db, {})).toBe(false);
  });

  it("an opted-out prospect can never be moved back into contact", async () => {
    const { account } = await upsertAccount(h.db, { name: "Gone Ltd", domain: "gone.example" }, "t");
    await setProspectStatus(h.db, account.id, "opted_out", "webhook:postmark");
    await expect(setProspectStatus(h.db, account.id, "contacted", "agent:sales")).rejects.toBeInstanceOf(TransitionError);
  });
});

describe("watchdog: nothing stays stuck", () => {
  it("escalates a project stuck past its SLA, once", async () => {
    const e = await getOrCreateEngagement(h.db, (await upsertAccount(h.db, { name: "Stuck Ltd", domain: "stuck.example" }, "t")).account.id, "t");
    const p = await createProject(h.db, e, "t");
    await h.db.execute(sql`alter table projects disable trigger projects_guard`);
    await h.db.update(schema.projects).set({ status: "qa", statusChangedAt: sql`now() - interval '3 hours'` }).where(eq(schema.projects.id, p));
    await h.db.execute(sql`alter table projects enable trigger projects_guard`);
    expect(await escalateStuckProjects(h.db)).toBeGreaterThanOrEqual(1);
    expect(await escalateStuckProjects(h.db)).toBe(0);
    expect(await openEscalations(`project:${p}:stuck:qa`)).toHaveLength(1);
    // Once the project moves on, the next sweep closes the alert by itself.
    await h.db.execute(sql`alter table projects disable trigger projects_guard`);
    await h.db.update(schema.projects).set({ status: "client_review", statusChangedAt: sql`now()` }).where(eq(schema.projects.id, p));
    await h.db.execute(sql`alter table projects enable trigger projects_guard`);
    await escalateStuckProjects(h.db);
    expect(await openEscalations(`project:${p}:stuck:qa`)).toHaveLength(0);
  });

  it("escalations are deduplicated while open", async () => {
    expect(await raiseEscalation(h.db, { kind: "x", summary: "s", dedupeKey: "dedupe-test" })).toBe(true);
    expect(await raiseEscalation(h.db, { kind: "x", summary: "s", dedupeKey: "dedupe-test" })).toBe(false);
  });
});
