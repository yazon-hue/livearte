import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { schema } from "@livearte/db";
import {
  acceptQuote,
  approveSite,
  composeCustomerEmail,
  createProject,
  createQuote,
  EXAMPLE_BRIEF,
  EXAMPLE_REQUIREMENTS,
  getOrCreateEngagement,
  recordPayment,
  requestSendQuote,
  retryTask,
  runCustomerChasers,
  runWatchdog,
  saveRequirements,
  seedAgentConfig,
  setOutreachMode,
  setTestAllowance,
  upsertAccount,
  writeOutreachSetting,
} from "@livearte/core";
import type { ModelCaller } from "@livearte/agents";
import type { AssetStore } from "@livearte/integrations";
import { scripted } from "../packages/agents/src/testing";
import { runOnce } from "../apps/worker/src/dispatcher";
import { pipelineHandlers, type PipelineDeps } from "../apps/worker/src/pipeline";
import { notSent, runOutreachWindow, type OutreachDeps } from "../apps/worker/src/outreach";
import { freshDb } from "./helpers";

/**
 * M8 chaos: what happens when things break mid-flight. The worker is killed during a build,
 * Claude is overloaded, the mail server is down, a customer stops replying. In every case the
 * work must resume on its own, nothing may be done twice, and the owner hears only when a
 * person is actually needed.
 */
let h: Awaited<ReturnType<typeof freshDb>>;
let site: string;
const DAY = 86_400_000;
const memory = new Map<string, Uint8Array>();
const store: AssetStore = { put: async (k, b) => void memory.set(k, b), get: async (k) => memory.get(k)! };

beforeAll(async () => {
  h = await freshDb();
  await seedAgentConfig(h.db);
  // AI is paid for from the owner's test allowance, as on the cloud test run.
  await setTestAllowance(h.db, 1_500, "owner:dashboard");
  site = mkdtempSync(join(tmpdir(), "la-chaos-"));
  writeFileSync(join(site, "index.html"), "<!doctype html><title>x</title>");
  mkdirSync(join(site, "contact"));
}, 60_000);
afterAll(async () => {
  await h?.close();
  rmSync(site, { recursive: true, force: true });
});

let seq = 0;
async function paidProject(): Promise<{ projectId: string; engagementId: string }> {
  seq++;
  const { account } = await upsertAccount(h.db, { name: `Chaos Plumbing ${seq}`, domain: `chaos${seq}.example`, legalForm: "ltd" }, "test");
  await h.db.insert(schema.contacts).values({ accountId: account.id, name: "Sam Chaos", email: `sam@chaos${seq}.example`, role: "owner" });
  const e = await getOrCreateEngagement(h.db, account.id, "agent:sales");
  const q = await createQuote(h.db, { engagementId: e, lines: [{ description: "Website", unitPricePence: 95_000 }] }, "agent:sales");
  await requestSendQuote(h.db, q, "agent:sales");
  await acceptQuote(h.db, q, "webhook:portal");
  await recordPayment(h.db, { engagementId: e, kind: "deposit", amountPence: 47_500, status: "succeeded", providerRef: `pi_chaos_${seq}`, livemode: false }, "webhook:stripe");
  return { projectId: await createProject(h.db, e, "agent:crm"), engagementId: e };
}
const project = async (id: string) => (await h.db.select().from(schema.projects).where(eq(schema.projects.id, id)))[0]!;
const tasksFor = (id: string) => h.db.select().from(schema.tasks).where(eq(schema.tasks.entityId, id));
const escalations = () => h.db.select().from(schema.escalations);
/** Each test starts with an empty queue, so a worker only picks up that test's work. */
const clearQueue = () => h.db.update(schema.tasks).set({ status: "succeeded" }).where(eq(schema.tasks.status, "queued"));
/** What the chasers queued for one project or quote. */
const chased = (id: string) => h.db.select().from(schema.outbox).where(sql`${schema.outbox.idempotencyKey} like ${`chase:%:${id}:%`}`);

describe("the worker is killed in the middle of a build", () => {
  it("another worker picks the build up; the dead one's late result changes nothing", async () => {
    await clearQueue();
    const { projectId } = await paidProject();
    await saveRequirements(h.db, projectId, EXAMPLE_REQUIREMENTS, "customer:portal");
    let release!: (v: unknown) => void;
    const hung = new Promise((r) => (release = r));
    const deps = (build: PipelineDeps["build"]): PipelineDeps => ({
      call: scripted([EXAMPLE_BRIEF]),
      build,
      deploy: async (_dir, _p, branch) => `https://${branch}.preview.test`,
      store,
    });
    // The brief, then worker A starts the build and hangs (the container is killed).
    expect(await runOnce(h.db, "worker-A", pipelineHandlers(deps(async () => ({ sessionId: "x", siteDir: site, outcome: "satisfied", usd: 0 }))))).toBe(true);
    const zombie = runOnce(
      h.db,
      "worker-A",
      pipelineHandlers(deps(async () => (await hung, { sessionId: "sesn_dead", siteDir: site, outcome: "satisfied", usd: 0 }))),
    );
    await expect.poll(async () => (await h.db.select().from(schema.builds).where(eq(schema.builds.projectId, projectId))).length).toBe(1);

    // Five minutes pass with no lease renewal: the watchdog gives the task back to the queue.
    await h.db.update(schema.tasks).set({ leaseExpiresAt: new Date(Date.now() - 60_000) }).where(and(eq(schema.tasks.entityId, projectId), eq(schema.tasks.status, "running")));
    expect(await runWatchdog(h.db)).toMatchObject({ requeued: 1, deadLettered: 0 });
    await h.db.update(schema.tasks).set({ runAt: new Date() }).where(eq(schema.tasks.entityId, projectId));

    // Worker B (the restarted container) builds it.
    expect(await runOnce(h.db, "worker-B", pipelineHandlers(deps(async () => ({ sessionId: "sesn_new", siteDir: site, outcome: "satisfied", usd: 0 }))))).toBe(true);
    const builds = await h.db.select().from(schema.builds).where(eq(schema.builds.projectId, projectId)).orderBy(schema.builds.attempt);
    expect(builds.map((b) => b.status)).toEqual(["abandoned", "succeeded"]); // no ghost build left "running"
    expect((await project(projectId)).status).toBe("qa"); // preview deployed, QA queued

    // The dead worker's build finally returns: it can't finish its old build or the task.
    release(null);
    await zombie;
    const after = await h.db.select().from(schema.builds).where(eq(schema.builds.projectId, projectId)).orderBy(schema.builds.attempt);
    expect(after.map((b) => b.status)).toEqual(["abandoned", "succeeded"]);
    const build = (await tasksFor(projectId)).find((t) => t.type === "builder.build")!;
    expect(build).toMatchObject({ status: "succeeded", leaseOwner: null });
    expect(await escalations()).toHaveLength(0);
  });
});

describe("Claude is overloaded (529)", () => {
  const overloaded = () => Object.assign(new Error("529 Overloaded"), { status: 529 });

  it("the task waits and retries with backoff, then carries on, with no alarm", async () => {
    await clearQueue();
    const { projectId } = await paidProject();
    await saveRequirements(h.db, projectId, EXAMPLE_REQUIREMENTS, "customer:portal");
    let calls = 0;
    const ok = scripted([EXAMPLE_BRIEF]);
    const call: ModelCaller = async (req) => (++calls <= 2 ? Promise.reject(overloaded()) : ok(req));
    const handlers = pipelineHandlers({ call, build: async () => ({ sessionId: "s", siteDir: site, outcome: "satisfied", usd: 0 }), deploy: async () => "https://p.test", store });

    for (let i = 0; i < 2; i++) {
      expect(await runOnce(h.db, "worker-1", handlers)).toBe(true);
      const [t] = await tasksFor(projectId);
      expect(t).toMatchObject({ status: "queued", lastError: "529 Overloaded" });
      expect(t!.runAt.getTime()).toBeGreaterThan(Date.now()); // backing off, not hammering
      await h.db.update(schema.tasks).set({ runAt: new Date() }).where(eq(schema.tasks.id, t!.id));
    }
    expect(await runOnce(h.db, "worker-1", handlers)).toBe(true);
    expect((await project(projectId)).status).toBe("building");
    expect(await escalations()).toHaveLength(0);
  });

  it("if it stays down, the task stops after its attempts and the owner is told once; the project is intact", async () => {
    await clearQueue();
    const { projectId } = await paidProject();
    await saveRequirements(h.db, projectId, EXAMPLE_REQUIREMENTS, "customer:portal");
    const handlers = pipelineHandlers({ call: async () => Promise.reject(overloaded()), build: async () => ({ sessionId: "s", siteDir: site, outcome: "satisfied", usd: 0 }), deploy: async () => "", store });
    for (let i = 0; i < 10; i++) {
      await h.db.update(schema.tasks).set({ runAt: new Date() }).where(and(eq(schema.tasks.entityId, projectId), eq(schema.tasks.status, "queued")));
      if (!(await runOnce(h.db, "worker-1", handlers))) break;
    }
    const [t] = await tasksFor(projectId);
    expect(t!.status).toBe("dead_letter");
    const open = (await escalations()).filter((e) => e.entityId === projectId);
    expect(open).toHaveLength(1);
    expect(open[0]!.summary).toContain("529 Overloaded");
    expect((await project(projectId)).status).toBe("brief"); // nothing half-done, nothing lost
    // Spend: failed calls cost nothing, so the allowance is untouched by the outage.
    const [spent] = await h.db.execute<{ n: string }>(sql`select coalesce(sum(cost_millipence),0)::text as n from agent_runs where project_id = ${projectId}`);
    expect(Number(spent!.n)).toBe(0);

    // Claude is back: only you can send it round again, and it carries on from where it stopped.
    await expect(retryTask(h.db, t!.id, "agent:delivery")).rejects.toMatchObject({ code: "NOT_ALLOWED" });
    await retryTask(h.db, t!.id, "owner:dashboard");
    expect((await escalations()).filter((e) => e.entityId === projectId && e.status === "open")).toHaveLength(0);
    const back = pipelineHandlers({ call: scripted([EXAMPLE_BRIEF]), build: async () => ({ sessionId: "s", siteDir: site, outcome: "satisfied", usd: 0 }), deploy: async () => "", store });
    expect(await runOnce(h.db, "worker-1", back)).toBe(true);
    expect((await project(projectId)).status).toBe("building");
    await expect(retryTask(h.db, t!.id, "owner:dashboard")).rejects.toMatchObject({ code: "NOT_ALLOWED" }); // not stopped any more
  });
});

describe("the mail server is down", () => {
  it("knows which errors prove an email never left", () => {
    expect(notSent(Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNECTION" }))).toBe(true);
    expect(notSent(Object.assign(new Error("getaddrinfo ENOTFOUND smtp.gmail.com"), { code: "EDNS" }))).toBe(true);
    expect(notSent(Object.assign(new Error("Invalid login"), { code: "EAUTH", responseCode: 535 }))).toBe(true);
    expect(notSent(Object.assign(new Error("421 try later"), { responseCode: 421 }))).toBe(true);
    // A timeout mid-send may have delivered it: never resend to a prospect.
    expect(notSent(Object.assign(new Error("Timeout"), { code: "ETIMEDOUT" }))).toBe(false);
    expect(notSent(new Error("something odd"))).toBe(false);
  });

  it("outreach waits for the next window and is sent once the server is back, exactly once", async () => {
    const old = new Date(Date.now() - 15 * DAY);
    for (let i = 0; i < 20; i++) {
      const { account } = await upsertAccount(h.db, { name: `Reviewed ${i}`, domain: `reviewed${i}.example` }, "test");
      await h.db.insert(schema.outreachMessages).values({ accountId: account.id, channel: "email", step: 0, mode: "shadow", status: "shadow", toEmail: `a@reviewed${i}.example`, subject: "s", body: "b", review: "good", reviewedAt: new Date(), createdAt: old });
    }
    await writeOutreachSetting(h.db, "icoRegistration", "ZB123456", "owner:dashboard");
    await setOutreachMode(h.db, "live", "owner:dashboard");
    const { account } = await upsertAccount(h.db, { name: "Mail Down Bakery", domain: "maildown.example" }, "test");
    await h.db.update(schema.accounts).set({ prospectStatus: "qualified", leadChannel: "email", legalForm: "ltd", companyStatus: "active" }).where(eq(schema.accounts.id, account.id));
    const [msg] = await h.db
      .insert(schema.outreachMessages)
      .values({ accountId: account.id, channel: "email", step: 0, mode: "live", status: "queued", toEmail: "hello@maildown.example", subject: "Your site", body: "Hello", sendAfter: new Date(Date.now() - 60_000) })
      .returning();

    const sent: string[] = [];
    let down = true;
    const deps = {
      mailer: () => ({
        address: "vincent@livearte-mail.example",
        send: async (m: { to: string }) => {
          if (down) throw Object.assign(new Error("connect ECONNREFUSED 142.250.0.1:587"), { code: "ECONNECTION" });
          sent.push(m.to);
          return { messageId: "x" };
        },
      }),
      portalUrl: () => "https://portal.test",
    } as unknown as OutreachDeps;

    const firstTry = new Date(Date.now() + 60_000);
    expect(await runOutreachWindow(h.db, deps, firstTry)).toMatchObject({ sent: 0, failed: 1 });
    const [waiting] = await h.db.select().from(schema.outreachMessages).where(eq(schema.outreachMessages.id, msg!.id));
    expect(waiting).toMatchObject({ status: "queued" });
    expect(waiting!.sendAfter!.getTime()).toBeGreaterThan(firstTry.getTime());

    down = false;
    const later = new Date(firstTry.getTime() + 2 * 3_600_000);
    expect(await runOutreachWindow(h.db, deps, later)).toMatchObject({ sent: 1 });
    expect(await runOutreachWindow(h.db, deps, new Date(later.getTime() + 3_600_000))).toMatchObject({ sent: 0 });
    expect(sent).toEqual(["hello@maildown.example"]);
  });
});

describe("a customer stops replying", () => {
  it("details: reminders on day 3 and 10, the owner on day 21, each once", async () => {
    const { projectId } = await paidProject();
    const since = (await project(projectId)).statusChangedAt;
    const at = (d: number) => new Date(since.getTime() + d * DAY);
    const kinds = async () => (await chased(projectId)).map((o) => o.kind).sort();
    await runCustomerChasers(h.db, at(1));
    expect(await kinds()).toEqual([]);
    await runCustomerChasers(h.db, at(3.1));
    await runCustomerChasers(h.db, at(4)); // not every day
    expect(await kinds()).toEqual(["email.reminder"]);
    await runCustomerChasers(h.db, at(10.5));
    await runCustomerChasers(h.db, at(22));
    await runCustomerChasers(h.db, at(23));
    expect(await kinds()).toEqual(["email.reminder", "email.reminder", "notify.owner"]);
    const [alert] = (await chased(projectId)).filter((o) => o.kind === "notify.owner");
    expect(alert!.payload).toMatchObject({ message: expect.stringContaining("hasn't replied for 22 days") });
  });

  it("a quote closes after its 30 days (terms 3.1) and can no longer be accepted", async () => {
    const { account } = await upsertAccount(h.db, { name: "Quiet Cafe", domain: "quietcafe.example" }, "test");
    await h.db.insert(schema.contacts).values({ accountId: account.id, name: "Jo", email: "jo@quietcafe.example", role: "owner" });
    const e = await getOrCreateEngagement(h.db, account.id, "agent:sales");
    const q = await createQuote(h.db, { engagementId: e, lines: [{ description: "Website", unitPricePence: 39_500 }] }, "agent:sales");
    await requestSendQuote(h.db, q, "agent:sales");
    const [{ sentAt }] = (await h.db.select().from(schema.quotes).where(eq(schema.quotes.id, q))) as [{ sentAt: Date }];
    await runCustomerChasers(h.db, new Date(sentAt.getTime() + 8 * DAY));
    expect((await chased(q)).map((o) => o.kind)).toEqual(["email.reminder"]);
    expect(await runCustomerChasers(h.db, new Date(sentAt.getTime() + 31 * DAY))).toMatchObject({ quotesClosed: 1 });
    const [closed] = await h.db.select().from(schema.quotes).where(eq(schema.quotes.id, q));
    expect(closed!.status).toBe("expired");
    await expect(acceptQuote(h.db, q, "webhook:portal")).rejects.toThrow();
  });

  it("a quiet review after the final round is taken as approved 14 days on (terms 5.5); the balance is then due", async () => {
    const { projectId } = await paidProject();
    await saveRequirements(h.db, projectId, EXAMPLE_REQUIREMENTS, "customer:portal");
    await clearQueue();
    // Straight to review with the last round used, as if the customer had had all their changes.
    const [reqs] = await h.db.select().from(schema.requirements).where(eq(schema.requirements.projectId, projectId));
    const [brief] = await h.db.insert(schema.briefs).values({ projectId, requirementsId: reqs!.id, version: 1, data: EXAMPLE_BRIEF, createdBy: "test" } as never).returning();
    const [b] = await h.db.insert(schema.builds).values({ projectId, briefId: brief!.id, attempt: 1, status: "succeeded", previewUrl: "https://p.test", artifactKey: "k" }).returning();
    await h.db.insert(schema.qaRuns).values({ buildId: b!.id, verdict: "pass", blockers: 0, standardFailures: 0, rubricVersion: "t", report: {} } as never);
    await h.db.update(schema.projects).set({ status: "client_review", revisionAllowance: 0, statusChangedAt: new Date() }).where(eq(schema.projects.id, projectId));
    const since = (await project(projectId)).statusChangedAt;
    await runCustomerChasers(h.db, new Date(since.getTime() + 12.5 * DAY));
    const [reminder] = await chased(projectId);
    expect((await project(projectId)).status).toBe("client_review");
    expect(reminder!.payload).toMatchObject({ stage: "review", completesOn: expect.any(String) });
    expect(await runCustomerChasers(h.db, new Date(since.getTime() + 14.2 * DAY))).toMatchObject({ reviewsCompleted: 1 });
    expect((await project(projectId)).status).toBe("final_payment");
    const audits = await h.db.select().from(schema.auditLog).where(and(eq(schema.auditLog.entityId, projectId), eq(schema.auditLog.action, "site.deemed_approved")));
    expect(audits).toHaveLength(1);
    await expect(approveSite(h.db, projectId, "customer:portal")).rejects.toThrow(); // already moved on
    // Then the balance is chased like anything else.
    const due = (await project(projectId)).statusChangedAt;
    await runCustomerChasers(h.db, new Date(due.getTime() + 3.5 * DAY));
    expect((await chased(projectId)).filter((o) => (o.payload as { stage: string }).stage === "balance")).toHaveLength(1);
  });

  it("every reminder the chasers queued renders as a real email with a working private link", async () => {
    const ctx = { portalUrl: "https://portal.test", businessName: "Livearte", businessEmail: "hello@livearte.example" };
    const queued = await h.db.select().from(schema.outbox).where(eq(schema.outbox.kind, "email.reminder"));
    const stages = new Set<string>();
    for (const o of queued) {
      const m = await composeCustomerEmail(h.db, o.kind, o.payload as Record<string, unknown>, ctx);
      stages.add(String((o.payload as { stage: string }).stage));
      expect(m.to).toMatch(/@/);
      expect(m.text).toMatch(/https:\/\/portal\.test\/portal\/[\w-]+/);
      expect(m.text).not.toMatch(/undefined|null|NaN/);
    }
    expect([...stages].sort()).toEqual(["balance", "details", "quote", "review"]);
  });

  it("with rounds still left, a quiet review is never approved for them: the owner hears instead", async () => {
    const { projectId } = await paidProject();
    await h.db.update(schema.projects).set({ status: "client_review", revisionAllowance: 2, statusChangedAt: new Date() }).where(eq(schema.projects.id, projectId));
    const since = (await project(projectId)).statusChangedAt;
    await runCustomerChasers(h.db, new Date(since.getTime() + 31 * DAY));
    expect((await project(projectId)).status).toBe("client_review");
    expect((await chased(projectId)).map((o) => o.kind).sort()).toEqual(["email.reminder", "notify.owner"]);
  });
});
