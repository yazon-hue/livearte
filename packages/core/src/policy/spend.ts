/**
 * The one kind of spending agents may do on their own (ARCHITECTURE §6): a customer's domain,
 * bought only after they have paid for it, only once, and only if it costs no more than they paid.
 * Everything else that costs money stays owner-only.
 */
export interface DomainPurchaseInput {
  /** What the customer paid for the domain add-on on their accepted quote, in pence; 0 if not on it. */
  paidPence: number;
  /** Has the customer's money for the add-on actually cleared? */
  paymentCleared: boolean;
  /** Porkbun's first-year price in US cents. */
  costUsdCents: number | null;
  gbpPerUsd: number;
  /** A domain already bought for this project. */
  alreadyBought: boolean;
}

export type DomainPurchaseDecision = { allowed: true; costPence: number } | { allowed: false; reason: string };

export function evaluateDomainPurchase(i: DomainPurchaseInput): DomainPurchaseDecision {
  if (i.alreadyBought) return { allowed: false, reason: "A domain has already been bought for this project" };
  if (i.paidPence <= 0) return { allowed: false, reason: "The customer's quote doesn't include a domain" };
  if (!i.paymentCleared) return { allowed: false, reason: "The customer's payment hasn't cleared yet" };
  if (i.costUsdCents === null || i.costUsdCents <= 0) return { allowed: false, reason: "The registrar didn't give a price" };
  const costPence = Math.ceil(i.costUsdCents * i.gbpPerUsd);
  if (costPence > i.paidPence)
    return { allowed: false, reason: `It costs about £${(costPence / 100).toFixed(2)}, more than the £${(i.paidPence / 100).toFixed(2)} the customer paid for it` };
  return { allowed: true, costPence };
}
