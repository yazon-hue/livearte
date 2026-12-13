import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { schema } from "@livearte/db";
import { enqueueTask, PolicyError } from "@livearte/core";
import { PermanentError, runOnce } from "../apps/worker/src/dispatcher";
import { freshDb } from "./helpers";

let h: Awaited<ReturnType<typeof freshDb>>;
beforeAll(async () => {
  h = await freshDb();
});
afterAll(async () => {
  await h?.close();
});

const status = async (id: string) => (await h.db.select().from(schema.tasks).where(eq(schema.tasks.id, id)))[0]!;

describe("worker dispatcher", () => {
  it("runs a handler and stores its result", async () => {
    const id = await enqueueTask(h.db, { type: "d.ok", payload: { x: 2 } });
    const ran = await runOnce(h.db, "w", { "d.ok": async (t) => ({ doubled: (t.payload as { x: number }).x * 2 }) });
    expect(ran).toBe(true);
    expect(await status(id)).toMatchObject({ status: "succeeded", result: { doubled: 4 } });
  });

  it("retries ordinary errors, dead-letters permanent and policy errors", async () => {
    const a = await enqueueTask(h.db, { type: "d.flaky" });
    await runOnce(h.db, "w", { "d.flaky": async () => { throw new Error("timeout"); } });
    expect((await status(a)).status).toBe("queued");

    const b = await enqueueTask(h.db, { type: "d.perm" });
    await runOnce(h.db, "w", { "d.perm": async () => { throw new PermanentError("bad brief"); } });
    expect((await status(b)).status).toBe("dead_letter");

    const c = await enqueueTask(h.db, { type: "d.policy" });
    await runOnce(h.db, "w", { "d.policy": async () => { throw new PolicyError("APPROVAL_REQUIRED", "over £1,000"); } });
    expect((await status(c)).status).toBe("dead_letter");
  });

  it("ignores task types it has no handler for", async () => {
    const id = await enqueueTask(h.db, { type: "d.unhandled" });
    expect(await runOnce(h.db, "w", {})).toBe(false);
    expect(await runOnce(h.db, "w", { "d.other": async () => null })).toBe(false);
    expect((await status(id)).status).toBe("queued");
  });
});
