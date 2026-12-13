import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { createDb } from "./index";

/**
 * Apply pending migrations. Runs as Railway's pre-deploy command on the worker,
 * so a deploy with a failing migration never goes live.
 */
export async function runMigrations(url: string): Promise<void> {
  const { db, close } = createDb(url, { max: 1 });
  try {
    await migrate(db, { migrationsFolder: fileURLToPath(new URL(/*turbopackIgnore: true*/ "../migrations", import.meta.url)) });
  } finally {
    await close();
  }
}
