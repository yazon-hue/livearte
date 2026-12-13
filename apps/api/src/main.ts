import { z } from "zod";
import { baseEnvSchema, captureError, createLogger, initSentry, loadEnv } from "@livearte/config";
import { createDb, pingDb, recordHeartbeat } from "@livearte/db";
import { buildServer } from "./server";

const env = loadEnv(baseEnvSchema.extend({ PORT: z.coerce.number().int().default(3000) }));
const version = process.env.RAILWAY_GIT_COMMIT_SHA?.slice(0, 7) ?? "dev";
const log = createLogger("api", env.LOG_LEVEL);
initSentry({ dsn: env.SENTRY_DSN, service: "api", environment: env.NODE_ENV });

const { db, close } = createDb(env.DATABASE_URL);
const startedAt = new Date();
const app = buildServer({ version, checkDb: () => pingDb(db), logger: { level: env.LOG_LEVEL } });

const beat = () => recordHeartbeat(db, "api", version, startedAt).catch((err) => log.warn({ err }, "heartbeat write failed"));
const timer = setInterval(beat, 60_000);

process.on("unhandledRejection", (err) => {
  captureError(err);
  log.error({ err }, "unhandled rejection");
});

async function shutdown(signal: string) {
  log.info({ signal }, "shutting down");
  clearInterval(timer);
  await app.close();
  await close();
  process.exit(0);
}
process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));

await app.listen({ port: env.PORT, host: "0.0.0.0" });
await beat();
log.info({ port: env.PORT, version }, "api listening");
