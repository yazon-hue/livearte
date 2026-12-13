/**
 * Which actions agents may take on their own. Anything not listed "auto" needs the
 * owner. This is the table from docs/ARCHITECTURE.md §6.
 */
export type ActionKind =
  | "send_quote"
  | "start_build"
  | "send_outreach"
  | "send_customer_message"
  | "issue_refund"
  | "issue_credit_note"
  | "cancel_paid_invoice"
  | "spend_money"
  | "non_standard_terms"
  | "promise_deadline_under_7_days"
  | "sign_contract";

export type Autonomy = "auto" | "gated" | "owner_only";

export const AUTONOMY: Record<ActionKind, Autonomy> = {
  send_quote: "gated", // allowed when evaluateCommit() passes
  start_build: "gated", // evaluateCommit() + cleared deposit
  send_outreach: "gated", // suppression + PECR eligibility + send caps (M6)
  send_customer_message: "auto",
  issue_refund: "owner_only",
  issue_credit_note: "owner_only",
  cancel_paid_invoice: "owner_only",
  spend_money: "owner_only",
  non_standard_terms: "owner_only",
  promise_deadline_under_7_days: "owner_only",
  sign_contract: "owner_only",
};

export function autonomyOf(action: ActionKind): Autonomy {
  return AUTONOMY[action];
}
