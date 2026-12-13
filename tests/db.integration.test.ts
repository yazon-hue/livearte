import { PgBoss } from "pg-boss";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { listHeartbeats, pingDb, recordHeartbeat, runMigrations } from "@livearte/db";
import { freshDb } from "./helpers";

// Real Postgres, real migrations, real queue: no mocks for the things M0 promises.
let h: Awaited<ReturnType<typeof freshDb>>;

beforeAll(async () => {
  h = await freshDb();
});
afterAll(async () => {
  await h?.close();
});

describe("database foundations", () => {
  it("applies migrations idempotently", async () => {
    await expect(runMigrations(h.url)).resolves.toBeUndefined();
    expect(await pingDb(h.db)).toBe(true);
  });

  it("upserts heartbeats per service", async () => {
    const started = new Date("2026-12-13T09:00:00Z");
    await recordHeartbeat(h.db, "worker", "v1", started);
    await recordHeartbeat(h.db, "worker", "v2", started);
    await recordHeartbeat(h.db, "api", "v1", started);
    const rows = await listHeartbeats(h.db);
    expect(rows.map((r) => [r.service, r.version])).toEqual([
      ["api", "v1"],
      ["worker", "v2"],
    ]);
  });

  it("runs pg-boss jobs against the same database", async () => {
    const boss = new PgBoss({ connectionString: h.url, schema: "pgboss" });
    await boss.start();
    await boss.createQueue("test.echo");
    const done = new Promise<unknown>((resolve) => {
      void boss.work("test.echo", async ([job]) => resolve(job?.data));
    });
    await boss.send("test.echo", { hello: "livearte" });
    await expect(done).resolves.toEqual({ hello: "livearte" });
    await boss.stop({ graceful: false });
  });
});
