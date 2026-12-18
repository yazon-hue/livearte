import type Stripe from "stripe";
import { describe, expect, it } from "vitest";
import { stripeLedger } from "./stripe";

const iter = <T>(items: T[]) => ({
  async *[Symbol.asyncIterator]() {
    yield* items;
  },
});

describe("Stripe ledger for the nightly check", () => {
  it("lists only Livearte's own payments: tagged PaymentIntents and care-plan invoices", async () => {
    const fake = {
      paymentIntents: {
        list: () =>
          iter([
            { id: "pi_deposit", status: "succeeded", metadata: { kind: "deposit" }, amount_received: 47_500, created: 1_797_000_000, latest_charge: { refunded: false, disputed: false } },
            { id: "pi_cli", status: "succeeded", metadata: {}, amount_received: 2_000, created: 1_797_000_000, latest_charge: null },
          ]),
      },
      invoices: {
        list: () =>
          iter([
            { id: "in_care", amount_paid: 2_900, created: 1_797_000_000, parent: { subscription_details: { subscription: "sub_1", metadata: { kind: "care" } } } },
            // A Stripe CLI fixture ("myproduct", created by `stripe trigger`): not ours, never recorded.
            { id: "in_cli", amount_paid: 1_500, created: 1_797_000_000, parent: { subscription_details: { subscription: "sub_cli", metadata: {} } } },
            { id: "in_manual", amount_paid: 9_900, created: 1_797_000_000, parent: null },
          ]),
      },
    } as unknown as Stripe;
    const items = await stripeLedger(() => fake).list({ from: new Date(0), to: new Date() });
    expect(items.map((i) => i.ref)).toEqual(["pi_deposit", "in_care"]);
  });
});
