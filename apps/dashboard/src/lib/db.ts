import "server-only";
import { createDb, type DbHandle } from "@livearte/db";

// One pool per server process (survives hot reloads in dev).
const g = globalThis as unknown as { __livearteDb?: DbHandle };

export function getDb() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  g.__livearteDb ??= createDb(url, { max: 5 });
  return g.__livearteDb.db;
}
