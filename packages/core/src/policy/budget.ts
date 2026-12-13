/**
 * AI spend: price table and caps. Prices are USD per million tokens (Anthropic list
 * prices, Dec 2026); costs are stored in millipence (1/1000 of a penny).
 */

export interface ModelPrice {
  inputUsdPerMTok: number;
  outputUsdPerMTok: number;
  cacheReadUsdPerMTok: number;
  cacheWriteUsdPerMTok: number;
}

export const MODEL_PRICES: Record<string, ModelPrice> = {
  "claude-opus-5-5": { inputUsdPerMTok: 4, outputUsdPerMTok: 20, cacheReadUsdPerMTok: 0.2, cacheWriteUsdPerMTok: 5 },
  "claude-sonnet-5-5": { inputUsdPerMTok: 2, outputUsdPerMTok: 10, cacheReadUsdPerMTok: 0.1, cacheWriteUsdPerMTok: 2.5 },
  "claude-haiku-5-5": { inputUsdPerMTok: 0.1, outputUsdPerMTok: 0.5, cacheReadUsdPerMTok: 0.01, cacheWriteUsdPerMTok: 0.125 },
};

/** Managed Agents session runtime. */
export const SESSION_USD_PER_HOUR = 0.08;

export interface Usage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
  runtimeSeconds?: number;
}

export function costMillipence(model: string, usage: Usage, gbpPerUsd: number): number {
  const p = MODEL_PRICES[model];
  if (!p) throw new Error(`No price configured for model ${model}`);
  const usd =
    (usage.inputTokens * p.inputUsdPerMTok +
      usage.outputTokens * p.outputUsdPerMTok +
      (usage.cacheReadTokens ?? 0) * p.cacheReadUsdPerMTok +
      (usage.cacheWriteTokens ?? 0) * p.cacheWriteUsdPerMTok) /
      1_000_000 +
    ((usage.runtimeSeconds ?? 0) / 3600) * SESSION_USD_PER_HOUR;
  // £ → pence (×100) → millipence (×1000)
  return Math.ceil(usd * gbpPerUsd * 100 * 1000);
}

export type BudgetDecision = { ok: true } | { ok: false; scope: "agent_daily" | "global_monthly"; spentPence: number; capPence: number };

export function evaluateBudget(input: {
  agentSpentTodayMillipence: number;
  agentDailyCapPence: number;
  globalSpentMonthMillipence: number;
  globalMonthlyCapPence: number;
}): BudgetDecision {
  const agentPence = input.agentSpentTodayMillipence / 1000;
  if (agentPence >= input.agentDailyCapPence) {
    return { ok: false, scope: "agent_daily", spentPence: agentPence, capPence: input.agentDailyCapPence };
  }
  const globalPence = input.globalSpentMonthMillipence / 1000;
  if (globalPence >= input.globalMonthlyCapPence) {
    return { ok: false, scope: "global_monthly", spentPence: globalPence, capPence: input.globalMonthlyCapPence };
  }
  return { ok: true };
}
