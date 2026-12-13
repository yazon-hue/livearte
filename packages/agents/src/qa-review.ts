import { readFileSync } from "node:fs";
import { z } from "zod";
import type { Brief, QaFindingInput, Requirements } from "@livearte/core";
import { RUBRIC, ruleOf } from "@livearte/qa";
import type { Content, ModelCaller } from "./model";
import { skillText } from "./skill";

/** Rules only judgement can check: the QA agent's share of the rubric. */
export const REVIEW_RULES = RUBRIC.rules.filter((r) => r.method === "review" || r.method === "brief" || r.id === "L10").map((r) => r.id);

export const ReviewSchema = z.object({
  findings: z.array(
    z.object({
      ruleId: z.string(),
      page: z.string(),
      verdict: z.enum(["pass", "fail", "not_applicable"]),
      /** For a fail: the exact words on the page or a precise description of what's on screen. */
      evidence: z.string(),
      fix: z.string(),
    }),
  ),
  summary: z.string(),
});
export type Review = z.infer<typeof ReviewSchema>;

const SYSTEM = `You are the QA reviewer at Livearte. You judge a built website against the rubric rules that need human-level judgement.
Automated checks have already covered contrast, sizes, links, markup and performance; don't repeat them.

For every rule you are given, on every page, return one finding: "pass", "fail" or "not_applicable".
- A "fail" must quote the exact words on the page, or describe exactly what is on screen and where, in "evidence", and say how to fix it in "fix".
- Provenance (C11 and the brief rules): every factual claim on the page must trace to the customer's requirements. Anything that doesn't is a fail, even if it sounds harmless.
- Swap test (C5): replace the business name with a local competitor's; if most sentences still hold, fail.
- Be strict. A site passes only if a professional agency would put its name to it.

The skill and full rule list follow.`;

export interface ReviewInput {
  brief: Brief;
  requirements: Requirements;
  pages: { path: string; text: string }[];
  /** The project being checked: the review's cost counts against its allowance. */
  projectId?: string;
  /** Screenshots (PNG files), ideally mobile first screen and desktop full page per page. */
  screenshots: { page: string; viewport: string; file: string }[];
}

/**
 * The QA agent's visual and copy review. Findings for unknown rules, or fails without
 * evidence, are discarded and reported, so the model can't invent or wave through results.
 */
export async function reviewSite(call: ModelCaller, input: ReviewInput, taskId?: string): Promise<{ findings: QaFindingInput[]; rejected: string[]; summary: string }> {
  const content: Content = [];
  for (const s of input.screenshots) {
    content.push({ type: "text", text: `Screenshot: page ${s.page}, ${s.viewport}` });
    content.push({ type: "image", source: { type: "base64", media_type: "image/png", data: readFileSync(s.file).toString("base64") } });
  }
  content.push({
    type: "text",
    text:
      `Rules to judge: ${REVIEW_RULES.join(", ")}\n\n` +
      `Approved brief:\n${JSON.stringify(input.brief, null, 2)}\n\n` +
      `Customer requirements (the only allowed source of facts):\n${JSON.stringify(input.requirements, null, 2)}\n\n` +
      input.pages.map((p) => `Page ${p.path} text:\n${p.text}`).join("\n\n"),
  });

  const res = await call({
    agent: "qa",
    taskId,
    projectId: input.projectId,
    system: `${SYSTEM}\n\n${skillText(["skill", "copy", "rules"])}`,
    messages: [{ role: "user", content }],
    schema: ReviewSchema,
    effort: "high",
    maxTokens: 32_000,
  });

  const allowed = new Set(REVIEW_RULES);
  const pages = new Set(input.pages.map((p) => p.path));
  const findings: QaFindingInput[] = [];
  const rejected: string[] = [];
  for (const f of res.output.findings) {
    if (f.verdict !== "fail") continue;
    if (!allowed.has(f.ruleId)) { rejected.push(`${f.ruleId}: not a review rule`); continue; }
    if (!pages.has(f.page)) { rejected.push(`${f.ruleId}: unknown page ${f.page}`); continue; }
    if (f.evidence.trim().length < 8) { rejected.push(`${f.ruleId} on ${f.page}: fail without evidence`); continue; }
    const rule = ruleOf(f.ruleId);
    findings.push({
      ruleId: f.ruleId,
      severity: rule.severity,
      level: "fail",
      source: rule.method === "brief" ? "brief" : "review",
      page: f.page,
      message: f.fix,
      evidence: f.evidence,
    });
  }
  // Coverage: a rule the reviewer skipped counts as a failure, never as a silent pass.
  const judged = new Set(res.output.findings.map((f) => f.ruleId));
  for (const id of REVIEW_RULES) {
    if (judged.has(id)) continue;
    const rule = ruleOf(id);
    findings.push({ ruleId: id, severity: rule.severity, level: "fail", source: "review", message: "The QA review didn't judge this rule; review it again" });
  }
  return { findings, rejected, summary: res.output.summary };
}
