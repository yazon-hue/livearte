import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";
import type { Db } from "@livearte/db";
import { assertAgentMayRun, MODEL_PRICES, recordAgentRun, type AgentName, type Usage } from "@livearte/core";

/** A required credential isn't configured. The worker turns this into an owner escalation, never a silent fallback. */
export class MissingCredentialError extends Error {
  constructor(readonly variable: string, purpose: string) {
    super(`${variable} is not set: needed for ${purpose}`);
    this.name = "MissingCredentialError";
  }
}

/** The model declined, ran out of room, or returned something that doesn't fit the schema. */
export class AgentOutputError extends Error {
  constructor(message: string, readonly stopReason?: string | null) {
    super(message);
    this.name = "AgentOutputError";
  }
}

let client: Anthropic | undefined;
/** The Anthropic client, built from ANTHROPIC_API_KEY (a Railway secret; never in code or the browser). */
export function anthropic(): Anthropic {
  if (!process.env.ANTHROPIC_API_KEY) throw new MissingCredentialError("ANTHROPIC_API_KEY", "every Claude-powered agent");
  client ??= new Anthropic();
  return client;
}

export type Content = Anthropic.Beta.BetaContentBlockParam[];
export type Turn = Anthropic.Beta.BetaMessageParam;

export interface StructuredRequest<S extends z.ZodType> {
  agent: AgentName;
  taskId?: string;
  /** The project the call is for: its cost counts against that project's allowance. */
  projectId?: string;
  /** Stable text (instructions, the skill): cached across calls. */
  system: string;
  messages: Turn[];
  schema: S;
  effort: "low" | "medium" | "high" | "xhigh" | "max";
  maxTokens: number;
}

export interface StructuredResult<T> {
  output: T;
  usage: Usage;
  /** The assistant turn, to append when continuing the conversation. */
  assistant: Turn;
}

/** How agents call a model. Production uses Claude; tests pass a scripted double. */
export type ModelCaller = <S extends z.ZodType>(req: StructuredRequest<S>) => Promise<StructuredResult<z.infer<S>>>;

/**
 * Call Claude for a schema-shaped answer. Streams (long outputs), caches the system prompt,
 * and falls back server-side to another model if this one declines. Every call is priced
 * and recorded against the agent's budget, including failed ones.
 */
export function claudeCaller(db: Db): ModelCaller {
  return async (req) => {
    // Refuses unless customer payments fund the spend; returns the owner-chosen model.
    const { model } = await assertAgentMayRun(db, req.agent, { projectId: req.projectId });
    const stream = anthropic().beta.messages.stream({
      model,
      max_tokens: req.maxTokens,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: [{ type: "text", text: req.system, cache_control: { type: "ephemeral" } }],
      messages: req.messages,
      output_config: { effort: req.effort, format: betaZodOutputFormat(req.schema) },
    });
    const msg = await stream.finalMessage();
    const usage: Usage = {
      inputTokens: msg.usage.input_tokens,
      outputTokens: msg.usage.output_tokens,
      cacheReadTokens: msg.usage.cache_read_input_tokens ?? 0,
      cacheWriteTokens: msg.usage.cache_creation_input_tokens ?? 0,
    };
    const ok = msg.stop_reason === "end_turn" && msg.parsed_output != null;
    // A server-side fallback may have answered on another model: price what actually ran.
    await recordAgentRun(db, { agent: req.agent, model: MODEL_PRICES[msg.model] ? msg.model : model, usage, outcome: ok ? "ok" : `stop:${msg.stop_reason}`, taskId: req.taskId, projectId: req.projectId });

    if (msg.stop_reason === "refusal") throw new AgentOutputError("The model declined this request", msg.stop_reason);
    if (msg.stop_reason === "max_tokens") throw new AgentOutputError(`Output hit the ${req.maxTokens}-token limit`, msg.stop_reason);
    const parsed = req.schema.safeParse(msg.parsed_output);
    if (!parsed.success) throw new AgentOutputError(`Output didn't match the schema: ${parsed.error.issues.slice(0, 3).map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`, msg.stop_reason);
    return { output: parsed.data, usage, assistant: { role: "assistant", content: msg.content as Anthropic.Beta.BetaContentBlockParam[] } };
  };
}
