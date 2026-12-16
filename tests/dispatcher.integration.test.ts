import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { schema } from "@livearte/db";
import { enqueueTask, PolicyError } from "@livearte/core";
import { laneOf, PermanentError, runOnce, startLanes } from "../apps/worker/src/dispatcher";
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

describe("worker lanes", () => {
  it("puts every real task type in the right lane", () => {
    for (const t of ["bd.research", "sales.draft", "sales.classify_reply", "sales.answer_reply"]) expect(laneOf(t)).toBe("selling");
    for (const t of ["strategist.write_brief", "builder.build", "qa.run", "delivery.publish", "delivery.connect_domain", "delivery.answer_ticket"]) expect(laneOf(t)).toBe("delivery");
    expect(laneOf("something.new")).toBe("delivery");
  });

  it("keeps selling while a long build is still running", async () => {
    let finishBuild!: () => void;
    const buildDone = new Promise<void>((r) => (finishBuild = r));
    const build = await enqueueTask(h.db, { type: "builder.lane_test" });
    const sale = await enqueueTask(h.db, { type: "sales.lane_test" });
    const lanes = startLanes(
      h.db,
      "w-lanes",
      {
        "builder.lane_test": async () => {
          await buildDone;
          return { built: true };
        },
        "sales.lane_test": async () => ({ drafted: true }),
      },
      () => {},
    );
    try {
      await expect.poll(async () => (await status(sale)).status, { timeout: 10_000 }).toBe("succeeded");
      expect(await status(build)).toMatchObject({ status: "running", leaseOwner: "w-lanes/delivery" });
    } finally {
      finishBuild();
      await lanes.stop();
    }
    expect((await status(build)).status).toBe("succeeded");
  });
});
