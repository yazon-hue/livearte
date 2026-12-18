import Stripe from "stripe";
import { MissingIntegrationError } from "./cloudflare";

/**
 * Stripe: hosted Checkout for deposits (no card data ever touches Livearte) and signed
 * webhooks as the only source of truth for money. Test-mode keys (sk_test_…) work end to end.
 */
let client: Stripe | undefined;
export function stripe(): Stripe {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new MissingIntegrationError("STRIPE_SECRET_KEY", "taking deposits with Stripe Checkout");
  client ??= new Stripe(key);
  return client;
}

export interface CheckoutRequest {
  kind: "deposit" | "final";
  quoteId: string;
  engagementId: string;
  amountPence: number;
  description: string;
  customerEmail?: string;
  successUrl: string;
  cancelUrl: string;
}

/** What the portal needs from a payment provider. Tests pass a stand-in; production uses Stripe. */
export interface PaymentGateway {
  createCheckout(req: CheckoutRequest): Promise<{ id: string; url: string }>;
}

export const stripeGateway: PaymentGateway = {
  async createCheckout(req) {
    if (!Number.isInteger(req.amountPence) || req.amountPence <= 0) throw new Error(`Invalid amount ${req.amountPence}`);
    const metadata = { kind: req.kind, quoteId: req.quoteId, engagementId: req.engagementId, expectedPence: String(req.amountPence) };
    const session = await stripe().checkout.sessions.create(
      {
        mode: "payment",
        currency: "gbp",
        line_items: [{ quantity: 1, price_data: { currency: "gbp", unit_amount: req.amountPence, product_data: { name: req.description } } }],
        customer_email: req.customerEmail,
        client_reference_id: req.quoteId,
        metadata,
        payment_intent_data: { metadata },
        success_url: req.successUrl,
        cancel_url: req.cancelUrl,
      },
      // The same quote and amount always reuse one session request, so a double click can't charge twice.
      { idempotencyKey: `${req.kind}:${req.quoteId}:${req.amountPence}` },
    );
    if (!session.url) throw new Error("Stripe returned a Checkout session without a URL");
    return { id: session.id, url: session.url };
  },
};

/** Verify a webhook's signature and parse it. Throws if it wasn't sent by Stripe. */
export function verifyStripeEvent(rawBody: Buffer | string, signature: string | undefined): Stripe.Event {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) throw new MissingIntegrationError("STRIPE_WEBHOOK_SECRET", "receiving Stripe payment events");
  if (!signature) throw new Error("Missing Stripe-Signature header");
  return Stripe.webhooks.constructEvent(rawBody, signature, secret);
}

export type PaymentEvent =
  | {
      /** From a Checkout session we created: carries what it was for and what we expected. */
      status: "succeeded" | "failed";
      kind: "deposit" | "final";
      engagementId: string;
      quoteId: string;
      amountPence: number;
      expectedPence: number;
      providerRef: string;
    }
  | {
      /** Later changes to a payment we already hold: found again by its PaymentIntent. */
      status: "refunded" | "disputed";
      amountPence: number;
      providerRef: string;
    };

/**
 * Turn the Stripe events we act on into one shape; everything else is ignored.
 * The provider reference is always the PaymentIntent, so later refunds and disputes
 * update the same payment record.
 */
export function paymentEventFrom(event: Stripe.Event): PaymentEvent | null {
  const ref = (pi: string | Stripe.PaymentIntent | null | undefined) => (typeof pi === "string" ? pi : pi?.id);
  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded":
    case "checkout.session.async_payment_failed": {
      const s = event.data.object;
      const m = s.metadata;
      const pi = ref(s.payment_intent);
      if (!pi || !m?.engagementId || !m.quoteId || (m.kind !== "deposit" && m.kind !== "final")) return null;
      // A completed session can still be unpaid (e.g. a bank payment that settles later).
      if (event.type === "checkout.session.completed" && s.payment_status !== "paid") return null;
      return {
        status: event.type === "checkout.session.async_payment_failed" ? "failed" : "succeeded",
        kind: m.kind,
        engagementId: m.engagementId,
        quoteId: m.quoteId,
        amountPence: s.amount_total ?? 0,
        expectedPence: Number(m.expectedPence ?? 0),
        providerRef: pi,
      };
    }
    case "charge.refunded": {
      const c = event.data.object;
      const pi = ref(c.payment_intent);
      // A partial refund still marks the payment refunded: it no longer funds the work in full.
      return pi ? { status: "refunded", amountPence: c.amount_refunded, providerRef: pi } : null;
    }
    case "charge.dispute.created": {
      const d = event.data.object;
      const pi = ref(d.payment_intent);
      return pi ? { status: "disputed", amountPence: d.amount, providerRef: pi } : null;
    }
    default:
      return null;
  }
}
/* ───────────────────────────── Care plan subscriptions (M5) ───────────────────────────── */

export interface SubscriptionCheckoutRequest {
  engagementId: string;
  projectId: string;
  planCode: string;
  pricePence: number;
  description: string;
  customerEmail?: string;
  successUrl: string;
  cancelUrl: string;
}

export interface SubscriptionGateway {
  createSubscriptionCheckout(req: SubscriptionCheckoutRequest): Promise<{ id: string; url: string }>;
  /** Stop at the end of the period already paid for: the customer keeps what they paid for. */
  cancelAtPeriodEnd(providerRef: string): Promise<void>;
}

export const stripeSubscriptions: SubscriptionGateway = {
  async createSubscriptionCheckout(req) {
    if (!Number.isInteger(req.pricePence) || req.pricePence <= 0) throw new Error(`Invalid price ${req.pricePence}`);
    const metadata = { kind: "care", engagementId: req.engagementId, projectId: req.projectId, planCode: req.planCode, pricePence: String(req.pricePence) };
    const session = await stripe().checkout.sessions.create(
      {
        mode: "subscription",
        currency: "gbp",
        line_items: [
          { quantity: 1, price_data: { currency: "gbp", unit_amount: req.pricePence, recurring: { interval: "month" }, product_data: { name: req.description } } },
        ],
        customer_email: req.customerEmail,
        client_reference_id: req.projectId,
        metadata,
        subscription_data: { metadata },
        success_url: req.successUrl,
        cancel_url: req.cancelUrl,
      },
      // One session per project per day: a double click can't start two plans.
      { idempotencyKey: `care:${req.projectId}:${req.pricePence}:${new Date().toISOString().slice(0, 10)}` },
    );
    if (!session.url) throw new Error("Stripe returned a Checkout session without a URL");
    return { id: session.id, url: session.url };
  },
  async cancelAtPeriodEnd(providerRef) {
    await stripe().subscriptions.update(providerRef, { cancel_at_period_end: true });
  },
};

export type SubscriptionEvent =
  | { type: "started"; providerRef: string; engagementId: string; projectId: string; planCode: string; pricePence: number }
  | { type: "updated"; providerRef: string; status: "active" | "past_due" | "cancelled"; currentPeriodEnd: Date | null; cancelAtPeriodEnd: boolean }
  | { type: "invoice_paid" | "invoice_failed"; providerRef: string; invoiceRef: string; amountPence: number };

const subStatus = (s: Stripe.Subscription.Status): "active" | "past_due" | "cancelled" =>
  s === "active" || s === "trialing" ? "active" : s === "past_due" || s === "unpaid" || s === "incomplete" || s === "paused" ? "past_due" : "cancelled";

/** The care plan events we act on, in one shape. Stripe's own retries (dunning) handle failed cards. */
export function subscriptionEventFrom(event: Stripe.Event): SubscriptionEvent | null {
  const id = (x: string | { id: string } | null | undefined) => (typeof x === "string" ? x : x?.id);
  switch (event.type) {
    case "checkout.session.completed": {
      const s = event.data.object;
      const m = s.metadata;
      const ref = id(s.subscription);
      if (s.mode !== "subscription" || m?.kind !== "care" || !ref || !m.engagementId || !m.projectId || !m.planCode) return null;
      return { type: "started", providerRef: ref, engagementId: m.engagementId, projectId: m.projectId, planCode: m.planCode, pricePence: Number(m.pricePence ?? 0) };
    }
    case "customer.subscription.updated":
    case "customer.subscription.deleted": {
      const s = event.data.object;
      if (s.metadata?.kind !== "care") return null;
      const end = s.items.data[0]?.current_period_end;
      return {
        type: "updated",
        providerRef: s.id,
        status: event.type === "customer.subscription.deleted" ? "cancelled" : subStatus(s.status),
        currentPeriodEnd: end ? new Date(end * 1000) : null,
        cancelAtPeriodEnd: s.cancel_at_period_end,
      };
    }
    case "invoice.paid":
    case "invoice.payment_failed": {
      const inv = event.data.object;
      const details = inv.parent?.subscription_details;
      const ref = id(details?.subscription);
      if (!ref || details?.metadata?.kind !== "care" || !inv.id) return null;
      return { type: event.type === "invoice.paid" ? "invoice_paid" : "invoice_failed", providerRef: ref, invoiceRef: inv.id, amountPence: event.type === "invoice.paid" ? inv.amount_paid : inv.amount_due };
    }
    default:
      return null;
  }
}

/** A payment as Stripe records it, for the nightly comparison with our records. */
export interface StripeLedgerItem {
  ref: string;
  amountPence: number;
  status: "succeeded" | "refunded" | "disputed";
  createdAt: Date;
}

/**
 * Read Stripe's side for a window: card payments from our Checkout (by PaymentIntent, as our
 * webhooks record them) and paid care-plan invoices. Read-only; needs only the secret key.
 */
export function stripeLedger(client: () => Stripe = stripe) {
  return {
    async list(window: { from: Date; to: Date }): Promise<StripeLedgerItem[]> {
      const created = { gte: Math.floor(window.from.getTime() / 1000), lt: Math.floor(window.to.getTime() / 1000) };
      const out: StripeLedgerItem[] = [];
      for await (const pi of client().paymentIntents.list({ created, limit: 100, expand: ["data.latest_charge"] })) {
        // Care-plan invoices are compared by invoice below; ours carry our metadata.
        if (pi.status !== "succeeded" || !pi.metadata?.kind) continue;
        const charge = typeof pi.latest_charge === "object" ? pi.latest_charge : null;
        const status = charge?.disputed ? "disputed" : charge?.refunded ? "refunded" : "succeeded";
        out.push({ ref: pi.id, amountPence: pi.amount_received, status, createdAt: new Date(pi.created * 1000) });
      }
      for await (const inv of client().invoices.list({ created, status: "paid", limit: 100 })) {
        // Only Livearte's care plans: the same test the webhook uses. Anything else in the account
        // (a Stripe CLI test fixture, an invoice made by hand) is never recorded here, so it isn't compared.
        if (!inv.id || inv.parent?.subscription_details?.metadata?.kind !== "care") continue;
        out.push({ ref: inv.id, amountPence: inv.amount_paid, status: "succeeded", createdAt: new Date(inv.created * 1000) });
      }
      return out;
    },
  };
}
