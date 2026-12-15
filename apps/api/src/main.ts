import { z } from "zod";
import { baseEnvSchema, captureError, createLogger, initSentry, loadEnv } from "@livearte/config";
import { createDb, pingDb, recordHeartbeat } from "@livearte/db";
import { currentPrivacyNotice, currentTerms } from "@livearte/core";
import { MissingIntegrationError, r2Store, stripeGateway, verifyStripeEvent, porkbunRegistrar, stripeSubscriptions, turnstile, type HumanCheck } from "@livearte/integrations";
import { buildServer } from "./server";

const env = loadEnv(
  baseEnvSchema.extend({
    PORT: z.coerce.number().int().default(3000),
    /** Public address of this service; portal links in customer emails point here. */
    PUBLIC_URL: z.string().url().optional(),
    /** Shown to customers when the portal can't take something (not a secret). */
    PUBLIC_CONTACT_EMAIL: z.string().email().default("livearte.net@gmail.com"),
  }),
);
const version = process.env.RAILWAY_GIT_COMMIT_SHA?.slice(0, 7) ?? "dev";
const log = createLogger("api", env.LOG_LEVEL);
initSentry({ dsn: env.SENTRY_DSN, service: "api", environment: env.NODE_ENV });

const { db, close } = createDb(env.DATABASE_URL);

// The website's start form needs Cloudflare Turnstile. Without its keys the form says sign-up
// is off and asks people to email; it never takes sign-ups unchecked.
let human: HumanCheck | undefined;
try {
  human = turnstile();
} catch (err) {
  if (!(err instanceof MissingIntegrationError)) throw err;
  log.warn({ variable: err.variable }, "website start form is off: Turnstile keys not set");
}
const startedAt = new Date();
const app = buildServer({
  version,
  checkDb: () => pingDb(db),
  logger: { level: env.LOG_LEVEL },
  portal: {
    db,
    payments: stripeGateway,
    publicUrl: env.PUBLIC_URL ?? `http://localhost:${env.PORT}`,
    terms: () => currentTerms(),
    privacy: () => currentPrivacyNotice(),
    verifyStripe: verifyStripeEvent,
    store: r2Store(),
    subscriptions: stripeSubscriptions,
    registrar: porkbunRegistrar(),
    contactEmail: env.PUBLIC_CONTACT_EMAIL,
  },
  site: { human },
});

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
