import { and, eq, inArray, ne, sql } from "drizzle-orm";
import { schema, type Db, type Executor } from "@livearte/db";
import { NotFoundError } from "../errors";
import { audit } from "../ops/audit";
import { raiseEscalation } from "../ops/escalations";
import { enqueueOutbox } from "../ops/outbox";
import { enqueueTask } from "../ops/tasks";
import { recordPayment } from "./commercial";
import { TASK_TYPES, ValidationError } from "./delivery";
import { activeCarePlan, requestRevision } from "./review";

/**
 * Aftercare (M5): the care plan subscription, uptime monitoring of live sites, and support
 * tickets answered by the Delivery agent.
 */

/* ───────────── Care plan ───────────── */

export type SubscriptionEvent =
  | { type: "started"; providerRef: string; engagementId: string; projectId: string; planCode: string; pricePence: number }
  | { type: "updated"; providerRef: string; status: "active" | "past_due" | "cancelled"; currentPeriodEnd: Date | null; cancelAtPeriodEnd: boolean }
  | { type: "invoice_paid" | "invoice_failed"; providerRef: string; invoiceRef: string; amountPence: number; livemode?: boolean };

/** Can this project start a care plan now? It must be live and not already on one. */
export async function carePlanOffer(db: Executor, projectId: string) {
  const [p] = await db.select().from(schema.projects).where(eq(schema.projects.id, projectId));
  if (!p) throw new NotFoundError("project", projectId);
  const [plan] = await db.select().from(schema.priceBook).where(and(eq(schema.priceBook.code, "care"), eq(schema.priceBook.kind, "plan"), eq(schema.priceBook.active, true)));
  const current = await activeCarePlan(db, projectId);
  return { plan, current, eligible: Boolean(plan && p.wentLiveAt && !current), project: p };
}

/** Apply a verified Stripe subscription event. Stripe is the source of truth for billing. */
export async function applySubscriptionEvent(db: Db, ev: SubscriptionEvent, actor: string): Promise<{ outcome: string }> {
  if (ev.type === "started") {
    const [p] = await db.select().from(schema.projects).where(eq(schema.projects.id, ev.projectId));
    const [plan] = await db.select().from(schema.priceBook).where(eq(schema.priceBook.code, ev.planCode));
    if (!p || p.engagementId !== ev.engagementId || !plan || plan.kind !== "plan") {
      await raiseEscalation(db, { kind: "subscription_unexpected", summary: `A care plan started in Stripe (${ev.providerRef}) that doesn't match a live project. Check it in Stripe.`, dedupeKey: `sub:${ev.providerRef}:unexpected` });
      return { outcome: "unexpected" };
    }
    const inserted = await db
      .insert(schema.subscriptions)
      .values({ engagementId: ev.engagementId, projectId: ev.projectId, planCode: ev.planCode, pricePence: ev.pricePence, providerRef: ev.providerRef, status: "active" })
      .onConflictDoNothing({ target: schema.subscriptions.providerRef })
      .returning({ id: schema.subscriptions.id });
    if (!inserted.length) return { outcome: "duplicate" };
    if (ev.pricePence !== plan.pricePence)
      await raiseEscalation(db, { kind: "subscription_price_mismatch", summary: `A care plan started at £${(ev.pricePence / 100).toFixed(2)}/month; the price book says £${(plan.pricePence / 100).toFixed(2)}.`, dedupeKey: `sub:${ev.providerRef}:price` });
    await audit(db, { actor, action: "care.started", entityType: "project", entityId: ev.projectId, data: { providerRef: ev.providerRef, pricePence: ev.pricePence } });
    await enqueueOutbox(db, { kind: "email.care_started", idempotencyKey: `care-started:${ev.providerRef}`, payload: { projectId: ev.projectId } });
    await enqueueOutbox(db, { kind: "notify.owner", idempotencyKey: `care-started-notify:${ev.providerRef}`, payload: { message: `New care plan: £${(ev.pricePence / 100).toFixed(2)}/month`, projectId: ev.projectId } });
    return { outcome: "started" };
  }

  const [sub] = await db.select().from(schema.subscriptions).where(eq(schema.subscriptions.providerRef, ev.providerRef));
  // Stripe often sends the first invoice (and updates) before checkout.session.completed has
  // recorded the plan. Failing here makes the webhook answer 500, so Stripe sends it again a few
  // minutes later, once the plan exists; recording a payment twice is harmless. Returning quietly
  // would lose the first month's payment for good.
  if (!sub) throw new Error(`Care plan ${ev.providerRef} isn't recorded yet; Stripe will resend this ${ev.type} event`);

  if (ev.type === "updated") {
    await db
      .update(schema.subscriptions)
      .set({ status: ev.status, currentPeriodEnd: ev.currentPeriodEnd, cancelAtPeriodEnd: ev.cancelAtPeriodEnd, updatedAt: new Date() })
      .where(eq(schema.subscriptions.id, sub.id));
    if (ev.status !== sub.status) {
      await audit(db, { actor, action: `care.${ev.status}`, entityType: "project", entityId: sub.projectId, data: { providerRef: ev.providerRef } });
      if (ev.status === "cancelled") await enqueueOutbox(db, { kind: "email.care_ended", idempotencyKey: `care-ended:${ev.providerRef}`, payload: { projectId: sub.projectId } });
      if (ev.status === "past_due")
        await raiseEscalation(db, { kind: "care_payment_failed", summary: "A care plan payment failed. Stripe will retry the card; the plan stops if it keeps failing.", dedupeKey: `care_past_due:${sub.id}`, entityType: "project", entityId: sub.projectId });
    }
    return { outcome: ev.status };
  }

  await recordPayment(db, { engagementId: sub.engagementId, kind: "recurring", amountPence: ev.amountPence, status: ev.type === "invoice_paid" ? "succeeded" : "failed", providerRef: ev.invoiceRef, livemode: ev.livemode }, actor);
  return { outcome: ev.type };
}

/** Customer asked to stop: Stripe stops it at the end of the month already paid for. */
export async function markCareCancelling(db: Executor, projectId: string, actor: string) {
  const sub = await activeCarePlan(db, projectId);
  if (!sub) throw new ValidationError("No plan", [{ path: "care", message: "You don't have a care plan to cancel." }]);
  await db.update(schema.subscriptions).set({ cancelAtPeriodEnd: true, updatedAt: new Date() }).where(eq(schema.subscriptions.id, sub.id));
  await audit(db, { actor, action: "care.cancel_requested", entityType: "project", entityId: projectId, data: { providerRef: sub.providerRef } });
  return sub;
}

/* ───────────── Monitoring ───────────── */

/** Two failed checks in a row (about ten minutes) count as down; one blip doesn't. */
export const DOWN_AFTER_FAILURES = 2;

export async function monitorsDue(db: Executor) {
  return db.select().from(schema.monitors).where(ne(schema.monitors.status, "paused"));
}

/**
 * One uptime check result. Going down opens a ticket, tells you and tells the customer we're on
 * it; coming back closes the ticket and says so.
 */
export async function recordMonitorCheck(
  db: Db,
  projectId: string,
  check: { ok: boolean; statusCode?: number; error?: string },
  actor = "system:monitor",
): Promise<"up" | "down" | "went_down" | "recovered"> {
  const [m] = await db.select().from(schema.monitors).where(eq(schema.monitors.projectId, projectId));
  if (!m) throw new NotFoundError("monitor", projectId);
  const now = new Date();
  const base = { lastCheckedAt: now, lastStatusCode: check.statusCode ?? null, lastError: check.error?.slice(0, 300) ?? null, updatedAt: now };

  if (check.ok) {
    await db.update(schema.monitors).set({ ...base, status: "up", consecutiveFailures: 0, downSince: null }).where(eq(schema.monitors.projectId, projectId));
    if (m.status !== "down") return "up";
    const minutes = m.downSince ? Math.round((now.getTime() - m.downSince.getTime()) / 60_000) : 0;
    await db
      .update(schema.supportTickets)
      .set({ status: "closed", closedAt: now, updatedAt: now })
      .where(and(eq(schema.supportTickets.projectId, projectId), eq(schema.supportTickets.source, "monitor"), inArray(schema.supportTickets.status, ["open", "answered", "escalated"])));
    await audit(db, { actor, action: "site.recovered", entityType: "project", entityId: projectId, data: { minutes } });
    await enqueueOutbox(db, { kind: "notify.owner", idempotencyKey: `site-up:${projectId}:${now.getTime()}`, payload: { message: `Client site back up after about ${minutes} minutes: ${m.url}`, projectId } });
    await enqueueOutbox(db, { kind: "email.site_recovered", idempotencyKey: `site-recovered:${projectId}:${m.downSince?.getTime() ?? 0}`, payload: { projectId, minutes } });
    return "recovered";
  }

  const failures = m.consecutiveFailures + 1;
  const goesDown = m.status === "up" && failures >= DOWN_AFTER_FAILURES;
  await db
    .update(schema.monitors)
    .set({ ...base, consecutiveFailures: failures, ...(goesDown ? { status: "down", downSince: now } : {}) })
    .where(eq(schema.monitors.projectId, projectId));
  if (!goesDown) return m.status === "down" ? "down" : "up";

  const what = check.statusCode ? `HTTP ${check.statusCode}` : (check.error ?? "no response");
  const [ticket] = await db
    .insert(schema.supportTickets)
    .values({ projectId, source: "monitor", subject: "Website not responding", body: `${m.url} failed ${failures} checks in a row (${what}).`, status: "answered", category: "fault", reply: "Automatic notice sent to the customer", repliedAt: now })
    .returning({ id: schema.supportTickets.id });
  await raiseEscalation(db, { kind: "site_down", summary: `A client site is down: ${m.url} (${what}).`, dedupeKey: `site_down:${projectId}`, entityType: "project", entityId: projectId });
  await enqueueOutbox(db, { kind: "email.site_down", idempotencyKey: `site-down:${ticket!.id}`, payload: { projectId } });
  return "went_down";
}

/* ───────────── Support tickets ───────────── */

export const MAX_OPEN_TICKETS = 5;

export async function openTicket(db: Db, projectId: string, input: { subject: string; body: string; source: "customer" | "owner" }, actor: string): Promise<string> {
  const subject = input.subject.trim().slice(0, 150) || "Help with my website";
  const body = input.body.trim();
  if (!body) throw new ValidationError("Tell us more", [{ path: "body", message: "Tell us what you need help with" }]);
  if (body.length > 4_000) throw new ValidationError("Too long", [{ path: "body", message: "Please keep it under 4,000 characters" }]);
  const [p] = await db.select().from(schema.projects).where(eq(schema.projects.id, projectId));
  if (!p?.wentLiveAt) throw new ValidationError("Not live yet", [{ path: "body", message: "Help requests open once your site is live. Until then, just reply to our emails." }]);
  const [open] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.supportTickets)
    .where(and(eq(schema.supportTickets.projectId, projectId), eq(schema.supportTickets.source, "customer"), inArray(schema.supportTickets.status, ["open", "escalated"])));
  if (Number(open?.n ?? 0) >= MAX_OPEN_TICKETS)
    throw new ValidationError("Plenty open", [{ path: "body", message: "You already have several open requests. We'll reply to those first." }]);

  const [t] = await db.insert(schema.supportTickets).values({ projectId, source: input.source, subject, body }).returning({ id: schema.supportTickets.id });
  await audit(db, { actor, action: "ticket.opened", entityType: "project", entityId: projectId, data: { ticketId: t!.id } });
  await enqueueTask(db, { type: TASK_TYPES.answerTicket, agent: "delivery", entityType: "project", entityId: projectId, payload: { ticketId: t!.id }, idempotencyKey: `ticket:${t!.id}` });
  return t!.id;
}

export async function ticketContext(db: Executor, ticketId: string) {
  const [t] = await db.select().from(schema.supportTickets).where(eq(schema.supportTickets.id, ticketId));
  if (!t) throw new NotFoundError("ticket", ticketId);
  const [p] = await db.select().from(schema.projects).where(eq(schema.projects.id, t.projectId));
  const plan = await activeCarePlan(db, t.projectId);
  const [domain] = await db.select().from(schema.domains).where(eq(schema.domains.projectId, t.projectId));
  return { ticket: t, project: p!, carePlan: plan ?? null, domain: domain ?? null };
}

export type TicketAnswer =
  | { action: "reply"; category: string; reply: string }
  | { action: "change_request"; category: string; reply: string; changes: string }
  | { action: "escalate"; category: string; reason: string };

/**
 * Act on the Delivery agent's answer. Replies go to the customer; change requests become a
 * care-plan change if they're on the plan (otherwise you're asked); anything about money,
 * complaints or uncertainty goes to you.
 */
export async function recordTicketAnswer(db: Db, ticketId: string, answer: TicketAnswer, actor: string): Promise<"replied" | "change_started" | "escalated"> {
  const { ticket } = await ticketContext(db, ticketId);
  if (ticket.status !== "open") return ticket.status === "escalated" ? "escalated" : "replied";
  const now = new Date();
  const escalate = async (reason: string) => {
    await db.update(schema.supportTickets).set({ status: "escalated", category: answer.category, updatedAt: now }).where(eq(schema.supportTickets.id, ticketId));
    await raiseEscalation(db, { kind: "ticket", summary: `Customer help request needs you: ${ticket.subject}. ${reason}`.slice(0, 500), dedupeKey: `ticket:${ticketId}`, entityType: "project", entityId: ticket.projectId });
    await enqueueOutbox(db, { kind: "email.ticket_received", idempotencyKey: `ticket-received:${ticketId}`, payload: { projectId: ticket.projectId, ticketId } });
    return "escalated" as const;
  };

  if (answer.action === "escalate") return escalate(answer.reason);
  if (answer.action === "change_request") {
    try {
      await requestRevision(db, ticket.projectId, { changes: answer.changes, source: "ticket" }, actor);
    } catch (err) {
      if (err instanceof ValidationError) return escalate(`The agent read it as a change request, but: ${err.issues.map((i) => i.message).join(" ")}`);
      throw err;
    }
  }
  await db.update(schema.supportTickets).set({ status: "answered", category: answer.category, reply: answer.reply, repliedAt: now, updatedAt: now }).where(eq(schema.supportTickets.id, ticketId));
  await audit(db, { actor, action: "ticket.answered", entityType: "project", entityId: ticket.projectId, data: { ticketId, action: answer.action } });
  await enqueueOutbox(db, { kind: "email.ticket_reply", idempotencyKey: `ticket-reply:${ticketId}`, payload: { projectId: ticket.projectId, ticketId } });
  return answer.action === "change_request" ? "change_started" : "replied";
}
