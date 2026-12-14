import { describe, expect, it } from "vitest";
import { addUkDays, nextReplySlot, ukDayStart, ukMonthStart, ukParts, ukTime, ukWeekStart } from "./schedule";

describe("UK clock", () => {
  it("reads UK date and time in winter and summer", () => {
    expect(ukParts(new Date("2026-12-14T23:30:00Z"))).toEqual({ ymd: "2026-12-14", weekday: 1, hour: 23, minute: 30 });
    expect(ukParts(new Date("2027-07-04T23:30:00Z"))).toEqual({ ymd: "2027-07-05", weekday: 1, hour: 0, minute: 30 });
  });

  it("finds UK midnight, week start and month start across clock changes", () => {
    expect(ukTime("2026-12-14", 7, 30).toISOString()).toBe("2026-12-14T07:30:00.000Z");
    expect(ukTime("2027-07-05", 7).toISOString()).toBe("2027-07-05T06:00:00.000Z");
    expect(ukDayStart(new Date("2027-07-05T10:00:00Z")).toISOString()).toBe("2027-07-04T23:00:00.000Z");
    expect(ukWeekStart(new Date("2026-12-17T12:00:00Z")).toISOString()).toBe("2026-12-14T00:00:00.000Z");
    expect(ukWeekStart(new Date("2026-12-20T12:00:00Z")).toISOString()).toBe("2026-12-14T00:00:00.000Z");
    expect(ukMonthStart(new Date("2027-06-15T12:00:00Z")).toISOString()).toBe("2027-05-31T23:00:00.000Z");
    expect(addUkDays("2026-12-31", 1)).toBe("2027-01-01");
  });
});

describe("when an answer may go", () => {
  it("in office hours: 15 minutes after their message", () => {
    expect(nextReplySlot(new Date("2026-12-14T10:00:00Z")).toISOString()).toBe("2026-12-14T10:15:00.000Z");
    expect(nextReplySlot(new Date("2026-12-14T10:00:00Z"), 0).toISOString()).toBe("2026-12-14T10:00:00.000Z");
  });
  it("before 08:00 on a weekday: that morning at 08:00", () => {
    expect(nextReplySlot(new Date("2026-12-15T05:00:00Z")).toISOString()).toBe("2026-12-15T08:00:00.000Z");
  });
  it("after 18:00 or at the weekend: the next weekday at 08:00 (summer time included)", () => {
    expect(nextReplySlot(new Date("2026-12-14T17:50:00Z")).toISOString()).toBe("2026-12-15T08:00:00.000Z");
    expect(nextReplySlot(new Date("2026-12-18T19:00:00Z")).toISOString()).toBe("2026-12-21T08:00:00.000Z");
    expect(nextReplySlot(new Date("2026-12-19T11:00:00Z")).toISOString()).toBe("2026-12-21T08:00:00.000Z");
    expect(nextReplySlot(new Date("2027-07-03T11:00:00Z")).toISOString()).toBe("2027-07-05T07:00:00.000Z");
  });
});
