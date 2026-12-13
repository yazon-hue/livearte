import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import EmbeddedPostgres from "embedded-postgres";
import type { TestProject } from "vitest/node";

/** One real Postgres server for the whole test run; each test file gets its own database. */
export default async function setup(project: TestProject) {
  const port = 55000 + Math.floor(Math.random() * 1000);
  const dir = mkdtempSync(join(tmpdir(), "livearte-pg-"));
  const pg = new EmbeddedPostgres({ databaseDir: dir, user: "t", password: "t", port, persistent: false });
  await pg.initialise();
  await pg.start();
  project.provide("pgPort", port);
  return async () => {
    await pg.stop();
    rmSync(dir, { recursive: true, force: true });
  };
}

declare module "vitest" {
  export interface ProvidedContext {
    pgPort: number;
  }
}
