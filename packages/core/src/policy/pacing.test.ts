import { describe, expect, it } from "vitest";
import { ackSendTime, firstDraftDay, pacedSendTime } from "./pacing";
import { ukParts } from "./schedule";

const seq = (...xs: number[]) => {
  let i = 0;
  return () => xs[i++ % xs.length]!;
};
const uk = (d: Date) => ukParts(d);

describe("paced delivery", () => {
  it("adds an odd number of minutes in the day, never a round one", () => {
    for (let r = 0; r < 1; r += 0.01) {
      const at = pacedSendTime(new Date("2026-12-16T14:00:00Z"), () => r);
      const p = uk(at);
      expect(p.minute % 15).not.toBe(0);
      expect(at.getTime() - Date.parse("2026-12-16T14:00:00Z")).toBeGreaterThanOrEqual(3 * 60_000);
      expect(at.getTime() - Date.parse("2026-12-16T14:00:00Z")).toBeLessThan(54 * 60_000);
    }
  });

  it("nudges off a round minute that comes from the start time", () => {
    const at = pacedSendTime(new Date("2026-12-16T14:13:00Z"), seq(14 / 50, 0)); // 14:13 + 17 = 14:30
    expect(uk(at)).toMatchObject({ hour: 14, minute: 31 });
  });

  it("holds anything overnight until just after 8am UK, in winter and summer", () => {
    const winter = pacedSendTime(new Date("2026-12-16T22:40:00Z"), seq(0.1, 0.5));
    expect(uk(winter)).toMatchObject({ ymd: "2026-12-17", hour: 8, minute: 8 });
    const summer = pacedSendTime(new Date("2026-07-01T02:00:00Z"), seq(0.6, 0)); // 03:00 BST
    expect(uk(summer)).toMatchObject({ ymd: "2026-07-01", hour: 8, minute: 33 });
  });

  it("moves a late-evening send that would run past 8pm to the next morning", () => {
    const at = pacedSendTime(new Date("2026-12-16T19:50:00Z"), seq(0.9, 0));
    expect(uk(at)).toMatchObject({ ymd: "2026-12-17", hour: 8 });
  });

  it("acknowledges within a few minutes, off the minute", () => {
    const now = new Date("2026-12-16T23:59:00Z");
    const at = ackSendTime(now, () => 0.5);
    expect(at.getTime() - now.getTime()).toBeGreaterThan(2 * 60_000);
    expect(at.getTime() - now.getTime()).toBeLessThan(11 * 60_000);
    expect(at.getUTCSeconds()).not.toBe(0);
  });

  it("says 'tomorrow' when the 4-hour hold runs into the evening", () => {
    expect(firstDraftDay(new Date("2026-12-16T09:00:00Z"))).toBe("today");
    expect(firstDraftDay(new Date("2026-12-16T17:30:00Z"))).toBe("tomorrow");
  });
});
