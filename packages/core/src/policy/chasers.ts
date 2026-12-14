/**
 * What happens when a customer goes quiet (Phase 9: "a customer does not reply"). Polite
 * reminders first, then the owner is told; the terms of business decide the rest:
 * - a quote is valid for 30 days (terms 3.1), so it closes then;
 * - 14 days after the final revision round with no further changes, the work is complete
 *   and the balance is due (terms 5.5).
 * Days count from when the customer was last asked for something.
 */
export type ChaseStage = "quote" | "details" | "review" | "balance";

export const CHASE_RULES: Record<ChaseStage, { remindDays: number[]; ownerDays: number | null; closeDays: number | null }> = {
  quote: { remindDays: [7], ownerDays: null, closeDays: 30 },
  details: { remindDays: [3, 10], ownerDays: 21, closeDays: null },
  review: { remindDays: [5, 12], ownerDays: 30, closeDays: null },
  // The watchdog already tells the owner after 14 days on the balance.
  balance: { remindDays: [3, 10], ownerDays: null, closeDays: null },
};

/** Days after the final round before a quiet review counts as approval (terms 5.5). */
export const REVIEW_COMPLETE_DAYS = 14;

export type ChaseAction = { kind: "remind"; day: number } | { kind: "owner"; day: number } | { kind: "close"; day: number } | { kind: "complete"; day: number };

/**
 * What's due after `daysQuiet` days. At most one reminder (the latest due), so a worker that was
 * down for a week sends one email, not a pile. Each action carries its day, for idempotency.
 */
export function dueChases(stage: ChaseStage, daysQuiet: number, opts: { roundsLeft?: number | null } = {}): ChaseAction[] {
  const rule = CHASE_RULES[stage];
  if (rule.closeDays !== null && daysQuiet >= rule.closeDays) return [{ kind: "close", day: rule.closeDays }];
  if (stage === "review" && opts.roundsLeft === 0 && daysQuiet >= REVIEW_COMPLETE_DAYS) return [{ kind: "complete", day: REVIEW_COMPLETE_DAYS }];
  const out: ChaseAction[] = [];
  const reminder = rule.remindDays.filter((d) => daysQuiet >= d).at(-1);
  if (reminder !== undefined) out.push({ kind: "remind", day: reminder });
  if (rule.ownerDays !== null && daysQuiet >= rule.ownerDays) out.push({ kind: "owner", day: rule.ownerDays });
  return out;
}
