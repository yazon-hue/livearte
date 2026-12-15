import { and, eq, inArray, lte, sql } from "drizzle-orm";
import { schema, type Db, type Executor } from "@livearte/db";
import { retryDelayMs } from "../backoff";

export const OUTBOX_MAX_ATTEMPTS = 6;
const LEASE_MS = 2 * 60_000;

/**
 * Record an external side effect (email, payment call, notification) in the same
 * transaction as the state change that causes it. Re-enqueueing the same key is a no-op.
 */
export async function enqueueOutbox(
  db: Executor,
  item: { kind: string; idempotencyKey: string; payload: Record<string, unknown>; sendAt?: Date },
): Promise<void> {
  await db
    .insert(schema.outbox)
    .values({ kind: item.kind, idempotencyKey: item.idempotencyKey, payload: item.payload, ...(item.sendAt ? { nextAttemptAt: item.sendAt } : {}) })
    .onConflictDoNothing({ target: schema.outbox.idempotencyKey });
}

export type OutboxHandler = (payload: Record<string, unknown>, ctx: { idempotencyKey: string }) => Promise<void>;

export interface FlushResult {
  sent: number;
  retried: number;
  dead: number;
}

/**
 * Deliver due items for kinds that have a handler. Kinds without a handler stay
 * pending and visible; they are never marked sent without being delivered.
 * Handlers receive the idempotency key to pass to the provider (Stripe, Postmark…).
 */
export async function flushOutbox(
  db: Db,
  handlers: Record<string, OutboxHandler>,
  onDead?: (item: { id: string; kind: string; error: string }) => Promise<void>,
): Promise<FlushResult> {
  const kinds = Object.keys(handlers);
  const result: FlushResult = { sent: 0, retried: 0, dead: 0 };
  if (kinds.length === 0) return result;

  // Claim: pending and due, or a "sending" item whose lease expired (sender crashed).
  const claimed = await db.transaction(async (tx) => {
    const due = await tx
      .select({ id: schema.outbox.id })
      .from(schema.outbox)
      .where(
        and(
          inArray(schema.outbox.kind, kinds),
          sql`((${schema.outbox.status} = 'pending' and ${schema.outbox.nextAttemptAt} <= now())
              or (${schema.outbox.status} = 'sending' and ${schema.outbox.leaseExpiresAt} < now()))`,
        ),
      )
      .orderBy(schema.outbox.createdAt)
      .limit(25)
      .for("update", { skipLocked: true });
    if (due.length === 0) return [];
    return tx
      .update(schema.outbox)
      .set({ status: "sending", attempts: sql`${schema.outbox.attempts} + 1`, leaseExpiresAt: new Date(Date.now() + LEASE_MS) })
      .where(inArray(schema.outbox.id, due.map((d) => d.id)))
      .returning();
  });

  for (const item of claimed) {
    const handler = handlers[item.kind]!;
    try {
      await handler(item.payload as Record<string, unknown>, { idempotencyKey: item.idempotencyKey });
      await db
        .update(schema.outbox)
        .set({ status: "sent", sentAt: new Date(), leaseExpiresAt: null, lastError: null })
        .where(eq(schema.outbox.id, item.id));
      result.sent++;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (item.attempts >= OUTBOX_MAX_ATTEMPTS) {
        await db
          .update(schema.outbox)
          .set({ status: "dead", lastError: message, leaseExpiresAt: null })
          .where(eq(schema.outbox.id, item.id));
        result.dead++;
        await onDead?.({ id: item.id, kind: item.kind, error: message });
      } else {
        await db
          .update(schema.outbox)
          .set({
            status: "pending",
            lastError: message,
            leaseExpiresAt: null,
            nextAttemptAt: new Date(Date.now() + retryDelayMs(item.attempts)),
          })
          .where(eq(schema.outbox.id, item.id));
        result.retried++;
      }
    }
  }
  return result;
}

/** Pending items for kinds nobody handles yet: surfaced on the dashboard, never silently dropped. */
export async function countUnhandled(db: Executor, handledKinds: string[]): Promise<number> {
  const rows = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.outbox)
    .where(
      and(
        eq(schema.outbox.status, "pending"),
        handledKinds.length ? sql`${schema.outbox.kind} <> all(${handledKinds})` : sql`true`,
        lte(schema.outbox.nextAttemptAt, new Date()),
      ),
    );
  return rows[0]?.n ?? 0;
}
