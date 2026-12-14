import { describe, expect, it } from "vitest";
import { assertTransition, canTransition, MACHINES, PROJECT } from "./machines";
import { TransitionError } from "./errors";
import { retryDelayMs } from "./backoff";

describe("state machines", () => {
  it("every target state is itself a defined state", () => {
    for (const [name, table] of Object.entries(MACHINES)) {
      const states = new Set(Object.keys(table));
      for (const [from, tos] of Object.entries(table as Record<string, readonly string[]>)) {
        for (const to of tos) expect(states.has(to), `${name}: ${from} → ${to}`).toBe(true);
      }
    }
  });

  it("allows the happy path of a project", () => {
    const path = ["requirements", "brief", "building", "preview", "qa", "qa_passed", "client_review", "final_payment", "live", "aftercare"];
    for (let i = 0; i < path.length - 1; i++) expect(canTransition("project", path[i]!, path[i + 1]!)).toBe(true);
  });

  it("refuses skipping QA or reviving terminal states", () => {
    expect(canTransition("project", "building", "live")).toBe(false);
    expect(canTransition("quote", "rejected", "sent")).toBe(false);
    expect(canTransition("prospect", "opted_out", "contacted")).toBe(false);
    expect(canTransition("project", "nonexistent", "brief")).toBe(false);
    expect(() => assertTransition("quote", "draft", "accepted")).toThrow(TransitionError);
    expect(() => assertTransition("quote", "draft", "sent")).not.toThrow();
  });

  it("opted-out prospects can never be contacted again", () => {
    // A live site only leaves aftercare to build a care-plan change; it can't go back through payment.
    expect(PROJECT.aftercare).toEqual(["building"]);
    expect(MACHINES.prospect.opted_out).toEqual([]);
  });
});

describe("retry backoff", () => {
  it("steps 1m, 5m, 30m, 2h and stays at 2h", () => {
    expect([1, 2, 3, 4, 9].map(retryDelayMs)).toEqual([60_000, 300_000, 1_800_000, 7_200_000, 7_200_000]);
    expect(retryDelayMs(0)).toBe(60_000);
  });
});
