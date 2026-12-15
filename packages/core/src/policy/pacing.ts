import { addUkDays, ukParts, ukTime } from "./schedule";

/**
 * Paced delivery. A finished draft is held so it arrives like considered work, not an instant
 * template: the first draft no sooner than 4 hours after the details are complete, a round of
 * changes no sooner than 2 hours after it was asked for. Nothing arrives overnight, and nothing
 * on a round minute. This only delays sending; we never claim effort that didn't happen.
 */
export const FIRST_DRAFT_HOLD_MS = 4 * 3_600_000;
export const CHANGES_HOLD_MS = 2 * 3_600_000;
/** UK hours customer drafts may arrive in: from 08:00 until 20:00. */
export const DRAFT_SEND_WINDOW = { from: 8, until: 20 } as const;

/** A quick acknowledgement: 2 to 9 minutes and some seconds later, never on the minute. */
export function ackSendTime(now: Date, rand: () => number = Math.random): Date {
  return new Date(now.getTime() + (2 + Math.floor(rand() * 8)) * 60_000 + (1 + Math.floor(rand() * 58)) * 1000);
}

/** Whether a first draft started now lands later today or on a later UK day (e.g. tomorrow morning). */
export function firstDraftDay(now: Date): "today" | "tomorrow" {
  return ukParts(pacedSendTime(new Date(now.getTime() + FIRST_DRAFT_HOLD_MS), () => 0.99)).ymd === ukParts(now).ymd ? "today" : "tomorrow";
}

/** A few minutes past, but never :00, :15, :30 or :45. Mostly 3 to 52 minutes. */
function oddMinutes(rand: () => number): number {
  let m = 3 + Math.floor(rand() * 50);
  if (m % 15 === 0) m += 1;
  return m;
}

/**
 * When to send a draft that may go out from `earliest` on. Adds an odd number of minutes and
 * seconds, and moves anything that would land overnight to just after 08:00 UK the next morning.
 */
export function pacedSendTime(earliest: Date, rand: () => number = Math.random): Date {
  const jitter = (base: Date) => new Date(base.getTime() + oddMinutes(rand) * 60_000 + Math.floor(rand() * 60) * 1000);
  const morning = (ymd: string) => jitter(ukTime(ymd, DRAFT_SEND_WINDOW.from));

  const start = ukParts(earliest);
  if (start.hour < DRAFT_SEND_WINDOW.from) return morning(start.ymd);
  if (start.hour >= DRAFT_SEND_WINDOW.until) return morning(addUkDays(start.ymd, 1));

  const at = jitter(earliest);
  const p = ukParts(at);
  if (p.hour >= DRAFT_SEND_WINDOW.until || p.ymd !== start.ymd) return morning(addUkDays(start.ymd, 1));
  // A round minute can still come from the starting time itself (e.g. 14:13 + 17 = 14:30).
  return p.minute % 15 === 0 ? new Date(at.getTime() + 60_000) : at;
}
