import { PgBoss } from "pg-boss";
import { z } from "zod";
import { baseEnvSchema, captureError, createLogger, initSentry, loadEnv, pingHeartbeat } from "@livearte/config";
import { createDb, recordHeartbeat } from "@livearte/db";
import { registerSchedules } from "./jobs";

const env = loadEnv(
  baseEnvSchema.extend({
    HEARTBEAT_URL_WORKER: z.string().url().optional().or(z.literal("").transform(() => undefined)),
  }),
);
const version = process.env.RAILWAY_GIT_COMMIT_SHA?.slice(0, 7) ?? "dev";
const log = createLogger("worker", env.LOG_LEVEL);
initSentry({ dsn: env.SENTRY_DSN, service: "worker", environment: env.NODE_ENV });

const { db, close } = createDb(env.DATABASE_URL);
const startedAt = new Date();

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

// Beat once immediately so a fresh deploy shows as alive straight away.
await recordHeartbeat(db, "worker", version, startedAt);
await pingHeartbeat(env.HEARTBEAT_URL_WORKER);
log.info({ version }, "worker started");

process.on("unhandledRejection", (err) => {
  captureError(err);
  log.error({ err }, "unhandled rejection");
});

async function shutdown(signal: string) {
  log.info({ signal }, "shutting down: finishing in-flight jobs");
  await boss.stop({ graceful: true, timeout: 30_000 });
  await close();
  process.exit(0);
}
process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
