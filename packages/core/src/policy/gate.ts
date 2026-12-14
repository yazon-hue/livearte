import { committedValuePence, LIVE_QUOTE_STATUSES, type ValueQuote } from "./value";

export interface PolicySettings {
  approvalThresholdPence: number;
  discountFloorBp: number;
  approvalTtlHours: number;
  engagementWindowDays: number;
  monthlyAiCapPence: number;
  gbpPerUsd: number;
  /** Share of cleared customer money (basis points) that AI may ever spend. */
  aiRevenueShareBp: number;
  /** Owner money put in up front for AI. Default 0: agents must sell first. */
  aiSeedPence: number;
  /** Share of a project's own cleared payments its delivery agents may spend. */
  projectAiShareBp: number;
  /** Hard ceiling on AI spend for one project, whatever it paid. */
  projectAiCeilingPence: number;
  /** Share of cleared customer money for selling: prospecting and outreach AI, and letters. */
  salesPotShareBp: number;
  /**
   * AI the owner allows for the test run before going live (owner decision, 14 Dec 2026: up to
   * £15). It counts only until the first live Stripe payment, then never again.
   */
  testAllowancePence: number;
}

export const DEFAULT_SETTINGS: PolicySettings = {
  approvalThresholdPence: 100_000,
  discountFloorBp: 1_000,
  approvalTtlHours: 72,
  engagementWindowDays: 365,
  monthlyAiCapPence: 30_000,
  gbpPerUsd: 0.77,
  aiRevenueShareBp: 1_500,
  aiSeedPence: 0,
  projectAiShareBp: 1_000,
  projectAiCeilingPence: 5_000,
  salesPotShareBp: 500,
  testAllowancePence: 0,
};

/** The most the owner may allow for the test run. */
export const MAX_TEST_ALLOWANCE_PENCE = 1_500;

export interface ApprovalRecord {
  status: "pending" | "approved" | "rejected" | "expired";
  approvedValuePence: number | null;
}

export type CommitDecision =
  | { allowed: true; valuePence: number; coveredBy: "threshold" | "approval" }
  | { allowed: false; valuePence: number; reasons: string[] };

/**
 * Can the engagement make a binding commitment (send/accept a quote, start building)?
 * Runs inside every binding command. The DB trigger enforces the same value rule.
 */
export function evaluateCommit(
  engagementQuotes: ValueQuote[],
  approvals: ApprovalRecord[],
  settings: PolicySettings,
): CommitDecision {
  const valuePence = committedValuePence(engagementQuotes);
  const reasons: string[] = [];

  const approvedCover = approvals.some(
    (a) => a.status === "approved" && a.approvedValuePence !== null && a.approvedValuePence >= valuePence,
  );

  if (valuePence > settings.approvalThresholdPence && !approvedCover) {
    reasons.push(
      `Engagement value £${(valuePence / 100).toFixed(2)} is over the £${(settings.approvalThresholdPence / 100).toFixed(2)} threshold`,
    );
  }

  const deepDiscount = engagementQuotes.some(
    (q) => LIVE_QUOTE_STATUSES.includes(q.status) && q.lines.some((l) => l.discountBp > settings.discountFloorBp),
  );
  if (deepDiscount && !approvedCover) {
    reasons.push(`A discount is deeper than the ${settings.discountFloorBp / 100}% floor`);
  }

  if (reasons.length > 0) return { allowed: false, valuePence, reasons };
  return { allowed: true, valuePence, coveredBy: approvedCover && valuePence > settings.approvalThresholdPence ? "approval" : "threshold" };
}
