import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { schema, type Db } from "@livearte/db";
import { audit } from "../ops/audit";
import { enqueueOutbox } from "../ops/outbox";
import { dueChases, type ChaseStage } from "../policy/chasers";
import { expireQuote } from "./commercial";
import { approveSite, revisionSummary } from "./review";

const DAY = 86_400_000;
const STAGE_OF: Record<string, ChaseStage> = { requirements: "details", client_review: "review", final_payment: "balance" };

export interface ChaseReport {
  reminders: number;
  ownerAlerts: number;
  quotesClosed: number;
  reviewsCompleted: number;
}

/**
 * Daily: customers who've gone quiet get a polite reminder, the owner hears when it's gone on
 * too long, and the terms of business decide the rest (see policy/chasers.ts). Every step is
 * keyed to when the customer was last asked, so a step happens once per wait, even if the worker
 * was down and catches up later.
 */
export async function runCustomerChasers(db: Db, now = new Date()): Promise<ChaseReport> {
  const r: ChaseReport = { reminders: 0, ownerAlerts: 0, quotesClosed: 0, reviewsCompleted: 0 };
  const days = (since: Date) => (now.getTime() - since.getTime()) / DAY;

  const quotes = await db
    .select({ id: schema.quotes.id, sentAt: schema.quotes.sentAt, name: schema.accounts.name })
    .from(schema.quotes)
    .innerJoin(schema.engagements, eq(schema.engagements.id, schema.quotes.engagementId))
    .innerJoin(schema.accounts, eq(schema.accounts.id, schema.engagements.accountId))
    .where(and(eq(schema.quotes.status, "sent"), isNotNull(schema.quotes.sentAt)));
  for (const q of quotes) {
    for (const a of dueChases("quote", days(q.sentAt!))) {
      const key = `chase:quote:${q.id}:${q.sentAt!.getTime()}:${a.kind}:${a.day}`;
      if (a.kind === "remind") r.reminders += await once(db, key, "email.reminder", { stage: "quote", quoteId: q.id });
      if (a.kind === "close" && (await expireQuote(db, q.id, "system:chaser"))) r.quotesClosed++;
    }
  }

  const projects = await db
    .select({ id: schema.projects.id, status: schema.projects.status, since: schema.projects.statusChangedAt, wentLiveAt: schema.projects.wentLiveAt, name: schema.accounts.name })
    .from(schema.projects)
    .innerJoin(schema.engagements, eq(schema.engagements.id, schema.projects.engagementId))
    .innerJoin(schema.accounts, eq(schema.accounts.id, schema.engagements.accountId))
    .where(inArray(schema.projects.status, Object.keys(STAGE_OF)));
  for (const p of projects) {
    const stage = STAGE_OF[p.status]!;
    // Deemed approval (terms 5.5) is for the first site; a change to a live site waits for a yes.
    const roundsLeft = stage === "review" && !p.wentLiveAt ? (await revisionSummary(db, p.id)).remaining : null;
    const quiet = days(p.since);
    for (const a of dueChases(stage, quiet, { roundsLeft })) {
      const key = `chase:${stage}:${p.id}:${p.since.getTime()}:${a.kind}:${a.day}`;
      if (a.kind === "remind") {
        const completesOn = roundsLeft === 0 ? new Date(p.since.getTime() + 14 * DAY).toISOString() : undefined;
        r.reminders += await once(db, key, "email.reminder", { stage, projectId: p.id, completesOn });
      }
      if (a.kind === "owner") {
        const message = `${p.name} hasn't replied for ${Math.floor(quiet)} days (${STAGE_WORDS[stage]}). They've had reminders; a call might help.`;
        r.ownerAlerts += await once(db, key, "notify.owner", { message, projectId: p.id });
      }
      if (a.kind === "complete") {
        await audit(db, { actor: "system:chaser", action: "site.deemed_approved", entityType: "project", entityId: p.id, data: { quietDays: Math.floor(quiet), terms: "5.5" } });
        await approveSite(db, p.id, "system:chaser");
        r.reviewsCompleted++;
      }
    }
  }
  return r;
}

const STAGE_WORDS: Record<ChaseStage, string> = {
  quote: "their quote",
  details: "the details form for their site",
  review: "reviewing their preview",
  balance: "paying the balance",
};

async function once(db: Db, idempotencyKey: string, kind: string, payload: Record<string, unknown>): Promise<number> {
  const [before] = await db.select({ id: schema.outbox.id }).from(schema.outbox).where(eq(schema.outbox.idempotencyKey, idempotencyKey));
  if (before) return 0;
  await enqueueOutbox(db, { kind, idempotencyKey, payload });
  return 1;
}
