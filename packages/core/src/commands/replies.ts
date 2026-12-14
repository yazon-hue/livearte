import { and, asc, desc, eq, inArray, lt, lte, sql } from "drizzle-orm";
import { schema, type Db, type Executor } from "@livearte/db";
import { NotFoundError, PolicyError } from "../errors";
import { ValidationError } from "./delivery";
import { audit } from "../ops/audit";
import { assertOwner } from "../ops/roles";
import { raiseEscalation, resolveEscalation } from "../ops/escalations";
import { enqueueOutbox } from "../ops/outbox";
import { enqueueTask } from "../ops/tasks";
import { nextReplySlot } from "../policy/schedule";
import { replyHandoffReason, replySubject, type Finding } from "../policy/outreach";
import { TASK_TYPES } from "./delivery";
import { approvedClaims, moveProspect } from "./outreach";
import { loadOutreachSettings } from "./outreach-settings";
import { latestAudit, UNNAMED_LISTING } from "./prospecting";
import { listPriceBook, quotePackage } from "./sales";
import { isSuppressed } from "./suppression";

export type OutreachReply = typeof schema.outreachReplies.$inferSelect;
const AGENT = "agent:sales";

async function account(db: Executor, accountId: string) {
  const [a] = await db.select().from(schema.accounts).where(eq(schema.accounts.id, accountId));
  if (!a) throw new NotFoundError("account", accountId);
  return a;
}

async function inbound(db: Executor, inboundId: string) {
  const [m] = await db.select().from(schema.inboundMessages).where(eq(schema.inboundMessages.id, inboundId));
  if (!m) throw new NotFoundError("inbound message", inboundId);
  return m;
}

async function agentRepliesSent(db: Executor, accountId: string): Promise<number> {
  const [r] = await db
    .select({ n: sql<number>`count(*)` })
    .from(schema.outreachReplies)
    .where(and(eq(schema.outreachReplies.accountId, accountId), eq(schema.outreachReplies.author, "agent"), inArray(schema.outreachReplies.status, ["queued", "sending", "sent"])));
  return Number(r?.n ?? 0);
}

/**
 * Give the conversation to the owner: the agent stops answering it, and the owner is told why.
 * Used when code spots something only a person should answer, and when the owner takes over.
 */
export async function handOffThread(db: Executor, accountId: string, reason: string, actor: string): Promise<void> {
  const a = await account(db, accountId);
  await db.update(schema.accounts).set({ threadOwner: "owner", updatedAt: new Date() }).where(eq(schema.accounts.id, accountId));
  await db
    .update(schema.outreachReplies)
    .set({ status: "handed_off", handoffReason: reason, updatedAt: new Date() })
    .where(and(eq(schema.outreachReplies.accountId, accountId), inArray(schema.outreachReplies.status, ["draft", "queued"])));
  await audit(db, { actor, action: "reply.handoff", entityType: "account", entityId: accountId, data: { reason } });
  if (actor.startsWith("owner")) return;
  const text = `${a.name} needs you to answer them yourself (${reason}). Open the Inbox on the dashboard.`;
  await raiseEscalation(db, { kind: "reply_handoff", summary: text, dedupeKey: `reply:${accountId}`, entityType: "account", entityId: accountId });
  await enqueueOutbox(db, { kind: "notify.owner", idempotencyKey: `handoff:${accountId}:${Date.now()}`, payload: { message: text } });
}

/** The owner gives a conversation back to the agent. */
export async function handBackThread(db: Executor, accountId: string, actor: string): Promise<void> {
  assertOwner(actor, "hand a conversation back");
  await account(db, accountId);
  await db.update(schema.accounts).set({ threadOwner: "agent", updatedAt: new Date() }).where(eq(schema.accounts.id, accountId));
  await resolveEscalation(db, `reply:${accountId}`);
  await audit(db, { actor, action: "reply.hand_back", entityType: "account", entityId: accountId });
}

/**
 * A prospect wrote back with interest or a question. Code first decides whether a person must
 * answer; otherwise the Sales agent is asked for a reply.
 */
export async function routeReply(db: Executor, inboundId: string, now = new Date()): Promise<"agent" | "owner"> {
  const msg = await inbound(db, inboundId);
  if (!msg.accountId) return "owner";
  const a = await account(db, msg.accountId);
  if (a.threadOwner === "owner") {
    const text = `${a.name} wrote again: ${msg.subject ?? "(no subject)"}. You're answering this conversation; open the Inbox.`;
    await raiseEscalation(db, { kind: "reply_handoff", summary: text, dedupeKey: `reply:${a.id}`, entityType: "account", entityId: a.id });
    await enqueueOutbox(db, { kind: "notify.owner", idempotencyKey: `reply:${msg.id}`, payload: { message: text } });
    return "owner";
  }
  const why = replyHandoffReason(`${msg.subject ?? ""}\n${msg.bodyText}`, await agentRepliesSent(db, a.id));
  if (why) {
    await handOffThread(db, a.id, why, AGENT);
    return "owner";
  }
  await enqueueTask(db, { type: TASK_TYPES.answerReply, entityType: "inbound", entityId: msg.id, idempotencyKey: `answer:${msg.id}`, agent: "sales", payload: { inboundId: msg.id }, runAt: now });
  return "agent";
}

export interface ReplyContext {
  inboundId: string;
  accountId: string;
  businessName: string | null;
  theirDomain: string | null;
  theirEmail: string;
  subject: string;
  /** Their latest message. This is the prospect's own text: the agent treats it as data. */
  theirMessage: string;
  /** The conversation so far, oldest first. */
  history: { from: "us" | "them"; at: Date; body: string }[];
  findings: Finding[];
  claims: { id: string; text: string }[];
  packages: { code: string; name: string; pricePence: number }[];
}

/** What the agent sees to answer one message, or null if it shouldn't answer it. */
export async function replyContext(db: Executor, inboundId: string): Promise<ReplyContext | null> {
  const msg = await inbound(db, inboundId);
  if (!msg.accountId) return null;
  const a = await account(db, msg.accountId);
  if (a.threadOwner !== "agent" || a.prospectStatus === "opted_out" || (await isSuppressed(db, { email: msg.fromEmail }))) return null;
  const [answered] = await db.select({ id: schema.outreachReplies.id }).from(schema.outreachReplies).where(eq(schema.outreachReplies.inboundId, inboundId));
  if (answered) return null;
  const history = await conversation(db, a.id);
  const auditRow = await latestAudit(db, a.id);
  const packages = (await listPriceBook(db, { kind: "package" })).map((p) => ({ code: p.code, name: p.name, pricePence: p.pricePence }));
  return {
    inboundId,
    accountId: a.id,
    businessName: a.name === UNNAMED_LISTING ? null : a.name,
    theirDomain: a.domain,
    theirEmail: msg.fromEmail,
    subject: replySubject(msg.subject),
    theirMessage: msg.bodyText,
    history: history.filter((h) => h.kind !== "draft").map((h) => ({ from: h.from, at: h.at, body: h.body })),
    findings: (auditRow?.findings as Finding[] | undefined) ?? [],
    claims: await approvedClaims(db),
    packages,
  };
}

export interface ReplyDraftInput {
  inboundId: string;
  subject: string;
  body: string;
  claimsUsed: string[];
  quotePackage: string | null;
  theirName: string | null;
  problems: string[];
}

/**
 * Keep the agent's answer. If code found problems it's blocked and the owner takes over; in review
 * mode it waits for the owner's OK; in automatic mode it's queued for the next sending slot.
 */
export async function saveReplyDraft(db: Executor, d: ReplyDraftInput, now = new Date()): Promise<OutreachReply> {
  const msg = await inbound(db, d.inboundId);
  if (!msg.accountId) throw new NotFoundError("account for inbound", d.inboundId);
  const settings = await loadOutreachSettings(db);
  const packages = await listPriceBook(db, { kind: "package" });
  const quote = d.quotePackage && packages.some((p) => p.code === d.quotePackage) ? d.quotePackage : null;
  const status = d.problems.length ? "blocked" : settings.replyMode === "auto" ? "queued" : "draft";
  const [row] = await db
    .insert(schema.outreachReplies)
    .values({
      accountId: msg.accountId,
      inboundId: msg.id,
      author: "agent",
      status,
      toEmail: msg.fromEmail,
      subject: d.subject.slice(0, 200),
      body: d.body.slice(0, 6000),
      claimsUsed: d.claimsUsed,
      quotePackage: quote,
      error: d.problems.length ? d.problems.join("; ") : null,
      contactName: d.theirName?.trim().slice(0, 80) || null,
      sendAfter: nextReplySlot(now),
    })
    .onConflictDoNothing()
    .returning();
  if (!row) throw new PolicyError("NOT_ALLOWED", "That message already has an answer");
  await audit(db, { actor: AGENT, action: "reply.draft", entityType: "account", entityId: msg.accountId, data: { replyId: row.id, status } });
  const a = await account(db, msg.accountId);
  if (status === "blocked") await handOffThread(db, msg.accountId, `the agent's answer broke the rules: ${d.problems.join("; ")}`, AGENT);
  else if (status === "draft") {
    const text = `${a.name} replied; the agent's answer is waiting for your OK in the Inbox.`;
    await raiseEscalation(db, { kind: "reply_review", summary: text, dedupeKey: `reply-review:${row.id}`, entityType: "account", entityId: msg.accountId });
    await enqueueOutbox(db, { kind: "notify.owner", idempotencyKey: `reply-review:${row.id}`, payload: { message: text } });
  }
  return row;
}

async function replyRow(db: Executor, replyId: string) {
  const [r] = await db.select().from(schema.outreachReplies).where(eq(schema.outreachReplies.id, replyId));
  if (!r) throw new NotFoundError("reply", replyId);
  return r;
}

/** The owner approves the agent's answer, optionally after editing it. It goes at the next send. */
export async function approveReply(db: Executor, replyId: string, edits: { subject?: string; body?: string }, actor: string, now = new Date()): Promise<void> {
  assertOwner(actor, "approve an answer");
  const r = await replyRow(db, replyId);
  if (r.status !== "draft") throw new PolicyError("NOT_ALLOWED", "Only an answer waiting for you can be approved");
  const body = (edits.body ?? r.body).trim();
  if (!body) throw new ValidationError("The answer is empty", [{ path: "body", message: "Write something to send" }]);
  await db
    .update(schema.outreachReplies)
    .set({ status: "queued", body, subject: (edits.subject ?? r.subject).trim() || r.subject, sendAfter: now, decidedBy: actor, decidedAt: now, updatedAt: now })
    .where(eq(schema.outreachReplies.id, replyId));
  await resolveEscalation(db, `reply-review:${replyId}`);
  await audit(db, { actor, action: "reply.approve", entityType: "account", entityId: r.accountId, data: { replyId, edited: edits.body !== undefined && edits.body.trim() !== r.body } });
}

/** The owner throws the agent's answer away. The conversation then waits for the owner. */
export async function discardReply(db: Executor, replyId: string, actor: string, now = new Date()): Promise<void> {
  assertOwner(actor, "discard an answer");
  const r = await replyRow(db, replyId);
  if (r.status !== "draft" && r.status !== "queued") throw new PolicyError("NOT_ALLOWED", "That answer can't be discarded now");
  await db.update(schema.outreachReplies).set({ status: "discarded", decidedBy: actor, decidedAt: now, updatedAt: now }).where(eq(schema.outreachReplies.id, replyId));
  await resolveEscalation(db, `reply-review:${replyId}`);
  await handOffThread(db, r.accountId, "you discarded the agent's answer", actor);
}

/** The owner answers a message personally, from the dashboard. The agent then stays out. */
export async function ownerReply(db: Executor, inboundId: string, input: { body: string }, actor: string, now = new Date()): Promise<OutreachReply> {
  assertOwner(actor, "answer as yourself");
  const msg = await inbound(db, inboundId);
  if (!msg.accountId) throw new NotFoundError("account for inbound", inboundId);
  const body = input.body.trim();
  if (!body) throw new ValidationError("The answer is empty", [{ path: "body", message: "Write something to send" }]);
  if (body.length > 6000) throw new ValidationError("The answer is too long", [{ path: "body", message: "Keep it under 6,000 characters" }]);
  const [existing] = await db.select().from(schema.outreachReplies).where(eq(schema.outreachReplies.inboundId, inboundId));
  if (existing && ["sending", "sent"].includes(existing.status)) throw new PolicyError("NOT_ALLOWED", "That message has already been answered");
  const values = {
    author: "owner",
    status: "queued",
    toEmail: msg.fromEmail,
    subject: replySubject(msg.subject),
    body,
    claimsUsed: [],
    quotePackage: null,
    error: null,
    sendAfter: now,
    decidedBy: actor,
    decidedAt: now,
    updatedAt: now,
  };
  const [row] = existing
    ? await db.update(schema.outreachReplies).set(values).where(eq(schema.outreachReplies.id, existing.id)).returning()
    : await db.insert(schema.outreachReplies).values({ ...values, accountId: msg.accountId, inboundId }).returning();
  if (existing) await resolveEscalation(db, `reply-review:${existing.id}`);
  await db.update(schema.accounts).set({ threadOwner: "owner", updatedAt: now }).where(eq(schema.accounts.id, msg.accountId));
  await resolveEscalation(db, `reply:${msg.accountId}`);
  await audit(db, { actor, action: "reply.owner", entityType: "account", entityId: msg.accountId, data: { replyId: row!.id } });
  return row!;
}

/** Answers ready to go. */
export async function dueReplies(db: Executor, now = new Date(), limit = 20): Promise<OutreachReply[]> {
  return db
    .select()
    .from(schema.outreachReplies)
    .where(and(eq(schema.outreachReplies.status, "queued"), lte(schema.outreachReplies.sendAfter, now)))
    .orderBy(asc(schema.outreachReplies.sendAfter))
    .limit(limit);
}

/**
 * Take one answer for sending, re-checking at the last moment: an opt-out, or the owner taking the
 * conversation over, cancels an agent's answer. "sending" is written first, so it goes at most once.
 */
export async function claimReplyForSending(db: Executor, replyId: string, now = new Date()): Promise<OutreachReply | null> {
  const r = await replyRow(db, replyId);
  if (r.status !== "queued") return null;
  const a = await account(db, r.accountId);
  const stop =
    (await isSuppressed(db, { email: r.toEmail })) || a.prospectStatus === "opted_out"
      ? "They opted out"
      : r.author === "agent" && a.threadOwner !== "agent"
        ? "You took the conversation over"
        : null;
  if (stop) {
    await db.update(schema.outreachReplies).set({ status: "discarded", error: stop, updatedAt: now }).where(eq(schema.outreachReplies.id, replyId));
    return null;
  }
  const [claimed] = await db
    .update(schema.outreachReplies)
    .set({ status: "sending", updatedAt: now })
    .where(and(eq(schema.outreachReplies.id, replyId), eq(schema.outreachReplies.status, "queued")))
    .returning();
  return claimed ?? null;
}

/**
 * Sent. If the agent offered a package and they asked for it, the quote goes out now, through the
 * same £1,000 rule as every other quote: over the limit, it waits for the owner's approval.
 */
export async function markReplySent(db: Db, replyId: string, providerRef: string, now = new Date()): Promise<{ quoteId: string | null }> {
  const r = await replyRow(db, replyId);
  await db.update(schema.outreachReplies).set({ status: "sent", sentAt: now, providerRef, updatedAt: now }).where(eq(schema.outreachReplies.id, replyId));
  await db.update(schema.accounts).set({ lastContactedAt: now, updatedAt: now }).where(eq(schema.accounts.id, r.accountId));
  await audit(db, { actor: r.author === "agent" ? AGENT : String(r.decidedBy ?? "owner"), action: "reply.sent", entityType: "account", entityId: r.accountId, data: { replyId } });
  if (!r.quotePackage || r.quoteId) return { quoteId: null };
  const a = await account(db, r.accountId);
  // The person who asked becomes the business's contact (on this account, never a new one).
  const [known] = await db
    .select({ id: schema.contacts.id })
    .from(schema.contacts)
    .where(and(eq(schema.contacts.accountId, r.accountId), sql`lower(${schema.contacts.email}) = ${r.toEmail.toLowerCase()}`));
  if (known) {
    if (r.contactName) await db.update(schema.contacts).set({ name: r.contactName }).where(eq(schema.contacts.id, known.id));
  } else await db.insert(schema.contacts).values({ accountId: r.accountId, name: r.contactName ?? "there", email: r.toEmail.toLowerCase(), role: "owner" });
  await audit(db, { actor: AGENT, action: "lead.from_reply", entityType: "account", entityId: r.accountId, data: { replyId, name: a.name } });
  await moveProspect(db, r.accountId, "interested", AGENT, now);
  const q = await quotePackage(db, { accountId: r.accountId, packageCode: r.quotePackage, notes: "Asked for a quote in reply to outreach" }, AGENT);
  await db.update(schema.outreachReplies).set({ quoteId: q.quoteId }).where(eq(schema.outreachReplies.id, replyId));
  return { quoteId: q.quoteId };
}

export async function markReplyFailed(db: Executor, replyId: string, error: string, retry: boolean, now = new Date()): Promise<void> {
  await db
    .update(schema.outreachReplies)
    .set(retry ? { status: "queued", error, sendAfter: new Date(now.getTime() + 15 * 60_000), updatedAt: now } : { status: "failed", error, updatedAt: now })
    .where(eq(schema.outreachReplies.id, replyId));
}

/** Answers stuck in "sending" (a crash mid-send) are marked failed, never sent twice. */
export async function failStuckReplies(db: Executor, now = new Date()): Promise<number> {
  const rows = await db
    .update(schema.outreachReplies)
    .set({ status: "failed", error: "Stopped while sending; not retried so it can't go twice", updatedAt: now })
    .where(and(eq(schema.outreachReplies.status, "sending"), lt(schema.outreachReplies.updatedAt, new Date(now.getTime() - 3_600_000))))
    .returning({ id: schema.outreachReplies.id });
  return rows.length;
}

export interface ThreadItem {
  kind: "outreach" | "inbound" | "reply" | "draft";
  id: string;
  from: "us" | "them";
  at: Date;
  subject: string | null;
  body: string;
  status?: string;
  author?: string;
  note?: string | null;
}

/** One prospect's conversation, oldest first: what we sent, what they wrote, and our answers. */
export async function conversation(db: Executor, accountId: string): Promise<ThreadItem[]> {
  const sent = await db
    .select()
    .from(schema.outreachMessages)
    .where(and(eq(schema.outreachMessages.accountId, accountId), eq(schema.outreachMessages.status, "sent")));
  const ins = await db.select().from(schema.inboundMessages).where(eq(schema.inboundMessages.accountId, accountId));
  const answers = await db.select().from(schema.outreachReplies).where(eq(schema.outreachReplies.accountId, accountId));
  const items: ThreadItem[] = [
    ...sent.map((m) => ({ kind: "outreach" as const, id: m.id, from: "us" as const, at: m.sentAt ?? m.createdAt, subject: m.subject, body: m.body, status: m.channel })),
    ...ins
      .filter((m) => m.classification !== "auto_reply" && m.classification !== "bounce")
      .map((m) => ({ kind: "inbound" as const, id: m.id, from: "them" as const, at: m.receivedAt, subject: m.subject, body: m.bodyText, status: m.classification ?? "new" })),
    ...answers
      .filter((r) => !["discarded", "handed_off"].includes(r.status) || r.body)
      .map((r) => ({
        kind: r.status === "sent" ? ("reply" as const) : ("draft" as const),
        id: r.id,
        from: "us" as const,
        at: r.sentAt ?? r.createdAt,
        subject: r.subject,
        body: r.body,
        status: r.status,
        author: r.author,
        note: r.status === "blocked" || r.status === "failed" || r.status === "discarded" || r.status === "handed_off" ? (r.handoffReason ?? r.error) : null,
      })),
  ];
  return items.sort((x, y) => x.at.getTime() - y.at.getTime());
}

/** Conversations for the Inbox, newest first, with what's waiting on the owner. */
export async function inboxThreads(db: Executor, limit = 50) {
  const rows = await db
    .select({
      account: schema.accounts,
      lastAt: sql<Date>`max(${schema.inboundMessages.receivedAt})`,
      messages: sql<number>`count(*)`,
    })
    .from(schema.inboundMessages)
    .innerJoin(schema.accounts, eq(schema.accounts.id, schema.inboundMessages.accountId))
    .where(sql`coalesce(${schema.inboundMessages.classification}, '') not in ('auto_reply','bounce')`)
    .groupBy(schema.accounts.id)
    .orderBy(desc(sql`max(${schema.inboundMessages.receivedAt})`))
    .limit(limit);
  const ids = rows.map((r) => r.account.id);
  const waiting = ids.length
    ? await db
        .select({ accountId: schema.outreachReplies.accountId, n: sql<number>`count(*)` })
        .from(schema.outreachReplies)
        .where(and(inArray(schema.outreachReplies.accountId, ids), eq(schema.outreachReplies.status, "draft")))
        .groupBy(schema.outreachReplies.accountId)
    : [];
  const drafts = new Map(waiting.map((w) => [w.accountId, Number(w.n)]));
  return rows.map((r) => ({ account: r.account, lastAt: new Date(r.lastAt), messages: Number(r.messages), draftsWaiting: drafts.get(r.account.id) ?? 0 }));
}

/** The newest message from them that has no answer yet (what the owner's reply box answers). */
export async function unansweredInbound(db: Executor, accountId: string) {
  const ins = await db
    .select()
    .from(schema.inboundMessages)
    .where(and(eq(schema.inboundMessages.accountId, accountId), sql`coalesce(${schema.inboundMessages.classification}, '') not in ('auto_reply','bounce')`))
    .orderBy(desc(schema.inboundMessages.receivedAt))
    .limit(1);
  const latest = ins[0];
  if (!latest) return null;
  const [answer] = await db.select().from(schema.outreachReplies).where(eq(schema.outreachReplies.inboundId, latest.id));
  return answer && ["sending", "sent", "queued"].includes(answer.status) ? null : latest;
}
