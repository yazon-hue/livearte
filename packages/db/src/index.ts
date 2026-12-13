import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { sql } from "drizzle-orm";
import postgres from "postgres";
import * as schema from "./schema";

export { schema };
export { runMigrations } from "./migrate";
export type Db = PostgresJsDatabase<typeof schema>;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
/** Anything that can run queries: the pool or an open transaction. */
export type Executor = Db | Tx;

export interface DbHandle {
  db: Db;
  close: () => Promise<void>;
}

export function createDb(url: string, opts: { max?: number } = {}): DbHandle {
  const client = postgres(url, { max: opts.max ?? 10, onnotice: () => {} });
  return { db: drizzle(client, { schema }), close: () => client.end({ timeout: 5 }) };
}

/** Cheap connectivity check for /health endpoints. */
export async function pingDb(db: Db): Promise<boolean> {
  try {
    await db.execute(sql`select 1`);
    return true;
  } catch {
    return false;
  }
}

/** Upsert this service's heartbeat row. `startedAt` is set once per process start. */
export async function recordHeartbeat(db: Db, service: string, version: string, startedAt: Date): Promise<void> {
  await db
    .insert(schema.serviceHeartbeats)
    .values({ service, version, startedAt, lastSeenAt: new Date() })
    .onConflictDoUpdate({
      target: schema.serviceHeartbeats.service,
      set: { version, startedAt, lastSeenAt: new Date() },
    });
}

export async function listHeartbeats(db: Db) {
  return db.select().from(schema.serviceHeartbeats).orderBy(schema.serviceHeartbeats.service);
}
