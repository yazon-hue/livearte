import { hostname } from "node:os";
import { PgBoss } from "pg-boss";
import { z } from "zod";
import { baseEnvSchema, captureError, createLogger, initSentry, loadEnv, pingHeartbeat } from "@livearte/config";
import { createDb, recordHeartbeat } from "@livearte/db";
import { flushOutbox, raiseEscalation, runWatchdog, seedAgentConfig, type OutboxHandler } from "@livearte/core";
import { registerSchedules } from "./jobs";
import { startDispatcher, type TaskHandler } from "./dispatcher";
import { pipelineHandlers, productionDeps } from "./pipeline";

const env = loadEnv(
  baseEnvSchema.extend({
    HEARTBEAT_URL_WORKER: z.string().url().optional().or(z.literal("").transform(() => undefined)),
  }),
);
const version = process.env.RAILWAY_GIT_COMMIT_SHA?.slice(0, 7) ?? "dev";
const workerId = `${hostname()}:${process.pid}`;
const log = createLogger("worker", env.LOG_LEVEL);
initSentry({ dsn: env.SENTRY_DSN, service: "worker", environment: env.NODE_ENV });

const { db, close } = createDb(env.DATABASE_URL);
const startedAt = new Date();

/**
 * Outbox delivery per kind. Empty in M1: email (Postmark) and owner notifications
 * (Telegram) arrive in M4. Until then those items wait as "pending" — visible, never faked.
 */
const OUTBOX_HANDLERS: Record<string, OutboxHandler> = {};

/**
 * Agent task handlers by task type. M3: Strategist, Builder (with Cloudflare preview) and QA.
 * They need ANTHROPIC_API_KEY, BUILDER_AGENT_ID/BUILDER_ENVIRONMENT_ID and the Cloudflare
 * variables; until those are set, tasks escalate once and retry rather than faking a result.
 */
const TASK_HANDLERS: Record<string, TaskHandler> = { ...pipelineHandlers(productionDeps(db)) };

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

const dispatcher = startDispatcher(db, workerId, TASK_HANDLERS, (err) => {
  captureError(err);
  log.error({ err }, "dispatcher error");
});

// Beat once immediately so a fresh deploy shows as alive straight away.
await recordHeartbeat(db, "worker", version, startedAt);
await pingHeartbeat(env.HEARTBEAT_URL_WORKER);
log.info({ version, workerId, taskTypes: Object.keys(TASK_HANDLERS) }, "worker started");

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
