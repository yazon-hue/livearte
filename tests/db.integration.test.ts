import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import EmbeddedPostgres from "embedded-postgres";
import { PgBoss } from "pg-boss";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, listHeartbeats, pingDb, recordHeartbeat, runMigrations, type DbHandle } from "@livearte/db";

// Real Postgres, real migrations, real queue: no mocks for the things M0 promises.
const PORT = 55000 + Math.floor(Math.random() * 1000);
const dir = mkdtempSync(join(tmpdir(), "livearte-pg-"));
const pg = new EmbeddedPostgres({ databaseDir: dir, user: "t", password: "t", port: PORT, persistent: false });
const url = `postgres://t:t@localhost:${PORT}/livearte_test`;
let handle: DbHandle;

beforeAll(async () => {
  await pg.initialise();
  await pg.start();
  await pg.createDatabase("livearte_test");
  await runMigrations(url);
  handle = createDb(url, { max: 2 });
});

afterAll(async () => {
  await handle?.close();
  await pg.stop();
  rmSync(dir, { recursive: true, force: true });
});

describe("database foundations", () => {
  it("applies migrations idempotently", async () => {
    await expect(runMigrations(url)).resolves.toBeUndefined();
    expect(await pingDb(handle.db)).toBe(true);
  });

  it("upserts heartbeats per service", async () => {
    const started = new Date("2026-12-13T09:00:00Z");
    await recordHeartbeat(handle.db, "worker", "v1", started);
    await recordHeartbeat(handle.db, "worker", "v2", started);
    await recordHeartbeat(handle.db, "api", "v1", started);
    const rows = await listHeartbeats(handle.db);
    expect(rows.map((r) => [r.service, r.version])).toEqual([
      ["api", "v1"],
      ["worker", "v2"],
    ]);
  });

  it("runs pg-boss jobs against the same database", async () => {
    const boss = new PgBoss({ connectionString: url, schema: "pgboss" });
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
