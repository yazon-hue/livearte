import Fastify, { type FastifyInstance } from "fastify";

export interface ServerDeps {
  version: string;
  /** Returns true when the database answers. Injected so tests need no real DB. */
  checkDb: () => Promise<boolean>;
  logger?: boolean | object;
}

/**
 * Public HTTP surface. M0: health only. Webhooks (Postmark, Stripe) and the
 * customer portal are added in M4, each with signature verification.
 */
export function buildServer(deps: ServerDeps): FastifyInstance {
  const app = Fastify({ logger: deps.logger ?? false, trustProxy: true, bodyLimit: 1_048_576 });

  // Liveness: the process is up. Railway uses this to decide whether to restart.
  app.get("/health", async () => ({ status: "ok", version: deps.version }));

  // Readiness: dependencies answer. Returns 503 so monitors can alert.
  app.get("/ready", async (_req, reply) => {
    const db = await deps.checkDb();
    if (!db) return reply.code(503).send({ status: "degraded", db: false });
    return { status: "ok", db: true };
  });

  return app;
}
