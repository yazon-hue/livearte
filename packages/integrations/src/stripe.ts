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