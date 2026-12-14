import { describe, expect, it } from "vitest";
import { dueChases } from "./chasers";

describe("chasing a quiet customer", () => {
  it("does nothing at first", () => {
    expect(dueChases("quote", 2)).toEqual([]);
    expect(dueChases("details", 0.5)).toEqual([]);
  });
  it("sends only the latest reminder that's due", () => {
    expect(dueChases("details", 4)).toEqual([{ kind: "remind", day: 3 }]);
    expect(dueChases("details", 15)).toEqual([{ kind: "remind", day: 10 }]);
    expect(dueChases("balance", 10)).toEqual([{ kind: "remind", day: 10 }]);
  });
  it("tells the owner when it's gone on too long", () => {
    expect(dueChases("details", 22)).toEqual([{ kind: "remind", day: 10 }, { kind: "owner", day: 21 }]);
    expect(dueChases("review", 31, { roundsLeft: 1 })).toEqual([{ kind: "remind", day: 12 }, { kind: "owner", day: 30 }]);
  });
  it("closes a quote after its 30 days (terms 3.1)", () => {
    expect(dueChases("quote", 8)).toEqual([{ kind: "remind", day: 7 }]);
    expect(dueChases("quote", 30)).toEqual([{ kind: "close", day: 30 }]);
  });
  it("completes a quiet review 14 days after the final round, never while rounds are left (terms 5.5)", () => {
    expect(dueChases("review", 14, { roundsLeft: 0 })).toEqual([{ kind: "complete", day: 14 }]);
    expect(dueChases("review", 14, { roundsLeft: 1 })).toEqual([{ kind: "remind", day: 12 }]);
    expect(dueChases("review", 40, { roundsLeft: null })).toEqual([{ kind: "remind", day: 12 }, { kind: "owner", day: 30 }]);
    expect(dueChases("review", 13, { roundsLeft: 0 })).toEqual([{ kind: "remind", day: 12 }]);
  });
});
