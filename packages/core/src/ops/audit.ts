import { schema, type Executor } from "@livearte/db";

/**
 * Actor naming: "owner", "agent:<name>", "system:<component>", "webhook:<provider>".
 * Always call inside the same transaction as the change being recorded.
 */
export async function audit(
  db: Executor,
  entry: { actor: string; action: string; entityType?: string; entityId?: string; data?: unknown },
): Promise<void> {
  await db.insert(schema.auditLog).values({
    actor: entry.actor,
    action: entry.action,
    entityType: entry.entityType ?? null,
    entityId: entry.entityId ?? null,
    data: (entry.data ?? null) as never,
  });
}
