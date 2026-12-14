import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { schema, type Db, type Executor } from "@livearte/db";
import { assertTransition, type EngagementStatus } from "../machines";
import { NotFoundError, PolicyError } from "../errors";
import { evaluateCommit, type CommitDecision } from "../policy/gate";
import type { LineKind, QuoteStatus, ValueQuote } from "../policy/value";
import { audit } from "../ops/audit";
import { enqueueOutbox } from "../ops/outbox";
import { loadSettings } from "../ops/settings";

/* ───────────────────────── Engagements ───────────────────────── */

/**
 * The anti-splitting rule: new work for a customer joins their existing engagement
 * if it is still open/won, or was active within the engagement window (12 months).
 * Only a genuinely new piece of work, long after the last, starts a new engagement.
 */
export async function getOrCreateEngagement(db: Executor, accountId: string, actor: string): Promise<string> {
  const settings = await loadSettings(db);
  const [recent] = await db
    .select()
    .from(schema.engagements)
    .where(
      and(
        eq(schema.engagements.accountId, accountId),
        sql`(${schema.engagements.status} in ('open','won')
             or ${schema.engagements.lastActivityAt} > now() - make_interval(days => ${settings.engagementWindowDays}))`,
        sql`${schema.engagements.status} <> 'cancelled'`,
      ),
    )
    .orderBy(desc(schema.engagements.lastActivityAt))
    .limit(1);

  if (recent) {
    if (recent.status === "lost" || recent.status === "complete") {
      // Coming back within the window re-opens the same engagement (value keeps counting).
      await db
        .update(schema.engagements)
        .set({ status: "open", lastActivityAt: new Date(), updatedAt: new Date() })
        .where(eq(schema.engagements.id, recent.id));
      await audit(db, { actor, action: "engagement.reopened", entityType: "engagement", entityId: recent.id });
    } else {
      await touchEngagement(db, recent.id);
    }
    return recent.id;
  }

  const [created] = await db.insert(schema.engagements).values({ accountId }).returning({ id: schema.engagements.id });
  await audit(db, { actor, action: "engagement.created", entityType: "engagement", entityId: created!.id, data: { accountId } });
  return created!.id;
}

async function touchEngagement(db: Executor, engagementId: string) {
  await db
    .update(schema.engagements)
    .set({ lastActivityAt: new Date(), updatedAt: new Date() })
    .where(eq(schema.engagements.id, engagementId));
}

export async function setEngagementStatus(db: Executor, engagementId: string, to: EngagementStatus, actor: string, reason?: string) {
  const [e] = await db.select().from(schema.engagements).where(eq(schema.engagements.id, engagementId)).for("update");
  if (!e) throw new NotFoundError("engagement", engagementId);
  if (e.status === to) return;
  // "complete → open" is allowed only via getOrCreateEngagement (re-engagement).
  if (!(e.status === "complete" && to === "open")) assertTransition("engagement", e.status, to);
  await db
    .update(schema.engagements)
    .set({ status: to, closedReason: reason ?? null, lastActivityAt: new Date(), updatedAt: new Date() })
    .where(eq(schema.engagements.id, engagementId));
  await audit(db, { actor, action: "engagement.status", entityType: "engagement", entityId: engagementId, data: { from: e.status, to, reason } });
}

/* ───────────────────────── Quotes ───────────────────────── */

export interface QuoteLineInput {
  description: string;
  kind?: LineKind;
  unitPricePence: number;
  quantity?: number;
  discountBp?: number;
}

export async function createQuote(
  db: Executor,
  input: { engagementId: string; lines: QuoteLineInput[]; supersedesId?: string; packageCode?: string; depositBp?: number },
  actor: string,
): Promise<string> {
  if (input.lines.length === 0) throw new Error("A quote needs at least one line");
  const [q] = await db
    .insert(schema.quotes)
    .values({ engagementId: input.engagementId, createdBy: actor, supersedesId: input.supersedesId ?? null, packageCode: input.packageCode ?? null, depositBp: input.depositBp ?? 5000 })
    .returning({ id: schema.quotes.id });
  await db.insert(schema.quoteLines).values(
    input.lines.map((l) => ({
      quoteId: q!.id,
      description: l.description,
      kind: l.kind ?? "one_off",
      unitPricePence: l.unitPricePence,
      quantity: l.quantity ?? 1,
      discountBp: l.discountBp ?? 0,
    })),
  );
  await touchEngagement(db, input.engagementId);
  await audit(db, { actor, action: "quote.created", entityType: "quote", entityId: q!.id, data: { engagementId: input.engagementId, lines: input.lines } });
  return q!.id;
}

async function setQuoteStatus(db: Executor, quoteId: string, from: string, to: QuoteStatus, actor: string, extra: Record<string, unknown> = {}) {
  assertTransition("quote", from, to);
  await db
    .update(schema.quotes)
    .set({ status: to, updatedAt: new Date(), ...extra })
    .where(eq(schema.quotes.id, quoteId));
  await audit(db, { actor, action: "quote.status", entityType: "quote", entityId: quoteId, data: { from, to } });
}

/** A sent quote that's past its 30 days (terms 3.1). False if it was already answered. */
export async function expireQuote(db: Db, quoteId: string, actor: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [q] = await tx.select().from(schema.quotes).where(eq(schema.quotes.id, quoteId)).for("update");
    if (q?.status !== "sent") return false;
    await setQuoteStatus(tx, quoteId, "sent", "expired", actor);
    return true;
  });
}

/** All quotes and lines of an engagement, in the shape the policy engine reads. */
export async function loadEngagementQuotes(db: Executor, engagementId: string): Promise<ValueQuote[]> {
  const qs = await db.select().from(schema.quotes).where(eq(schema.quotes.engagementId, engagementId));
  if (qs.length === 0) return [];
  const lines = await db
    .select()
    .from(schema.quoteLines)
    .where(inArray(schema.quoteLines.quoteId, qs.map((q) => q.id)));
  return qs.map((q) => ({
    status: q.status as QuoteStatus,
    lines: lines
      .filter((l) => l.quoteId === q.id)
      .map((l) => ({ kind: l.kind as LineKind, unitPricePence: l.unitPricePence, quantity: l.quantity, discountBp: l.discountBp })),
  }));
}

export async function evaluateEngagement(db: Executor, engagementId: string): Promise<CommitDecision> {
  const settings = await loadSettings(db);
  const quotes = await loadEngagementQuotes(db, engagementId);
  const approvals = await db
    .select({ status: schema.approvalRequests.status, approvedValuePence: schema.approvalRequests.approvedValuePence })
    .from(schema.approvalRequests)
    .where(eq(schema.approvalRequests.engagementId, engagementId));
  return evaluateCommit(quotes, approvals as never, settings);
}

export type SendQuoteResult = { outcome: "sent" } | { outcome: "awaiting_approval"; approvalId: string; reasons: string[] };

/**
 * The only way to send a quote. Runs the policy gate on the whole engagement:
 * within limits it is sent (via the outbox); otherwise it is held and an approval
 * request with the full proposal pack goes to the owner.
 */
export async function requestSendQuote(
  db: Db,
  quoteId: string,
  actor: string,
  pack: Record<string, unknown> = {},
): Promise<SendQuoteResult> {
  return db.transaction(async (tx) => {
    const [quote] = await tx.select().from(schema.quotes).where(eq(schema.quotes.id, quoteId)).for("update");
    if (!quote) throw new NotFoundError("quote", quoteId);
    // Serialise decisions per engagement so two quotes can't race past the gate together.
    await tx.select().from(schema.engagements).where(eq(schema.engagements.id, quote.engagementId)).for("update");

    const decision = await evaluateEngagement(tx, quote.engagementId);

    if (decision.allowed) {
      await setQuoteStatus(tx, quote.id, quote.status, "sent", actor, { sentAt: new Date() });
      await enqueueOutbox(tx, { kind: "email.quote", idempotencyKey: `quote-sent:${quote.id}`, payload: { quoteId: quote.id } });
      await touchEngagement(tx, quote.engagementId);
      return { outcome: "sent" as const };
    }

    if (quote.status === "draft") await setQuoteStatus(tx, quote.id, "draft", "awaiting_approval", actor);
    const approvalId = await openApprovalRequest(tx, {
      engagementId: quote.engagementId,
      valuePence: decision.valuePence,
      reasons: decision.reasons,
      pack: { ...pack, quoteId: quote.id },
      requestedBy: actor,
    });
    return { outcome: "awaiting_approval" as const, approvalId, reasons: decision.reasons };
  });
}

/* ───────────────────────── Approvals ───────────────────────── */

async function openApprovalRequest(
  db: Executor,
  r: { engagementId: string; valuePence: number; reasons: string[]; pack: Record<string, unknown>; requestedBy: string },
): Promise<string> {
  const settings = await loadSettings(db);
  const [existing] = await db
    .select()
    .from(schema.approvalRequests)
    .where(and(eq(schema.approvalRequests.engagementId, r.engagementId), eq(schema.approvalRequests.status, "pending")));
  if (existing) {
    // One pending request per engagement, always showing the latest value and pack.
    await db
      .update(schema.approvalRequests)
      .set({ requestedValuePence: r.valuePence, reason: r.reasons.join("; "), pack: r.pack })
      .where(eq(schema.approvalRequests.id, existing.id));
    return existing.id;
  }
  const [created] = await db
    .insert(schema.approvalRequests)
    .values({
      engagementId: r.engagementId,
      requestedValuePence: r.valuePence,
      reason: r.reasons.join("; "),
      pack: r.pack,
      requestedBy: r.requestedBy,
      expiresAt: new Date(Date.now() + settings.approvalTtlHours * 3_600_000),
    })
    .returning({ id: schema.approvalRequests.id });
  await audit(db, {
    actor: r.requestedBy,
    action: "approval.requested",
    entityType: "approval",
    entityId: created!.id,
    data: { engagementId: r.engagementId, valuePence: r.valuePence, reasons: r.reasons },
  });
  await enqueueOutbox(db, {
    kind: "notify.owner",
    idempotencyKey: `approval-requested:${created!.id}`,
    payload: { approvalId: created!.id, engagementId: r.engagementId, valuePence: r.valuePence, reasons: r.reasons },
  });
  return created!.id;
}

/**
 * Owner's decision. `approvedValuePence` lets the owner approve a different ceiling
 * (counter-offer); defaults to the requested value. Approving sends the held quotes.
 * Only the dashboard calls this; no agent tool exposes it.
 */
export async function decideApproval(
  db: Db,
  approvalId: string,
  decision: { approve: boolean; approvedValuePence?: number; note?: string },
  actor = "owner",
): Promise<{ sentQuoteIds: string[] }> {
  const sentQuoteIds: string[] = [];
  await db.transaction(async (tx) => {
    const [a] = await tx.select().from(schema.approvalRequests).where(eq(schema.approvalRequests.id, approvalId)).for("update");
    if (!a) throw new NotFoundError("approval", approvalId);
    if (a.status !== "pending") throw new PolicyError("APPROVAL_REQUIRED", `Approval ${approvalId} is already ${a.status}`);

    const held = await tx
      .select()
      .from(schema.quotes)
      .where(and(eq(schema.quotes.engagementId, a.engagementId), eq(schema.quotes.status, "awaiting_approval")));

    if (!decision.approve) {
      await tx
        .update(schema.approvalRequests)
        .set({ status: "rejected", decidedBy: actor, decidedAt: new Date(), decisionNote: decision.note ?? null })
        .where(eq(schema.approvalRequests.id, approvalId));
      for (const q of held) await setQuoteStatus(tx, q.id, q.status, "rejected", actor);
      await audit(tx, { actor, action: "approval.rejected", entityType: "approval", entityId: approvalId, data: { note: decision.note } });
      return;
    }

    const approvedValue = decision.approvedValuePence ?? a.requestedValuePence;
    await tx
      .update(schema.approvalRequests)
      .set({ status: "approved", approvedValuePence: approvedValue, decidedBy: actor, decidedAt: new Date(), decisionNote: decision.note ?? null })
      .where(eq(schema.approvalRequests.id, approvalId));
    await audit(tx, { actor, action: "approval.approved", entityType: "approval", entityId: approvalId, data: { approvedValue, note: decision.note } });

    for (const q of held) await setQuoteStatus(tx, q.id, q.status, "approved", actor);
    // Send them now if the approval covers the engagement (the DB trigger re-checks).
    const check = await evaluateEngagement(tx, a.engagementId);
    if (check.allowed) {
      for (const q of held) {
        await setQuoteStatus(tx, q.id, "approved", "sent", "system:approvals", { sentAt: new Date() });
        await enqueueOutbox(tx, { kind: "email.quote", idempotencyKey: `quote-sent:${q.id}`, payload: { quoteId: q.id } });
        sentQuoteIds.push(q.id);
      }
    }
  });
  return { sentQuoteIds };
}

/** Watchdog: pending approvals past their expiry lapse as "not pursued" (never auto-approved). */
export async function expireApprovals(db: Db): Promise<number> {
  const due = await db
    .select()
    .from(schema.approvalRequests)
    .where(and(eq(schema.approvalRequests.status, "pending"), sql`${schema.approvalRequests.expiresAt} < now()`));
  for (const a of due) {
    await db.transaction(async (tx) => {
      const [locked] = await tx
        .select()
        .from(schema.approvalRequests)
        .where(and(eq(schema.approvalRequests.id, a.id), eq(schema.approvalRequests.status, "pending")))
        .for("update");
      if (!locked) return;
      await tx.update(schema.approvalRequests).set({ status: "expired" }).where(eq(schema.approvalRequests.id, a.id));
      const held = await tx
        .select()
        .from(schema.quotes)
        .where(and(eq(schema.quotes.engagementId, a.engagementId), eq(schema.quotes.status, "awaiting_approval")));
      for (const q of held) await setQuoteStatus(tx, q.id, q.status, "expired", "system:watchdog");
      await audit(tx, { actor: "system:watchdog", action: "approval.expired", entityType: "approval", entityId: a.id });
      await enqueueOutbox(tx, {
        kind: "email.approval_lapsed",
        idempotencyKey: `approval-lapsed:${a.id}`,
        payload: { engagementId: a.engagementId, approvalId: a.id },
      });
    });
  }
  return due.length;
}

/* ───────────────────────── Acceptance & payments ───────────────────────── */

export async function acceptQuote(db: Db, quoteId: string, actor: string): Promise<void> {
  await db.transaction(async (tx) => {
    const [q] = await tx.select().from(schema.quotes).where(eq(schema.quotes.id, quoteId)).for("update");
    if (!q) throw new NotFoundError("quote", quoteId);
    await setQuoteStatus(tx, q.id, q.status, "accepted", actor, { acceptedAt: new Date() });
    await touchEngagement(tx, q.engagementId);
  });
}

/**
 * Record a payment event (from the Stripe webhook in M4). Idempotent on the
 * provider reference. A cleared deposit wins the engagement.
 */
export async function recordPayment(
  db: Db,
  p: {
    engagementId: string;
    kind: "deposit" | "final" | "recurring";
    amountPence: number;
    status: "pending" | "succeeded" | "failed" | "refunded" | "disputed";
    providerRef: string;
    /** From Stripe's event; false for test mode. A later event never changes it. */
    livemode?: boolean;
  },
  actor: string,
): Promise<void> {
  await db.transaction(async (tx) => {
    const [existing] = await tx.select().from(schema.payments).where(eq(schema.payments.providerRef, p.providerRef)).for("update");
    if (existing) {
      if (existing.status === p.status) return;
      await tx.update(schema.payments).set({ status: p.status }).where(eq(schema.payments.id, existing.id));
    } else {
      await tx.insert(schema.payments).values({ ...p, livemode: p.livemode ?? true });
    }
    await audit(tx, { actor, action: "payment.recorded", entityType: "engagement", entityId: p.engagementId, data: p });
    if (p.kind === "deposit" && p.status === "succeeded") {
      const [e] = await tx.select().from(schema.engagements).where(eq(schema.engagements.id, p.engagementId));
      if (e?.status === "open") await setEngagementStatus(tx, p.engagementId, "won", actor);
    }
    if (p.status === "disputed" || p.status === "failed") {
      await enqueueOutbox(tx, {
        kind: "notify.owner",
        idempotencyKey: `payment-${p.status}:${p.providerRef}`,
        payload: { engagementId: p.engagementId, providerRef: p.providerRef, status: p.status },
      });
    }
  });
}
