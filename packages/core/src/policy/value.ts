/**
 * Engagement value: the single number the £1,000 rule is measured against.
 * Must stay identical to the SQL function engagement_committed_value()
 * (packages/db/migrations/0002_guards.sql); an integration test checks they agree.
 */

export type LineKind = "one_off" | "monthly";

export interface ValueLine {
  kind: LineKind;
  unitPricePence: number;
  quantity: number;
  discountBp: number;
}

export type QuoteStatus =
  | "draft"
  | "awaiting_approval"
  | "approved"
  | "sent"
  | "accepted"
  | "declined"
  | "rejected"
  | "expired"
  | "withdrawn"
  | "superseded";

/** Quotes that still represent a possible commitment. Drafts count, so splitting can't hide value. */
export const LIVE_QUOTE_STATUSES: readonly QuoteStatus[] = ["draft", "awaiting_approval", "approved", "sent", "accepted"];

/** Recurring fees count as one year of revenue. */
export const MONTHS_COUNTED_FOR_RECURRING = 12;

export function lineValuePence(line: ValueLine): number {
  const discounted = Math.round((line.unitPricePence * (10_000 - line.discountBp)) / 10_000);
  const multiplier = line.kind === "monthly" ? MONTHS_COUNTED_FOR_RECURRING : 1;
  return multiplier * line.quantity * discounted;
}

export interface ValueQuote {
  status: QuoteStatus;
  lines: ValueLine[];
}

export function committedValuePence(quotes: ValueQuote[]): number {
  let total = 0;
  for (const q of quotes) {
    if (!LIVE_QUOTE_STATUSES.includes(q.status)) continue;
    for (const l of q.lines) total += lineValuePence(l);
  }
  return total;
}
