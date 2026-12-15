import Fastify, { type FastifyInstance } from "fastify";
import { registerOptOut } from "./optout";
import { registerPortal, type PortalDeps } from "./portal";
import { registerSite, type SiteDeps } from "./site";

export interface ServerDeps {
  version: string;
  /** Returns true when the database answers. Injected so tests need no real DB. */
  checkDb: () => Promise<boolean>;
  logger?: boolean | object;
  /** Customer portal and payment webhooks (M4). Left out, only the health endpoints exist. */
  portal?: PortalDeps;
  /** The public landing page and start form (needs the portal for its database and terms). */
  site?: Pick<SiteDeps, "human" | "startsPerHourPerIp">;
}

/** Portal URLs carry a secret token; logs show only the start of it. */
const redactUrl = (url: string) => url.replace(/^(\/portal\/[A-Za-z0-9_-]{4})[A-Za-z0-9_-]+/, "$1…");

/** Public HTTP surface: health, the customer portal and signature-verified webhooks. */
export function buildServer(deps: ServerDeps): FastifyInstance {
  const logger =
    deps.logger && typeof deps.logger === "object"
      ? { ...deps.logger, serializers: { req: (req: { method: string; url: string }) => ({ method: req.method, url: redactUrl(req.url) }) } }
      : (deps.logger ?? false);
  const app = Fastify({ logger, trustProxy: true, bodyLimit: 1_048_576 });

  // Liveness: the process is up. Railway uses this to decide whether to restart.
  app.get("/health", async () => ({ status: "ok", version: deps.version }));

  // Readiness: dependencies answer. Returns 503 so monitors can alert.
  app.get("/ready", async (_req, reply) => {
    const db = await deps.checkDb();
    if (!db) return reply.code(503).send({ status: "degraded", db: false });
    return { status: "ok", db: true };
  });

  if (deps.portal) {
    registerPortal(app, deps.portal);
    registerOptOut(app, deps.portal.db);
    if (deps.site) {
      const { db, publicUrl, contactEmail, terms } = deps.portal;
      registerSite(app, { db, publicUrl, contactEmail, terms, ...deps.site });
    }
  }
  return app;
}
