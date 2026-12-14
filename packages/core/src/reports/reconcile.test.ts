import { describe, expect, it } from "vitest";
import { comparePayments } from "./reconcile";

const window = { from: new Date("2026-12-07T02:00:00Z"), to: new Date("2026-12-14T02:00:00Z") };
const at = (iso: string) => new Date(iso);

describe("comparing our payments with Stripe's", () => {
  it("finds nothing wrong when every payment matches", () => {
    const stripe = [{ ref: "pi_1", amountPence: 47_500, status: "succeeded" as const, createdAt: at("2026-12-10T10:00:00Z") }];
    expect(comparePayments(stripe, [{ providerRef: "pi_1", amountPence: 47_500, status: "succeeded", createdAt: at("2026-12-10T10:00:05Z") }], window)).toEqual([]);
  });

  it("spots a missed webhook, a wrong amount, a refund we didn't record, and a payment Stripe doesn't have", () => {
    const stripe = [
      { ref: "pi_missed", amountPence: 19_750, status: "succeeded" as const, createdAt: at("2026-12-09T10:00:00Z") },
      { ref: "pi_amount", amountPence: 47_500, status: "succeeded" as const, createdAt: at("2026-12-09T10:00:00Z") },
      { ref: "pi_refund", amountPence: 47_500, status: "refunded" as const, createdAt: at("2026-12-09T10:00:00Z") },
    ];
    const ours = [
      { providerRef: "pi_amount", amountPence: 45_000, status: "succeeded", createdAt: at("2026-12-09T10:00:01Z") },
      { providerRef: "pi_refund", amountPence: 47_500, status: "succeeded", createdAt: at("2026-12-09T10:00:01Z") },
      { providerRef: "pi_ghost", amountPence: 10_000, status: "succeeded", createdAt: at("2026-12-11T10:00:00Z") },
      // Not money that arrived, and outside or at the edge of the window: not reported.
      { providerRef: "pi_failed", amountPence: 10_000, status: "failed", createdAt: at("2026-12-11T10:00:00Z") },
      { providerRef: "pi_edge", amountPence: 10_000, status: "succeeded", createdAt: at("2026-12-07T02:30:00Z") },
      { providerRef: "pi_after", amountPence: 10_000, status: "succeeded", createdAt: at("2026-12-14T02:30:00Z") },
    ];
    expect(comparePayments(stripe, ours, window).map((m) => [m.ref, m.problem])).toEqual([
      ["pi_missed", "missing_here"],
      ["pi_amount", "amount_differs"],
      ["pi_refund", "status_differs"],
      ["pi_ghost", "missing_at_stripe"],
    ]);
  });
});
