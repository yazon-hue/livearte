import type { Db } from "@livearte/db";
import { claimTask, completeTask, failTask, PolicyError, renewLease, type Task } from "@livearte/core";

export type TaskHandler = (task: Task, ctx: { db: Db; signal: AbortSignal }) => Promise<unknown>;

/** Thrown by a handler for failures that retrying won't fix (bad input, policy refusal). */
export class PermanentError extends Error {}

const LEASE_MS = 5 * 60_000;
const RENEW_EVERY_MS = 60_000;

/**
 * Claim and run one task. Agents (M3+) register handlers by task type; types with
 * no handler are never claimed, so they wait visibly instead of failing.
 * Returns false when there was nothing to do.
 */
export async function runOnce(db: Db, workerId: string, handlers: Record<string, TaskHandler>): Promise<boolean> {
  const task = await claimTask(db, workerId, Object.keys(handlers), LEASE_MS);
  if (!task) return false;

  const controller = new AbortController();
  // Keep the lease alive while a long job (e.g. a site build) runs.
  const renew = setInterval(() => {
    void renewLease(db, task.id, workerId, LEASE_MS).then((ok) => {
      if (!ok) controller.abort(new Error("lease lost"));
    });
  }, RENEW_EVERY_MS);

  try {
    const result = await handlers[task.type]!(task, { db, signal: controller.signal });
    await completeTask(db, task.id, workerId, result);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const retryable = !(err instanceof PermanentError || err instanceof PolicyError);
    await failTask(db, task.id, workerId, message, { retryable });
  } finally {
    clearInterval(renew);
  }
  return true;
}

/** Poll for work until stopped. Drains the queue quickly, then idles cheaply. */
export function startDispatcher(
  db: Db,
  workerId: string,
  handlers: Record<string, TaskHandler>,
  onError: (err: unknown) => void,
): { stop: () => Promise<void> } {
  let stopping = false;
  let current: Promise<void> = Promise.resolve();
  const loop = async () => {
    while (!stopping) {
      try {
        const didWork = await runOnce(db, workerId, handlers);
        if (!didWork) await new Promise((r) => setTimeout(r, 2_000));
      } catch (err) {
        onError(err);
        await new Promise((r) => setTimeout(r, 5_000));
      }
    }
  };
  if (Object.keys(handlers).length > 0) current = loop();
  return {
    stop: async () => {
      stopping = true;
      await current;
    },
  };
}
