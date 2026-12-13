import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { inject } from "vitest";
import { createDb, runMigrations, type DbHandle } from "@livearte/db";

/** Assert a DB guard trigger refused the statement (Drizzle keeps the PG message in `cause`). */
export async function expectGuard(p: PromiseLike<unknown>, pattern: RegExp): Promise<void> {
  try {
    await p;
  } catch (err) {
    const e = err as Error & { cause?: Error };
    const text = `${e.message}\n${e.cause?.message ?? ""}`;
    if (!pattern.test(text)) throw new Error(`Expected guard ${pattern} but got: ${text}`, { cause: err });
    return;
  }
  throw new Error(`Expected guard ${pattern} but the statement succeeded`);
}

/** A fresh, fully migrated database for one test file. */
export async function freshDb(): Promise<DbHandle & { url: string }> {
  const port = inject("pgPort");
  const name = `t_${randomUUID().replace(/-/g, "").slice(0, 12)}`;
  const admin = postgres(`postgres://t:t@localhost:${port}/postgres`, { max: 1, onnotice: () => {} });
  await admin.unsafe(`create database ${name}`);
  await admin.end();
  const url = `postgres://t:t@localhost:${port}/${name}`;
  await runMigrations(url);
  return { ...createDb(url, { max: 4 }), url };
}
