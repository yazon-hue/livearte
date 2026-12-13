import type { z } from "zod";
import type { ModelCaller, StructuredRequest } from "./model";

/**
 * Test double only: a scripted model that returns queued outputs in order and records each
 * request. Never wired into the worker; production always uses claudeCaller.
 */
export function scripted(outputs: unknown[]): ModelCaller & { requests: StructuredRequest<z.ZodType>[] } {
  const requests: StructuredRequest<z.ZodType>[] = [];
  const fn = async (req: StructuredRequest<z.ZodType>) => {
    requests.push(req);
    const output = outputs.shift();
    if (output === undefined) throw new Error("scripted model ran out of outputs");
    return { output: req.schema.parse(output), usage: { inputTokens: 1, outputTokens: 1 }, assistant: { role: "assistant" as const, content: JSON.stringify(output) } };
  };
  return Object.assign(fn as ModelCaller, { requests });
}
