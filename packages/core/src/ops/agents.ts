import { and, eq, gte, sql } from "drizzle-orm";
import { schema, type Executor } from "@livearte/db";
import { PolicyError } from "../errors";
import { costMillipence, evaluateBudget, type Usage } from "../policy/budget";
import { audit } from "./audit";
import { raiseEscalation } from "./escalations";
import { loadSettings } from "./settings";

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

/** Starting configuration, written once; the owner edits it from the dashboard. */
export const DEFAULT_AGENT_CONFIG: Record<AgentName, { model: string; dailyCapPence: number; perRunTokenBudget: number }> = {
  business_development: { model: "claude-opus-5-5", dailyCapPence: 500, perRunTokenBudget: 60_000 },
  sales: { model: "claude-opus-5-5", dailyCapPence: 400, perRunTokenBudget: 40_000 },
  crm: { model: "claude-opus-5-5", dailyCapPence: 300, perRunTokenBudget: 40_000 },
  strategist: { model: "claude-opus-5-5", dailyCapPence: 500, perRunTokenBudget: 200_000 },
  builder: { model: "claude-opus-5-5", dailyCapPence: 4000, perRunTokenBudget: 2_000_000 },
  qa: { model: "claude-opus-5-5", dailyCapPence: 500, perRunTokenBudget: 120_000 },
  delivery: { model: "claude-opus-5-5", dailyCapPence: 200, perRunTokenBudget: 40_000 },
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

/** How much of an agent's daily cap is left, in pence (never negative). */
export async function agentHeadroomPence(db: Executor, agent: AgentName, now = new Date()): Promise<number> {
  const [cfg] = await db.select().from(schema.agentConfig).where(eq(schema.agentConfig.agent, agent));
  if (!cfg) return 0;
  return Math.max(0, cfg.dailyCapPence - (await sumCost(db, "day", now, agent)) / 1000);
}

/**
 * Call before every agent run. Throws if the agent is paused or a spend cap is hit;
 * hitting a cap pauses the agent and tells the owner.
 * Pass the pool, not a transaction: the pause must persist even though this throws.
 */
export async function assertAgentMayRun(db: Executor, agent: AgentName, now = new Date()): Promise<void> {
  const [cfg] = await db.select().from(schema.agentConfig).where(eq(schema.agentConfig.agent, agent));
  if (!cfg) throw new PolicyError("AGENT_PAUSED", `Agent ${agent} is not configured`);
  if (!cfg.enabled) throw new PolicyError("AGENT_PAUSED", `Agent ${agent} is paused: ${cfg.pausedReason ?? "by owner"}`);

  const settings = await loadSettings(db);
  const decision = evaluateBudget({
    agentSpentTodayMillipence: await sumCost(db, "day", now, agent),
    agentDailyCapPence: cfg.dailyCapPence,
    globalSpentMonthMillipence: await sumCost(db, "month", now),
    globalMonthlyCapPence: settings.monthlyAiCapPence,
  });
  if (decision.ok) return;

  const reason =
    decision.scope === "agent_daily"
      ? `daily cap of £${(decision.capPence / 100).toFixed(2)} reached`
      : `monthly AI cap of £${(decision.capPence / 100).toFixed(2)} reached`;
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
}

/** Record one model call or session, priced at today's rates. Returns its cost in millipence. */
export async function recordAgentRun(
  db: Executor,
  run: { agent: AgentName; model: string; usage: Usage; outcome: string; taskId?: string },
): Promise<number> {
  const settings = await loadSettings(db);
  const cost = costMillipence(run.model, run.usage, settings.gbpPerUsd);
  await db.insert(schema.agentRuns).values({
    agent: run.agent,
    taskId: run.taskId ?? null,
    model: run.model,
    inputTokens: run.usage.inputTokens,
    outputTokens: run.usage.outputTokens,
    cacheReadTokens: run.usage.cacheReadTokens ?? 0,
    cacheWriteTokens: run.usage.cacheWriteTokens ?? 0,
    runtimeSeconds: run.usage.runtimeSeconds ?? 0,
    costMillipence: cost,
    outcome: run.outcome,
  });
  return cost;
}
