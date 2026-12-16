import { and, eq, gte, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { schema, type Executor } from "@livearte/db";
import { PolicyError } from "../errors";
import { costMillipence, evaluateBudget, fundedAiCapPence, projectAiCapPence, type Usage } from "../policy/budget";
import { audit } from "./audit";
import { raiseEscalation } from "./escalations";
import { loadSettings } from "./settings";
import { MAX_TEST_ALLOWANCE_PENCE } from "../policy/gate";

export const AGENTS = [
  "business_development",
  "sales",
  "crm",
  "strategist",
  "builder",
  "qa",
  "delivery",
] as const;
export type AgentName = (typeof AGENTS)[number];

/**
 * Starting configuration, written once; the owner edits it from the dashboard.
 * Owner decision 13 Dec 2026: the cheapest model that still passes QA. Every agent starts on
 * Sonnet 5.5 (half Opus 5.5's price); the M3 exit test measures whether that holds.
 */
export const DEFAULT_MODEL = "claude-sonnet-5-5";
export const DEFAULT_AGENT_CONFIG: Record<AgentName, { model: string; dailyCapPence: number; perRunTokenBudget: number }> = {
  business_development: { model: DEFAULT_MODEL, dailyCapPence: 500, perRunTokenBudget: 60_000 },
  sales: { model: DEFAULT_MODEL, dailyCapPence: 400, perRunTokenBudget: 40_000 },
  crm: { model: DEFAULT_MODEL, dailyCapPence: 300, perRunTokenBudget: 40_000 },
  strategist: { model: DEFAULT_MODEL, dailyCapPence: 500, perRunTokenBudget: 200_000 },
  builder: { model: DEFAULT_MODEL, dailyCapPence: 4000, perRunTokenBudget: 2_000_000 },
  qa: { model: DEFAULT_MODEL, dailyCapPence: 500, perRunTokenBudget: 120_000 },
  delivery: { model: DEFAULT_MODEL, dailyCapPence: 200, perRunTokenBudget: 40_000 },
};

export async function seedAgentConfig(db: Executor): Promise<void> {
  for (const agent of AGENTS) {
    await db
      .insert(schema.agentConfig)
      .values({ agent, ...DEFAULT_AGENT_CONFIG[agent] })
      .onConflictDoNothing({ target: schema.agentConfig.agent });
  }
}

/** Spend since the start of the current UK day or month (caps reset at UK midnight). */
async function sumCost(db: Executor, period: "day" | "month", now: Date, agent?: string): Promise<number> {
  const since = sql`(date_trunc(${period}, (${now.toISOString()}::timestamptz) at time zone 'Europe/London') at time zone 'Europe/London')`;
  const inPeriod = gte(schema.agentRuns.createdAt, since as never);
  const rows = await db
    .select({ total: sql<string>`coalesce(sum(${schema.agentRuns.costMillipence}), 0)` })
    .from(schema.agentRuns)
    .where(agent ? and(eq(schema.agentRuns.agent, agent), inPeriod) : inPeriod);
  return Number(rows[0]?.total ?? 0);
}

const SUCCEEDED = eq(schema.payments.status, "succeeded");

/**
 * Test run or live. The business is live from its first live-mode Stripe payment. Before that,
 * Stripe test payments let the whole journey run, and AI is paid from the owner's test
 * allowance (at most £15). From then on only live money counts, the allowance is gone for good,
 * and spend from the test run doesn't count against real customers' money.
 */
export async function fundingPhase(db: Executor): Promise<{ liveSince: Date | null; testAllowancePence: number }> {
  const [first] = await db
    .select({ at: sql<string | null>`min(${schema.payments.createdAt})` })
    .from(schema.payments)
    .where(eq(schema.payments.livemode, true));
  const settings = await loadSettings(db);
  const liveSince = first?.at ? new Date(first.at) : null;
  return { liveSince, testAllowancePence: liveSince ? 0 : Math.min(settings.testAllowancePence, MAX_TEST_ALLOWANCE_PENCE) };
}

/** AI spend in millipence: for one project, or overall since going live (all of it before). */
async function sumAllTime(db: Executor, projectId?: string, since?: Date | null): Promise<number> {
  const rows = await db
    .select({ total: sql<string>`coalesce(sum(${schema.agentRuns.costMillipence}), 0)` })
    .from(schema.agentRuns)
    .where(and(projectId ? eq(schema.agentRuns.projectId, projectId) : undefined, since ? gte(schema.agentRuns.createdAt, since) : undefined));
  return Number(rows[0]?.total ?? 0);
}

/** Real customer money that has cleared (test-mode, refunded and disputed payments don't count). */
async function clearedRevenuePence(db: Executor): Promise<number> {
  const rows = await db
    .select({ total: sql<string>`coalesce(sum(${schema.payments.amountPence}), 0)` })
    .from(schema.payments)
    .where(and(SUCCEEDED, eq(schema.payments.livemode, true)));
  return Number(rows[0]?.total ?? 0);
}

/** What a project's customer paid. Test payments count only during the test run. */
async function projectPaidPence(db: Executor, projectId: string, live: boolean): Promise<number> {
  const rows = await db
    .select({ total: sql<string>`coalesce(sum(${schema.payments.amountPence}), 0)` })
    .from(schema.payments)
    .innerJoin(schema.projects, eq(schema.projects.engagementId, schema.payments.engagementId))
    .where(and(eq(schema.projects.id, projectId), SUCCEEDED, live ? eq(schema.payments.livemode, true) : undefined));
  return Number(rows[0]?.total ?? 0);
}

/** Everything AI may spend overall: a share of real money, any owner seed, and the test allowance. */
async function overallFundedCapPence(db: Executor, phase: { testAllowancePence: number }): Promise<number> {
  const settings = await loadSettings(db);
  return fundedAiCapPence(await clearedRevenuePence(db), settings.aiRevenueShareBp, settings.aiSeedPence) + phase.testAllowancePence;
}

/**
 * The selling pot: a share of all cleared customer money (5% by default, plus any owner seed),
 * spent on prospecting and outreach AI (runs with no project) and on posted letters.
 */
export async function salesPot(db: Executor): Promise<{ capPence: number; spentPence: number; remainingPence: number }> {
  const settings = await loadSettings(db);
  const phase = await fundingPhase(db);
  const capPence = fundedAiCapPence(await clearedRevenuePence(db), settings.salesPotShareBp, settings.aiSeedPence) + phase.testAllowancePence;
  const [ai] = await db
    .select({ total: sql<string>`coalesce(sum(${schema.agentRuns.costMillipence}), 0)` })
    .from(schema.agentRuns)
    .where(and(isNull(schema.agentRuns.projectId), phase.liveSince ? gte(schema.agentRuns.createdAt, phase.liveSince) : undefined));
  const [letters] = await db
    .select({ total: sql<string>`coalesce(sum(${schema.outreachMessages.costPence}), 0)` })
    .from(schema.outreachMessages)
    .where(and(eq(schema.outreachMessages.channel, "letter"), phase.liveSince ? gte(schema.outreachMessages.createdAt, phase.liveSince) : undefined));
  const spentPence = Number(ai?.total ?? 0) / 1000 + Number(letters?.total ?? 0);
  return { capPence, spentPence, remainingPence: Math.max(0, capPence - spentPence) };
}

/** What a project's customer has paid for AI, and how much of it is left. */
export async function projectAiBudget(db: Executor, projectId: string): Promise<{ capPence: number; spentPence: number; remainingPence: number }> {
  const settings = await loadSettings(db);
  const phase = await fundingPhase(db);
  const capPence = projectAiCapPence(await projectPaidPence(db, projectId, Boolean(phase.liveSince)), settings.projectAiShareBp, settings.projectAiCeilingPence);
  const spentPence = (await sumAllTime(db, projectId)) / 1000;
  return { capPence, spentPence, remainingPence: Math.max(0, capPence - spentPence) };
}

/**
 * The most an agent may spend right now, in pence: the tightest of its daily cap, the monthly
 * cap, what customer money has funded, and (for project work) that project's own allowance.
 */
export async function agentHeadroomPence(db: Executor, agent: AgentName, opts: { projectId?: string; now?: Date } = {}): Promise<number> {
  const now = opts.now ?? new Date();
  const [cfg] = await db.select().from(schema.agentConfig).where(eq(schema.agentConfig.agent, agent));
  if (!cfg) return 0;
  const settings = await loadSettings(db);
  const limits = [
    cfg.dailyCapPence - (await sumCost(db, "day", now, agent)) / 1000,
    settings.monthlyAiCapPence - (await sumCost(db, "month", now)) / 1000,
    await (async () => {
      const phase = await fundingPhase(db);
      return (await overallFundedCapPence(db, phase)) - (await sumAllTime(db, undefined, phase.liveSince)) / 1000;
    })(),
  ];
  limits.push(opts.projectId ? (await projectAiBudget(db, opts.projectId)).remainingPence : (await salesPot(db)).remainingPence);
  return Math.max(0, Math.min(...limits));
}

/**
 * Call before every agent run. Throws if the agent is paused or any spend limit is hit.
 * - Daily or monthly cap: the agent is paused and the owner told.
 * - Not yet funded by customer money: refused (agents must sell before they spend).
 * - The project's own allowance used up: refused, and the owner told about that project.
 * Pass the pool, not a transaction: the pause must persist even though this throws.
 * Returns the agent's configuration (its model is the owner's choice, set in the dashboard).
 */
export async function assertAgentMayRun(
  db: Executor,
  agent: AgentName,
  opts: { projectId?: string; now?: Date } = {},
): Promise<{ model: string }> {
  const now = opts.now ?? new Date();
  const [cfg] = await db.select().from(schema.agentConfig).where(eq(schema.agentConfig.agent, agent));
  if (!cfg) throw new PolicyError("AGENT_PAUSED", `Agent ${agent} is not configured`);
  if (!cfg.enabled) throw new PolicyError("AGENT_PAUSED", `Agent ${agent} is paused: ${cfg.pausedReason ?? "by owner"}`);

  const settings = await loadSettings(db);
  const phase = await fundingPhase(db);
  const project = opts.projectId ? await projectAiBudget(db, opts.projectId) : undefined;
  const pot = opts.projectId ? undefined : await salesPot(db);
  const decision = evaluateBudget({
    agentSpentTodayMillipence: await sumCost(db, "day", now, agent),
    agentDailyCapPence: cfg.dailyCapPence,
    globalSpentMonthMillipence: await sumCost(db, "month", now),
    globalMonthlyCapPence: settings.monthlyAiCapPence,
    allTimeSpentMillipence: await sumAllTime(db, undefined, phase.liveSince),
    fundedCapPence: await overallFundedCapPence(db, phase),
    project: project && { spentMillipence: project.spentPence * 1000, capPence: project.capPence },
    salesPot: pot && { spentPence: pot.spentPence, capPence: pot.capPence },
  });
  if (decision.ok) return { model: cfg.model };

  const pounds = (p: number) => `£${(p / 100).toFixed(2)}`;
  if (decision.scope === "revenue_funded") {
    await raiseEscalation(db, {
      kind: "ai_unfunded",
      summary: `AI spend has reached what customer payments fund (${pounds(decision.capPence)}). Agents wait for the next cleared payment.`,
      dedupeKey: "ai_unfunded",
    });
    throw new PolicyError("UNFUNDED", `Agent ${agent}: AI spend is only allowed from customer payments, and ${pounds(decision.capPence)} is used up`);
  }
  if (decision.scope === "sales_pot") {
    await raiseEscalation(db, {
      kind: "sales_pot_empty",
      summary: `Selling has used its share of customer payments (${pounds(decision.capPence)}). Drafting and letters wait for the next cleared payment.`,
      dedupeKey: "sales_pot_empty",
    });
    throw new PolicyError("UNFUNDED", `Agent ${agent}: selling is paid from a share of customer payments, and ${pounds(decision.capPence)} is used up`);
  }
  if (decision.scope === "project") {
    await raiseEscalation(db, {
      kind: "project_ai_budget",
      summary: `Project used its AI allowance of ${pounds(decision.capPence)} (a share of what the customer paid)`,
      dedupeKey: `project:${opts.projectId}:ai_budget`,
      entityType: "project",
      entityId: opts.projectId,
    });
    throw new PolicyError("BUDGET_EXCEEDED", `Agent ${agent}: this project's AI allowance of ${pounds(decision.capPence)} is used up`);
  }
  const reason =
    decision.scope === "agent_daily" ? `daily cap of ${pounds(decision.capPence)} reached` : `monthly AI cap of ${pounds(decision.capPence)} reached`;
  await pauseAgent(db, agent, reason, "system:budget");
  throw new PolicyError("BUDGET_EXCEEDED", `Agent ${agent}: ${reason}`);
}

export async function pauseAgent(db: Executor, agent: AgentName, reason: string, actor: string): Promise<void> {
  await db
    .update(schema.agentConfig)
    .set({ enabled: false, pausedReason: reason, updatedAt: new Date() })
    .where(eq(schema.agentConfig.agent, agent));
  await audit(db, { actor, action: "agent.paused", data: { agent, reason } });
  await raiseEscalation(db, {
    kind: "agent_paused",
    summary: `${agent} paused: ${reason}`,
    dedupeKey: `agent_paused:${agent}`,
  });
}

export async function resumeAgent(db: Executor, agent: AgentName, actor: string): Promise<void> {
  await db
    .update(schema.agentConfig)
    .set({ enabled: true, pausedReason: null, updatedAt: new Date() })
    .where(eq(schema.agentConfig.agent, agent));
  await audit(db, { actor, action: "agent.resumed", data: { agent } });
  await db
    .update(schema.escalations)
    .set({ status: "resolved", resolvedAt: new Date() })
    .where(and(eq(schema.escalations.dedupeKey, `agent_paused:${agent}`), eq(schema.escalations.status, "open")));
}

/**
 * Builder sessions that finished (or failed, or were abandoned) but were never charged, e.g. when
 * recording the run itself failed. Runs saved before sessions were linked are matched to the
 * build they ran during. The Builder's budget only works if every session is counted.
 */
export async function unchargedBuildSessions(db: Executor, now = new Date()): Promise<{ sessionId: string; projectId: string }[]> {
  const since = new Date(now.getTime() - 30 * 86_400_000);
  const builds = await db
    .select({ sessionId: schema.builds.sessionId, projectId: schema.builds.projectId, status: schema.builds.status, createdAt: schema.builds.createdAt })
    .from(schema.builds)
    .where(and(isNotNull(schema.builds.sessionId), gte(schema.builds.createdAt, since)));
  if (builds.length === 0) return [];
  const runs = await db
    .select({ sessionId: schema.agentRuns.sessionId, projectId: schema.agentRuns.projectId, createdAt: schema.agentRuns.createdAt })
    .from(schema.agentRuns)
    .where(and(eq(schema.agentRuns.agent, "builder"), gte(schema.agentRuns.createdAt, since), inArray(schema.agentRuns.projectId, [...new Set(builds.map((b) => b.projectId))])));
  const charged = new Set(runs.flatMap((r) => (r.sessionId ? [r.sessionId] : [])));
  for (const r of runs.filter((x) => !x.sessionId)) {
    const during = builds
      .filter((b) => b.projectId === r.projectId && b.createdAt <= r.createdAt)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
    if (during) charged.add(during.sessionId!);
  }
  return builds
    .filter((b) => b.status !== "running" && !charged.has(b.sessionId!))
    .map((b) => ({ sessionId: b.sessionId!, projectId: b.projectId }));
}

/** Record one model call or session, priced at today's rates. Returns its cost in millipence. */
export async function recordAgentRun(
  db: Executor,
  run: { agent: AgentName; model: string; usage: Usage; outcome: string; taskId?: string; projectId?: string; sessionId?: string },
): Promise<number> {
  const settings = await loadSettings(db);
  const cost = costMillipence(run.model, run.usage, settings.gbpPerUsd);
  await db.insert(schema.agentRuns).values({
    agent: run.agent,
    taskId: run.taskId ?? null,
    projectId: run.projectId ?? null,
    model: run.model,
    // The columns hold whole numbers; session run time comes back fractional (e.g. 551.176s).
    inputTokens: Math.round(run.usage.inputTokens),
    outputTokens: Math.round(run.usage.outputTokens),
    cacheReadTokens: Math.round(run.usage.cacheReadTokens ?? 0),
    cacheWriteTokens: Math.round(run.usage.cacheWriteTokens ?? 0),
    runtimeSeconds: Math.ceil(run.usage.runtimeSeconds ?? 0),
    costMillipence: cost,
    outcome: run.outcome,
    sessionId: run.sessionId ?? null,
  })
    // A session is charged once: the Builder and the catch-up sweep can't both record it.
    .onConflictDoNothing({ target: schema.agentRuns.sessionId });
  return cost;
}
