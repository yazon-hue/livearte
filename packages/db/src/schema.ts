import { pgTable, text, timestamp } from "drizzle-orm/pg-core";

/**
 * M0: liveness of each long-running service, written by the service itself.
 * The dashboard shows it; the watchdog (M1) alerts when a row goes stale.
 * Business tables (accounts, engagements, projects, tasks…) arrive in M1.
 */
export const serviceHeartbeats = pgTable("service_heartbeats", {
  service: text("service").primaryKey(),
  version: text("version").notNull(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
});
