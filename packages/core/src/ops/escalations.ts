import { and, eq, sql } from "drizzle-orm";
import { schema, type Executor } from "@livearte/db";
import { enqueueOutbox } from "./outbox";

/**
 * Raise something for the owner. Idempotent: while an escalation with the same
 * dedupe key is open, raising it again does nothing (no alert storms).
 * Returns true when a new escalation was created.
 */
export async function raiseEscalation(
  db: Executor,
  e: { kind: string; summary: string; dedupeKey: string; entityType?: string; entityId?: string },
): Promise<boolean> {
  const inserted = await db
    .insert(schema.escalations)
    .values({
      kind: e.kind,
      summary: e.summary,
      dedupeKey: e.dedupeKey,
      entityType: e.entityType ?? null,
      entityId: e.entityId ?? null,
    })
    .onConflictDoNothing({ target: schema.escalations.dedupeKey, where: sql`status = 'open'` })
    .returning({ id: schema.escalations.id });
  const row = inserted[0];
  if (!row) return false;
  await enqueueOutbox(db, {
    kind: "notify.owner",
    idempotencyKey: `escalation:${row.id}`,
    payload: { escalationId: row.id, kind: e.kind, summary: e.summary },
  });
  return true;
}

export async function resolveEscalation(db: Executor, dedupeKey: string): Promise<void> {
  await db
    .update(schema.escalations)
    .set({ status: "resolved", resolvedAt: new Date() })
    .where(and(eq(schema.escalations.dedupeKey, dedupeKey), eq(schema.escalations.status, "open")));
}
