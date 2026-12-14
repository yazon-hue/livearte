import { and, asc, desc, eq, gte, inArray, isNotNull, lt, sql } from "drizzle-orm";
import { schema, type Executor } from "@livearte/db";
import { AGENTS, type AgentName } from "../ops/agents";

/**
 * The numbers behind the dashboard and the reports. Every figure is a plain query over the
 * records the rest of the system writes, so it can be checked by hand (and is, in the tests).
 * Money is in pence; AI cost is stored in millipence and rounded here.
 */

export interface Period {
  from: Date;
  to: Date;
}

const n = (v: unknown) => Number(v ?? 0);
const pence = (millipence: unknown) => Math.round(n(millipence) / 1000);
const inPeriod = (col: Parameters<typeof gte>[0], p: Period) => and(gte(col, p.from), lt(col, p.to));
const DAYS_PER_MONTH = 365.25 / 12;

/** One-off value of a quote, after line discounts. */
const quoteValueSql = sql<number>`(select coalesce(sum(round(${schema.quoteLines.unitPricePence} * ${schema.quoteLines.quantity} * (10000 - ${schema.quoteLines.discountBp}) / 10000.0)), 0)
  from ${schema.quoteLines} where ${schema.quoteLines.quoteId} = ${schema.quotes.id} and ${schema.quoteLines.kind} = 'one_off')`;

/* ───────────────────────────── Money ───────────────────────────── */

export interface MoneySummary {
  period: Period;
  cashInPence: number;
  /** Stripe test-mode payments in the period: shown apart, never counted as money. */
  testPaymentsPence: number;
  byKind: { deposit: number; final: number; recurring: number };
  refundedPence: number;
  disputedPence: number;
  /** Money received but held: the amount didn't match what was asked for. */
  heldPence: number;
  /** Balances customers will owe: accepted quotes, less what they've paid, for sites not yet live. */
  outstandingPence: number;
  /** Care plans currently active, per month. */
  mrrPence: number;
  costs: { aiPence: number; lettersPence: number; runningPence: number; byAgent: Record<string, number>; byRunningCategory: Record<string, number> };
  profitPence: number;
}

export async function moneySummary(db: Executor, p: Period): Promise<MoneySummary> {
  const pays = await db
    .select({ kind: schema.payments.kind, status: schema.payments.status, livemode: schema.payments.livemode, total: sql<number>`sum(${schema.payments.amountPence})` })
    .from(schema.payments)
    .where(inPeriod(schema.payments.createdAt, p))
    .groupBy(schema.payments.kind, schema.payments.status, schema.payments.livemode);
  const byKind = { deposit: 0, final: 0, recurring: 0 };
  let refunded = 0;
  let disputed = 0;
  let held = 0;
  let testPayments = 0;
  for (const r of pays) {
    if (!r.livemode) {
      if (r.status === "succeeded") testPayments += n(r.total);
      continue;
    }
    if (r.status === "succeeded") byKind[r.kind as keyof typeof byKind] += n(r.total);
    if (r.status === "refunded") refunded += n(r.total);
    if (r.status === "disputed") disputed += n(r.total);
    if (r.status === "pending") held += n(r.total);
  }
  const cashIn = byKind.deposit + byKind.final + byKind.recurring;

  const [outstanding] = await db
    .select({
      total: sql<number>`coalesce(sum(${quoteValueSql} - coalesce((select sum(${schema.payments.amountPence}) from ${schema.payments}
        where ${schema.payments.engagementId} = ${schema.quotes.engagementId} and ${schema.payments.status} = 'succeeded' and ${schema.payments.kind} in ('deposit','final')), 0)), 0)`,
    })
    .from(schema.quotes)
    .innerJoin(schema.projects, eq(schema.projects.engagementId, schema.quotes.engagementId))
    .where(and(eq(schema.quotes.status, "accepted"), sql`${schema.projects.status} not in ('live','aftercare','cancelled')`));

  const [mrr] = await db.select({ total: sql<number>`coalesce(sum(${schema.subscriptions.pricePence}), 0)` }).from(schema.subscriptions).where(eq(schema.subscriptions.status, "active"));

  const ai = await db
    .select({ agent: schema.agentRuns.agent, total: sql<number>`sum(${schema.agentRuns.costMillipence})` })
    .from(schema.agentRuns)
    .where(inPeriod(schema.agentRuns.createdAt, p))
    .groupBy(schema.agentRuns.agent);
  const byAgent: Record<string, number> = {};
  for (const r of ai) byAgent[r.agent] = pence(r.total);
  const aiPence = pence(ai.reduce((s, r) => s + n(r.total), 0));

  const [letters] = await db
    .select({ total: sql<number>`coalesce(sum(${schema.outreachMessages.costPence}), 0)` })
    .from(schema.outreachMessages)
    .where(and(eq(schema.outreachMessages.channel, "letter"), isNotNull(schema.outreachMessages.sentAt), inPeriod(schema.outreachMessages.sentAt, p)));

  const running = await db.select().from(schema.runningCosts).where(eq(schema.runningCosts.active, true));
  const days = (p.to.getTime() - p.from.getTime()) / 86_400_000;
  const byRunningCategory: Record<string, number> = {};
  for (const c of running) byRunningCategory[c.category] = (byRunningCategory[c.category] ?? 0) + Math.round((c.monthlyPence * days) / DAYS_PER_MONTH);
  const runningPence = Object.values(byRunningCategory).reduce((s, v) => s + v, 0);
  const lettersPence = n(letters?.total);

  return {
    period: p,
    cashInPence: cashIn,
    testPaymentsPence: testPayments,
    byKind,
    refundedPence: refunded,
    disputedPence: disputed,
    heldPence: held,
    outstandingPence: Math.max(0, n(outstanding?.total)),
    mrrPence: n(mrr?.total),
    costs: { aiPence, lettersPence, runningPence, byAgent, byRunningCategory },
    profitPence: cashIn - aiPence - lettersPence - runningPence,
  };
}

/** Each project's money: what the customer paid, what its AI cost, and the difference. */
export async function projectProfit(db: Executor) {
  const rows = await db
    .select({
      projectId: schema.projects.id,
      account: schema.accounts.name,
      status: schema.projects.status,
      paid: sql<number>`coalesce((select sum(${schema.payments.amountPence}) from ${schema.payments} where ${schema.payments.engagementId} = ${schema.projects.engagementId} and ${schema.payments.status} = 'succeeded'), 0)`,
      ai: sql<number>`coalesce((select sum(${schema.agentRuns.costMillipence}) from ${schema.agentRuns} where ${schema.agentRuns.projectId} = ${schema.projects.id}), 0)`,
    })
    .from(schema.projects)
    .innerJoin(schema.engagements, eq(schema.engagements.id, schema.projects.engagementId))
    .innerJoin(schema.accounts, eq(schema.accounts.id, schema.engagements.accountId))
    .orderBy(desc(schema.projects.createdAt));
  return rows.map((r) => ({ projectId: r.projectId, account: r.account, status: r.status, paidPence: n(r.paid), aiPence: pence(r.ai), profitPence: n(r.paid) - pence(r.ai) }));
}

/* ───────────────────────────── Today ───────────────────────────── */

export interface TodaySummary {
  since: Date;
  newProspects: number;
  qualified: number;
  outreachSent: { emails: number; letters: number };
  replies: number;
  interested: number;
  quotesSent: number;
  deals: number;
  dealsValuePence: number;
  sitesLive: number;
  cashInPence: number;
  aiSpendPence: number;
  needsYou: {
    approvals: number;
    alerts: { kind: string; summary: string; createdAt: Date }[];
    draftsToReview: number;
    answersToApprove: number;
  };
}

export async function todaySummary(db: Executor, since: Date, now = new Date()): Promise<TodaySummary> {
  const p = { from: since, to: now };
  const count = async (q: Promise<{ c: number }[]>) => n((await q)[0]?.c);
  const c = sql<number>`count(*)`;
  const [deals] = await db
    .select({ c, v: sql<number>`coalesce(sum(${quoteValueSql}), 0)` })
    .from(schema.quotes)
    .where(and(isNotNull(schema.quotes.acceptedAt), inPeriod(schema.quotes.acceptedAt, p)));
  const sent = await db
    .select({ channel: schema.outreachMessages.channel, c })
    .from(schema.outreachMessages)
    .where(and(isNotNull(schema.outreachMessages.sentAt), inPeriod(schema.outreachMessages.sentAt, p)))
    .groupBy(schema.outreachMessages.channel);
  const [cash] = await db
    .select({ v: sql<number>`coalesce(sum(${schema.payments.amountPence}), 0)` })
    .from(schema.payments)
    .where(and(eq(schema.payments.status, "succeeded"), eq(schema.payments.livemode, true), inPeriod(schema.payments.createdAt, p)));
  const [ai] = await db.select({ v: sql<number>`coalesce(sum(${schema.agentRuns.costMillipence}), 0)` }).from(schema.agentRuns).where(inPeriod(schema.agentRuns.createdAt, p));
  const alerts = await db
    .select({ kind: schema.escalations.kind, summary: schema.escalations.summary, createdAt: schema.escalations.createdAt })
    .from(schema.escalations)
    .where(eq(schema.escalations.status, "open"))
    .orderBy(desc(schema.escalations.createdAt))
    .limit(30);
  const realReply = sql`coalesce(${schema.inboundMessages.classification}, '') not in ('auto_reply','bounce')`;
  return {
    since,
    newProspects: await count(db.select({ c }).from(schema.accounts).where(and(eq(schema.accounts.kind, "prospect"), inPeriod(schema.accounts.createdAt, p)))),
    qualified: await count(
      db
        .select({ c })
        .from(schema.auditLog)
        .where(and(eq(schema.auditLog.action, "prospect.status"), sql`${schema.auditLog.data}->>'to' = 'qualified'`, inPeriod(schema.auditLog.at, p))),
    ),
    outreachSent: { emails: n(sent.find((s) => s.channel === "email")?.c), letters: n(sent.find((s) => s.channel === "letter")?.c) },
    replies: await count(db.select({ c }).from(schema.inboundMessages).where(and(realReply, inPeriod(schema.inboundMessages.receivedAt, p)))),
    interested: await count(
      db.select({ c }).from(schema.inboundMessages).where(and(eq(schema.inboundMessages.classification, "interested"), inPeriod(schema.inboundMessages.receivedAt, p))),
    ),
    quotesSent: await count(db.select({ c }).from(schema.quotes).where(and(isNotNull(schema.quotes.sentAt), inPeriod(schema.quotes.sentAt, p)))),
    deals: n(deals?.c),
    dealsValuePence: n(deals?.v),
    sitesLive: await count(db.select({ c }).from(schema.projects).where(and(isNotNull(schema.projects.wentLiveAt), inPeriod(schema.projects.wentLiveAt, p)))),
    cashInPence: n(cash?.v),
    aiSpendPence: pence(ai?.v),
    needsYou: {
      approvals: await count(db.select({ c }).from(schema.approvalRequests).where(eq(schema.approvalRequests.status, "pending"))),
      alerts,
      draftsToReview: await count(
        db
          .select({ c })
          .from(schema.outreachMessages)
          .where(and(eq(schema.outreachMessages.mode, "shadow"), eq(schema.outreachMessages.status, "shadow"), sql`${schema.outreachMessages.review} is null`)),
      ),
      answersToApprove: await count(db.select({ c }).from(schema.outreachReplies).where(eq(schema.outreachReplies.status, "draft"))),
    },
  };
}

/* ───────────────────────────── Pipeline ───────────────────────────── */

const REACHED = ["contacted", "follow_up_1", "follow_up_2", "replied", "interested", "converted", "closed_no_reply", "closed_not_interested", "opted_out", "bounced"];
const REPLIED = ["replied", "interested", "converted", "closed_not_interested"];
const INTERESTED = ["interested", "converted"];

export interface FunnelRow {
  key: string;
  contacted: number;
  replied: number;
  interested: number;
  converted: number;
  /** Basis points, so 1234 = 12.34%. Null below the sample size worth reading. */
  replyRateBp: number | null;
  conversionBp: number | null;
}

const rate = (num: number, den: number, min = 10) => (den >= min ? Math.round((num * 10_000) / den) : null);

function funnel(key: string, statuses: string[]): FunnelRow {
  const contacted = statuses.filter((s) => REACHED.includes(s)).length;
  const replied = statuses.filter((s) => REPLIED.includes(s)).length;
  const interested = statuses.filter((s) => INTERESTED.includes(s)).length;
  const converted = statuses.filter((s) => s === "converted").length;
  return { key, contacted, replied, interested, converted, replyRateBp: rate(replied, contacted), conversionBp: rate(converted, contacted) };
}

/**
 * Where prospects are, and how each group responds: by sector, by channel and by the finding the
 * first message opened with (our message "variant"). Rates are hidden below 10 contacted.
 */
export async function pipelineSummary(db: Executor) {
  const stages = await db
    .select({ status: schema.accounts.prospectStatus, c: sql<number>`count(*)` })
    .from(schema.accounts)
    .where(eq(schema.accounts.kind, "prospect"))
    .groupBy(schema.accounts.prospectStatus);
  const counts: Record<string, number> = {};
  for (const s of stages) counts[s.status] = n(s.c);
  // Customers we found by outreach count as converted.
  const firsts = await db
    .select({ sector: schema.accounts.sector, kind: schema.accounts.kind, status: schema.accounts.prospectStatus, channel: schema.outreachMessages.channel, facts: schema.outreachMessages.factsUsed })
    .from(schema.outreachMessages)
    .innerJoin(schema.accounts, eq(schema.accounts.id, schema.outreachMessages.accountId))
    .where(and(eq(schema.outreachMessages.step, 0), eq(schema.outreachMessages.status, "sent")));
  const rows = firsts.map((r) => ({ ...r, status: r.kind === "customer" ? "converted" : r.status }));
  const group = (keyOf: (r: (typeof rows)[number]) => string) => {
    const m = new Map<string, string[]>();
    for (const r of rows) m.set(keyOf(r), [...(m.get(keyOf(r)) ?? []), r.status]);
    return [...m.entries()].map(([k, v]) => funnel(k, v)).sort((a, b) => b.contacted - a.contacted);
  };
  return {
    counts,
    overall: funnel("all", rows.map((r) => r.status)),
    bySector: group((r) => r.sector ?? "unknown"),
    byChannel: group((r) => r.channel),
    byOpening: group((r) => ((r.facts as string[] | null) ?? [])[0] ?? "none"),
  };
}

/* ───────────────────────────── Agents ───────────────────────────── */

const TASK_PREFIX: Record<string, AgentName> = {
  "strategist.": "strategist",
  "builder.": "builder",
  "qa.": "qa",
  "delivery.": "delivery",
  "bd.": "business_development",
  "sales.": "sales",
  "crm.": "crm",
};
const agentOfTask = (type: string): AgentName | null => Object.entries(TASK_PREFIX).find(([p]) => type.startsWith(p))?.[1] ?? null;

export async function agentsSummary(db: Executor, dayStart: Date, monthStart: Date, now = new Date()) {
  const configs = await db.select().from(schema.agentConfig);
  const spend = async (from: Date) =>
    db
      .select({ agent: schema.agentRuns.agent, c: sql<number>`count(*)`, v: sql<number>`sum(${schema.agentRuns.costMillipence})`, last: sql<Date>`max(${schema.agentRuns.createdAt})` })
      .from(schema.agentRuns)
      .where(gte(schema.agentRuns.createdAt, from))
      .groupBy(schema.agentRuns.agent);
  const today = await spend(dayStart);
  const month = await spend(monthStart);
  const lastEver = await db.select({ agent: schema.agentRuns.agent, last: sql<Date>`max(${schema.agentRuns.createdAt})` }).from(schema.agentRuns).groupBy(schema.agentRuns.agent);
  const weekAgo = new Date(now.getTime() - 7 * 86_400_000);
  const tasks = await db
    .select({ type: schema.tasks.type, status: schema.tasks.status, lastError: schema.tasks.lastError, updatedAt: schema.tasks.updatedAt, entityId: schema.tasks.entityId })
    .from(schema.tasks)
    .where(and(gte(schema.tasks.updatedAt, weekAgo), inArray(schema.tasks.status, ["running", "succeeded", "dead_letter", "queued"])))
    .orderBy(desc(schema.tasks.updatedAt))
    .limit(2000);
  return AGENTS.map((agent) => {
    const cfg = configs.find((c) => c.agent === agent);
    const mine = tasks.filter((t) => agentOfTask(t.type) === agent);
    const t = today.find((r) => r.agent === agent);
    const m = month.find((r) => r.agent === agent);
    const last = lastEver.find((r) => r.agent === agent)?.last;
    return {
      agent,
      enabled: cfg?.enabled ?? false,
      pausedReason: cfg?.pausedReason ?? null,
      model: cfg?.model ?? null,
      dailyCapPence: cfg?.dailyCapPence ?? 0,
      runsToday: n(t?.c),
      spentTodayPence: pence(t?.v),
      spentMonthPence: pence(m?.v),
      lastRunAt: last ? new Date(last) : null,
      running: mine.filter((x) => x.status === "running").map((x) => x.type),
      queued: mine.filter((x) => x.status === "queued").length,
      succeeded7d: mine.filter((x) => x.status === "succeeded").length,
      failed7d: mine.filter((x) => x.status === "dead_letter").length,
      recentErrors: mine.filter((x) => x.lastError).slice(0, 5).map((x) => ({ type: x.type, error: x.lastError!, at: x.updatedAt })),
    };
  });
}

/* ───────────────────────────── Projects ───────────────────────────── */

export async function projectsOverview(db: Executor) {
  const rows = await db
    .select({ project: schema.projects, account: schema.accounts.name, accountId: schema.accounts.id })
    .from(schema.projects)
    .innerJoin(schema.engagements, eq(schema.engagements.id, schema.projects.engagementId))
    .innerJoin(schema.accounts, eq(schema.accounts.id, schema.engagements.accountId))
    .orderBy(desc(schema.projects.statusChangedAt));
  const ids = rows.map((r) => r.project.id);
  if (!ids.length) return [];
  const qa = await db
    .select({ projectId: schema.builds.projectId, verdict: schema.qaRuns.verdict, blockers: schema.qaRuns.blockers, failures: schema.qaRuns.standardFailures, at: schema.qaRuns.createdAt })
    .from(schema.qaRuns)
    .innerJoin(schema.builds, eq(schema.builds.id, schema.qaRuns.buildId))
    .where(inArray(schema.builds.projectId, ids))
    .orderBy(desc(schema.qaRuns.createdAt));
  const previews = await db
    .select({ projectId: schema.builds.projectId, url: schema.builds.previewUrl })
    .from(schema.builds)
    .where(and(inArray(schema.builds.projectId, ids), isNotNull(schema.builds.previewUrl)))
    .orderBy(desc(schema.builds.createdAt));
  const profit = new Map((await projectProfit(db)).map((p) => [p.projectId, p]));
  return rows.map((r) => ({
    ...r.project,
    account: r.account,
    accountId: r.accountId,
    lastQa: qa.find((q) => q.projectId === r.project.id) ?? null,
    previewUrl: previews.find((b) => b.projectId === r.project.id)?.url ?? null,
    paidPence: profit.get(r.project.id)?.paidPence ?? 0,
    aiPence: profit.get(r.project.id)?.aiPence ?? 0,
  }));
}

/** Everything about one project for its page. */
export async function projectDetail(db: Executor, projectId: string) {
  const [row] = await db
    .select({ project: schema.projects, account: schema.accounts, engagement: schema.engagements })
    .from(schema.projects)
    .innerJoin(schema.engagements, eq(schema.engagements.id, schema.projects.engagementId))
    .innerJoin(schema.accounts, eq(schema.accounts.id, schema.engagements.accountId))
    .where(eq(schema.projects.id, projectId));
  if (!row) return null;
  const quotes = await db.select({ q: schema.quotes, value: quoteValueSql }).from(schema.quotes).where(eq(schema.quotes.engagementId, row.engagement.id)).orderBy(desc(schema.quotes.createdAt));
  const payments = await db.select().from(schema.payments).where(eq(schema.payments.engagementId, row.engagement.id)).orderBy(asc(schema.payments.createdAt));
  const requirements = await db.select().from(schema.requirements).where(eq(schema.requirements.projectId, projectId)).orderBy(desc(schema.requirements.version)).limit(1);
  const brief = await db.select().from(schema.briefs).where(eq(schema.briefs.projectId, projectId)).orderBy(desc(schema.briefs.version)).limit(1);
  const builds = await db.select().from(schema.builds).where(eq(schema.builds.projectId, projectId)).orderBy(desc(schema.builds.attempt));
  const qa = builds.length
    ? await db.select().from(schema.qaRuns).where(inArray(schema.qaRuns.buildId, builds.map((b) => b.id))).orderBy(desc(schema.qaRuns.createdAt))
    : [];
  const revisions = await db.select().from(schema.revisionRequests).where(eq(schema.revisionRequests.projectId, projectId)).orderBy(desc(schema.revisionRequests.createdAt));
  const tickets = await db.select().from(schema.supportTickets).where(eq(schema.supportTickets.projectId, projectId)).orderBy(desc(schema.supportTickets.createdAt));
  const [ai] = await db
    .select({ v: sql<number>`coalesce(sum(${schema.agentRuns.costMillipence}), 0)`, c: sql<number>`count(*)` })
    .from(schema.agentRuns)
    .where(eq(schema.agentRuns.projectId, projectId));
  const stopped = await db
    .select()
    .from(schema.tasks)
    .where(and(eq(schema.tasks.entityId, projectId), eq(schema.tasks.status, "dead_letter")))
    .orderBy(desc(schema.tasks.updatedAt));
  const history = await db
    .select()
    .from(schema.auditLog)
    .where(and(eq(schema.auditLog.entityType, "project"), eq(schema.auditLog.entityId, projectId)))
    .orderBy(desc(schema.auditLog.at))
    .limit(50);
  return {
    ...row,
    quotes: quotes.map((q) => ({ ...q.q, valuePence: n(q.value) })),
    payments,
    requirements: requirements[0] ?? null,
    brief: brief[0] ?? null,
    builds,
    qa,
    revisions,
    tickets,
    ai: { spentPence: pence(ai?.v), runs: n(ai?.c) },
    stopped,
    history,
  };
}

/* ───────────────────────────── Unit economics ───────────────────────────── */

export async function unitEconomics(db: Executor, p: Period) {
  const [sellingAi] = await db
    .select({ v: sql<number>`coalesce(sum(${schema.agentRuns.costMillipence}), 0)` })
    .from(schema.agentRuns)
    .where(and(sql`${schema.agentRuns.projectId} is null`, inPeriod(schema.agentRuns.createdAt, p)));
  const [letters] = await db
    .select({ v: sql<number>`coalesce(sum(${schema.outreachMessages.costPence}), 0)` })
    .from(schema.outreachMessages)
    .where(and(isNotNull(schema.outreachMessages.sentAt), inPeriod(schema.outreachMessages.sentAt, p)));
  const sellingPence = pence(sellingAi?.v) + n(letters?.v);
  const [qualified] = await db
    .select({ c: sql<number>`count(*)` })
    .from(schema.auditLog)
    .where(and(eq(schema.auditLog.action, "prospect.status"), sql`${schema.auditLog.data}->>'to' = 'qualified'`, inPeriod(schema.auditLog.at, p)));
  const [won] = await db
    .select({ c: sql<number>`count(*)`, v: sql<number>`coalesce(sum(${quoteValueSql}), 0)` })
    .from(schema.quotes)
    .where(and(isNotNull(schema.quotes.acceptedAt), inPeriod(schema.quotes.acceptedAt, p)));
  const [contacted] = await db
    .select({ c: sql<number>`count(distinct ${schema.outreachMessages.accountId})` })
    .from(schema.outreachMessages)
    .where(and(eq(schema.outreachMessages.step, 0), isNotNull(schema.outreachMessages.sentAt), inPeriod(schema.outreachMessages.sentAt, p)));
  const [plans] = await db
    .select({ started: sql<number>`count(*)`, active: sql<number>`count(*) filter (where ${schema.subscriptions.status} = 'active')` })
    .from(schema.subscriptions);
  const wins = n(won?.c);
  return {
    sellingCostPence: sellingPence,
    qualifiedLeads: n(qualified?.c),
    costPerLeadPence: n(qualified?.c) ? Math.round(sellingPence / n(qualified?.c)) : null,
    newCustomers: wins,
    costPerCustomerPence: wins ? Math.round(sellingPence / wins) : null,
    contacted: n(contacted?.c),
    averageProjectValuePence: wins ? Math.round(n(won?.v) / wins) : null,
    carePlans: { started: n(plans?.started), active: n(plans?.active), retentionBp: n(plans?.started) ? Math.round((n(plans?.active) * 10_000) / n(plans?.started)) : null },
  };
}

/* ───────────────────────────── Packages (offers) ───────────────────────────── */

/** How each package sells: quoted, accepted, and the acceptance rate. */
export async function offerPerformance(db: Executor, p: Period) {
  const rows = await db
    .select({
      code: schema.quotes.packageCode,
      quoted: sql<number>`count(*) filter (where ${schema.quotes.sentAt} is not null)`,
      accepted: sql<number>`count(*) filter (where ${schema.quotes.acceptedAt} is not null)`,
    })
    .from(schema.quotes)
    .where(inPeriod(schema.quotes.createdAt, p))
    .groupBy(schema.quotes.packageCode);
  return rows.map((r) => ({ code: r.code ?? "custom", quoted: n(r.quoted), accepted: n(r.accepted), acceptanceBp: rate(n(r.accepted), n(r.quoted), 3) }));
}
