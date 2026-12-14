import { and, eq, inArray, sql } from "drizzle-orm";
import { schema, type Db, type Executor } from "@livearte/db";
import { retryDelayMs } from "../backoff";
import { raiseEscalation } from "./escalations";

export type Task = typeof schema.tasks.$inferSelect;

export interface NewTask {
  type: string;
  agent?: string;
  entityType?: string;
  entityId?: string;
  payload?: Record<string, unknown>;
  runAt?: Date;
  maxAttempts?: number;
  /** Same key twice = one task. Use it for anything triggered by an event that may repeat. */
  idempotencyKey?: string;
}

/** Returns the task id (the existing one when the idempotency key was already used). */
export async function enqueueTask(db: Executor, t: NewTask): Promise<string> {
  const inserted = await db
    .insert(schema.tasks)
    .values({
      type: t.type,
      agent: t.agent ?? null,
      entityType: t.entityType ?? null,
      entityId: t.entityId ?? null,
      payload: t.payload ?? {},
      runAt: t.runAt ?? new Date(),
      maxAttempts: t.maxAttempts ?? 5,
      idempotencyKey: t.idempotencyKey ?? null,
    })
    .onConflictDoNothing({ target: schema.tasks.idempotencyKey })
    .returning({ id: schema.tasks.id });
  if (inserted[0]) {
    await logTaskEvent(db, inserted[0].id, "queued");
    return inserted[0].id;
  }
  const existing = await db
    .select({ id: schema.tasks.id })
    .from(schema.tasks)
    .where(eq(schema.tasks.idempotencyKey, t.idempotencyKey!));
  return existing[0]!.id;
}

/**
 * Owner only (checked by the caller): run a task that stopped after all its attempts again, for
 * example once Claude is back after an outage. It gets a fresh set of attempts.
 */
export async function retryStoppedTask(db: Executor, taskId: string): Promise<Task | null> {
  const [t] = await db
    .update(schema.tasks)
    .set({ status: "queued", attempts: 0, runAt: new Date(), leaseOwner: null, leaseExpiresAt: null, updatedAt: new Date() })
    .where(and(eq(schema.tasks.id, taskId), eq(schema.tasks.status, "dead_letter")))
    .returning();
  if (t) await logTaskEvent(db, t.id, "retried_by_owner");
  return t ?? null;
}

async function logTaskEvent(db: Executor, taskId: string, event: string, detail?: unknown) {
  await db.insert(schema.taskEvents).values({ taskId, event, detail: (detail ?? null) as never });
}

/**
 * Claim the next due task of the given types. The lease is the crash guard: if the
 * worker dies, the lease expires and the watchdog puts the task back in the queue.
 */
export async function claimTask(db: Db, workerId: string, types: string[], leaseMs: number): Promise<Task | null> {
  if (types.length === 0) return null;
  return db.transaction(async (tx) => {
    const due = await tx
      .select({ id: schema.tasks.id })
      .from(schema.tasks)
      .where(and(eq(schema.tasks.status, "queued"), inArray(schema.tasks.type, types), sql`${schema.tasks.runAt} <= now()`))
      .orderBy(schema.tasks.runAt)
      .limit(1)
      .for("update", { skipLocked: true });
    const id = due[0]?.id;
    if (!id) return null;
    const [task] = await tx
      .update(schema.tasks)
      .set({
        status: "running",
        attempts: sql`${schema.tasks.attempts} + 1`,
        leaseOwner: workerId,
        leaseExpiresAt: new Date(Date.now() + leaseMs),
        updatedAt: new Date(),
      })
      .where(eq(schema.tasks.id, id))
      .returning();
    await logTaskEvent(tx, id, "claimed", { workerId });
    return task!;
  });
}

/** Extend the lease of a long-running task. Returns false if this worker lost it. */
export async function renewLease(db: Executor, taskId: string, workerId: string, leaseMs: number): Promise<boolean> {
  const rows = await db
    .update(schema.tasks)
    .set({ leaseExpiresAt: new Date(Date.now() + leaseMs) })
    .where(and(eq(schema.tasks.id, taskId), eq(schema.tasks.leaseOwner, workerId), eq(schema.tasks.status, "running")))
    .returning({ id: schema.tasks.id });
  return rows.length > 0;
}

export async function completeTask(db: Executor, taskId: string, workerId: string, result?: unknown): Promise<boolean> {
  const rows = await db
    .update(schema.tasks)
    .set({
      status: "succeeded",
      result: (result ?? null) as never,
      leaseOwner: null,
      leaseExpiresAt: null,
      completedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(and(eq(schema.tasks.id, taskId), eq(schema.tasks.leaseOwner, workerId), eq(schema.tasks.status, "running")))
    .returning({ id: schema.tasks.id });
  if (rows.length) await logTaskEvent(db, taskId, "succeeded");
  return rows.length > 0;
}

/**
 * Record a failure. Retryable failures go back in the queue with backoff until
 * max attempts; then (or for permanent failures) the task is dead-lettered and
 * the owner is told.
 */
export async function failTask(
  db: Executor,
  taskId: string,
  workerId: string,
  error: string,
  opts: { retryable: boolean },
): Promise<"retry" | "dead_letter" | "lost_lease"> {
  const [task] = await db
    .select()
    .from(schema.tasks)
    .where(and(eq(schema.tasks.id, taskId), eq(schema.tasks.leaseOwner, workerId), eq(schema.tasks.status, "running")));
  if (!task) return "lost_lease";
  return settleFailure(db, task, error, opts.retryable);
}

async function settleFailure(db: Executor, task: Task, error: string, retryable: boolean): Promise<"retry" | "dead_letter"> {
  if (retryable && task.attempts < task.maxAttempts) {
    await db
      .update(schema.tasks)
      .set({
        status: "queued",
        lastError: error,
        leaseOwner: null,
        leaseExpiresAt: null,
        runAt: new Date(Date.now() + retryDelayMs(task.attempts)),
        updatedAt: new Date(),
      })
      .where(eq(schema.tasks.id, task.id));
    await logTaskEvent(db, task.id, "retry_scheduled", { attempt: task.attempts, error });
    return "retry";
  }
  await db
    .update(schema.tasks)
    .set({ status: "dead_letter", lastError: error, leaseOwner: null, leaseExpiresAt: null, updatedAt: new Date() })
    .where(eq(schema.tasks.id, task.id));
  await logTaskEvent(db, task.id, "dead_letter", { error });
  await raiseEscalation(db, {
    kind: "task_failed",
    summary: `Task ${task.type} failed ${task.attempts} time(s): ${error.slice(0, 300)}`,
    dedupeKey: `task:${task.id}`,
    entityType: task.entityType ?? undefined,
    entityId: task.entityId ?? undefined,
  });
  return "dead_letter";
}

/**
 * Watchdog: tasks whose worker vanished (lease expired) are treated as a failed
 * attempt and requeued, or dead-lettered once out of attempts.
 */
export async function reclaimExpiredLeases(db: Db): Promise<{ requeued: number; deadLettered: number }> {
  const expired = await db
    .select()
    .from(schema.tasks)
    .where(and(eq(schema.tasks.status, "running"), sql`${schema.tasks.leaseExpiresAt} < now()`));
  let requeued = 0;
  let deadLettered = 0;
  for (const task of expired) {
    await db.transaction(async (tx) => {
      // Re-check under lock: the worker may have finished in the meantime.
      const [locked] = await tx
        .select()
        .from(schema.tasks)
        .where(and(eq(schema.tasks.id, task.id), eq(schema.tasks.status, "running"), sql`${schema.tasks.leaseExpiresAt} < now()`))
        .for("update", { skipLocked: true });
      if (!locked) return;
      await logTaskEvent(tx, locked.id, "lease_expired", { leaseOwner: locked.leaseOwner });
      const outcome = await settleFailure(tx, locked, "Worker stopped responding (lease expired)", true);
      if (outcome === "retry") requeued++;
      else deadLettered++;
    });
  }
  return { requeued, deadLettered };
}
