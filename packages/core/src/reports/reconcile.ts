import { and, gte, lt } from "drizzle-orm";
import { schema, type Executor } from "@livearte/db";
import { raiseEscalation } from "../ops/escalations";
import { enqueueOutbox } from "../ops/outbox";

/** One payment as Stripe records it. */
export interface LedgerItem {
  /** The same reference our payments table keeps: the PaymentIntent id, or the invoice id for care plans. */
  ref: string;
  amountPence: number;
  status: "succeeded" | "refunded" | "disputed";
  createdAt: Date;
}

export interface Mismatch {
  ref: string;
  problem: "missing_here" | "missing_at_stripe" | "amount_differs" | "status_differs";
  stripe: { amountPence: number; status: string } | null;
  recorded: { amountPence: number; status: string } | null;
}

/** Webhooks land a little after Stripe's own timestamp; rows this close to the window's start aren't called missing. */
const EDGE_MS = 2 * 3_600_000;

/**
 * Compare Stripe's payments with ours for a window. Our records are written only by signed
 * webhooks, so any difference means a missed or wrong event, and the owner is told.
 */
export function comparePayments(
  stripe: LedgerItem[],
  recorded: { providerRef: string; amountPence: number; status: string; createdAt: Date }[],
  window: { from: Date; to: Date },
): Mismatch[] {
  const ours = new Map(recorded.map((r) => [r.providerRef, r]));
  const theirs = new Map(stripe.map((s) => [s.ref, s]));
  const out: Mismatch[] = [];
  for (const s of stripe) {
    const r = ours.get(s.ref);
    const st = { amountPence: s.amountPence, status: s.status };
    if (!r) out.push({ ref: s.ref, problem: "missing_here", stripe: st, recorded: null });
    else if (r.amountPence !== s.amountPence) out.push({ ref: s.ref, problem: "amount_differs", stripe: st, recorded: { amountPence: r.amountPence, status: r.status } });
    else if (r.status !== s.status) out.push({ ref: s.ref, problem: "status_differs", stripe: st, recorded: { amountPence: r.amountPence, status: r.status } });
  }
  for (const r of recorded) {
    if (theirs.has(r.providerRef) || !["succeeded", "refunded", "disputed"].includes(r.status)) continue;
    if (r.createdAt.getTime() < window.from.getTime() + EDGE_MS || r.createdAt >= window.to) continue;
    out.push({ ref: r.providerRef, problem: "missing_at_stripe", stripe: null, recorded: { amountPence: r.amountPence, status: r.status } });
  }
  return out;
}

/** Run the comparison, keep the result, and alert the owner on any difference. */
export async function reconcileWithStripe(db: Executor, stripe: LedgerItem[], window: { from: Date; to: Date }) {
  const recorded = await db
    .select({ providerRef: schema.payments.providerRef, amountPence: schema.payments.amountPence, status: schema.payments.status, createdAt: schema.payments.createdAt })
    .from(schema.payments)
    .where(and(gte(schema.payments.createdAt, new Date(window.from.getTime() - EDGE_MS)), lt(schema.payments.createdAt, new Date(window.to.getTime() + EDGE_MS))));
  const mismatches = comparePayments(stripe, recorded, window);
  const stripeTotal = stripe.filter((s) => s.status === "succeeded").reduce((t, s) => t + s.amountPence, 0);
  const inWindow = recorded.filter((r) => r.createdAt >= window.from && r.createdAt < window.to && r.status === "succeeded");
  const recordedTotal = inWindow.reduce((t, r) => t + r.amountPence, 0);
  const status = mismatches.length ? "mismatch" : "ok";
  const [row] = await db
    .insert(schema.reconciliations)
    .values({ periodStart: window.from, periodEnd: window.to, status, stripeTotalPence: stripeTotal, recordedTotalPence: recordedTotal, mismatches })
    .returning();
  if (mismatches.length) {
    const text = `Stripe and our records disagree on ${mismatches.length} payment${mismatches.length === 1 ? "" : "s"} (${mismatches.map((m) => `${m.ref}: ${m.problem.replace(/_/g, " ")}`).join("; ")}). Check the Money page.`;
    await raiseEscalation(db, { kind: "stripe_mismatch", summary: text.slice(0, 900), dedupeKey: `stripe_mismatch:${window.to.toISOString().slice(0, 10)}` });
    await enqueueOutbox(db, { kind: "notify.owner", idempotencyKey: `stripe_mismatch:${row!.id}`, payload: { message: text.slice(0, 900) } });
  }
  return row!;
}
