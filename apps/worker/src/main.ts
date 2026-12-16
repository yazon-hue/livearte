import { hostname } from "node:os";
import { PgBoss } from "pg-boss";
import { z } from "zod";
import { baseEnvSchema, captureError, createLogger, initSentry, loadEnv, pingHeartbeat } from "@livearte/config";
import { createDb, recordHeartbeat } from "@livearte/db";
import { MissingIntegrationError } from "@livearte/integrations";
import { flushOutbox, raiseEscalation, runCustomerChasers, runWatchdog, seedAgentConfig, type OutboxHandler } from "@livearte/core";
import { chargeUnrecordedBuildSessions } from "@livearte/agents";
import { registerSchedules } from "./jobs";
import { startLanes, type TaskHandler } from "./dispatcher";
import { pipelineHandlers, productionDeps } from "./pipeline";
import { outboxHandlers, productionChannels } from "./messaging";
import { aftercareHandlers, productionAftercare, runAftercareSweep } from "./aftercare";
import { outreachHandlers, productionOutreach, runDiscovery, runInboxPoll, runOutreachPlan, runOutreachWindow, runReplyWindow } from "./outreach";
import { productionReports, runDailyReport, runStripeReconciliation, runWeeklyInsights } from "./reports";

const env = loadEnv(
  baseEnvSchema.extend({
    HEARTBEAT_URL_WORKER: z.string().url().optional().or(z.literal("").transform(() => undefined)),
    /** The api service's public address: quote emails link to the portal there. */
    PUBLIC_PORTAL_URL: z.string().url().optional(),
    PUBLIC_CONTACT_EMAIL: z.string().email().default("livearte.net@gmail.com"),
    /** The dashboard's address, linked from the morning report. */
    PUBLIC_DASHBOARD_URL: z.string().url().optional(),
  }),
);
const version = process.env.RAILWAY_GIT_COMMIT_SHA?.slice(0, 7) ?? "dev";
const workerId = `${hostname()}:${process.pid}`;
const log = createLogger("worker", env.LOG_LEVEL);
initSentry({ dsn: env.SENTRY_DSN, service: "worker", environment: env.NODE_ENV });

const { db, close } = createDb(env.DATABASE_URL);
const startedAt = new Date();

/**
 * Outbox delivery per kind (M4): customer email through Gmail, owner alerts through Telegram.
 * A channel without credentials has no handler: its items wait as "pending", visible, never faked.
 */
const channels = productionChannels(env.PUBLIC_PORTAL_URL);
const OUTBOX_HANDLERS: Record<string, OutboxHandler> = outboxHandlers(db, {
  ...channels,
  ctx: { portalUrl: env.PUBLIC_PORTAL_URL ?? "", businessName: process.env.EMAIL_FROM_NAME ?? "Livearte", businessEmail: env.PUBLIC_CONTACT_EMAIL },
});
for (const m of channels.missing) {
  log.warn({ variable: m.variable }, m.message);
  await raiseEscalation(db, { kind: "missing_credential", summary: m.message, dedupeKey: `credential:${m.variable}` });
}

/**
 * Agent task handlers by task type. M3: Strategist, Builder (with Cloudflare preview) and QA.
 * They need ANTHROPIC_API_KEY, BUILDER_AGENT_ID/BUILDER_ENVIRONMENT_ID and the Cloudflare
 * variables; until those are set, tasks escalate once and retry rather than faking a result.
 */
const aftercare = productionAftercare(db);
const outreach = productionOutreach(db, env.PUBLIC_PORTAL_URL);
const TASK_HANDLERS: Record<string, TaskHandler> = {
  ...pipelineHandlers(productionDeps(db)),
  ...aftercareHandlers(aftercare),
  ...outreachHandlers(outreach),
};

await seedAgentConfig(db);

// pg-boss keeps its queue tables in their own schema inside the same Postgres.
const boss = new PgBoss({ connectionString: env.DATABASE_URL, schema: "pgboss" });
boss.on("error", (err) => {
  captureError(err);
  log.error({ err }, "queue error");
});

await boss.start();
await registerSchedules(boss);

await boss.work("system.heartbeat", async () => {
  await recordHeartbeat(db, "worker", version, startedAt);
  const pinged = await pingHeartbeat(env.HEARTBEAT_URL_WORKER);
  log.debug({ pinged }, "heartbeat");
});

await boss.work("system.outbox", async () => {
  const r = await flushOutbox(db, OUTBOX_HANDLERS, async (dead) => {
    // An alert that can't be delivered mustn't raise another alert about itself.
    if (dead.kind === "notify.owner") return void log.error(dead, "owner alert undeliverable");
    await raiseEscalation(db, {
      kind: "delivery_failed",
      summary: `Couldn't deliver ${dead.kind} after several attempts: ${dead.error.slice(0, 200)}`,
      dedupeKey: `outbox:${dead.id}`,
    });
  });
  if (r.sent || r.retried || r.dead) log.info(r, "outbox flushed");
});

await boss.work("system.watchdog", async () => {
  const report = await runWatchdog(db);
  const acted = Object.values(report).some((n) => n > 0);
  log[acted ? "warn" : "debug"](report, "watchdog");
});

await boss.work("aftercare.sweep", async () => {
  try {
    const r = await runAftercareSweep(db, aftercare);
    log[r.down ? "warn" : "debug"](r, "aftercare sweep");
  } catch (err) {
    if (!(err instanceof MissingIntegrationError)) throw err;
    await raiseEscalation(db, { kind: "missing_credential", summary: `${err.message}. Domain checks are waiting for it.`, dedupeKey: `credential:${err.variable}` });
  }
});

// M6: prospecting and outreach. Each job escalates its own missing keys and never sends outside live mode.
await boss.work("prospecting.discover", async () => log.info(await runDiscovery(db, outreach), "discovery"));
await boss.work("outreach.plan", async () => log.info(await runOutreachPlan(db), "outreach plan"));
await boss.work("outreach.send", async () => log.info(await runOutreachWindow(db, outreach), "outreach window"));
await boss.work("outreach.inbox", async () => {
  const r = await runInboxPoll(db, outreach);
  if (r.read) log.info(r, "outreach inbox");
});
await boss.work("outreach.replies", async () => {
  const r = await runReplyWindow(db, outreach);
  if (r.sent || r.failed || r.stopped) log.info(r, "answers to prospects");
});

// M8: customers who've gone quiet on a quote, their details, a review or the balance.
await boss.work("customers.chase", async () => {
  const r = await runCustomerChasers(db);
  if (Object.values(r).some((n) => n > 0)) log.info(r, "customer chasers");
});

// Every Builder session counts against the budgets, even one whose own recording failed.
const chargeSessions = async () => {
  if (!process.env.ANTHROPIC_API_KEY) return;
  const r = await chargeUnrecordedBuildSessions(db);
  if (r.charged || r.waiting) log.info(r, "late-charged builder sessions");
};
await boss.work("agents.charge", chargeSessions);
await chargeSessions().catch((err) => {
  captureError(err);
  log.error({ err }, "charging builder sessions at start-up");
});

// M7: the morning report, weekly insights and the nightly Stripe comparison.
const reports = productionReports(env.PUBLIC_DASHBOARD_URL);
await boss.work("report.daily", async () => log.info(await runDailyReport(db, reports), "daily report"));
await boss.work("report.weekly", async () => log.info(await runWeeklyInsights(db, reports), "weekly insights"));
await boss.work("report.reconcile", async () => log.info(await runStripeReconciliation(db, reports), "stripe reconciliation"));

// Selling and delivery work in separate lanes, so a site build never pauses marketing.
const dispatcher = startLanes(db, workerId, TASK_HANDLERS, (err, lane) => {
  captureError(err);
  log.error({ err, lane }, "dispatcher error");
});

// Beat once immediately so a fresh deploy shows as alive straight away.
await recordHeartbeat(db, "worker", version, startedAt);
await pingHeartbeat(env.HEARTBEAT_URL_WORKER);
log.info({ version, workerId, lanes: dispatcher.lanes }, "worker started");

process.on("unhandledRejection", (err) => {
  captureError(err);
  log.error({ err }, "unhandled rejection");
});

async function shutdown(signal: string) {
  log.info({ signal }, "shutting down: finishing in-flight work");
  await dispatcher.stop();
  await boss.stop({ graceful: true, timeout: 30_000 });
  await close();
  process.exit(0);
}
process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
