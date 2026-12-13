import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { describe, expect, it } from "vitest";
import { BriefSchema, EXAMPLE_BRIEF, EXAMPLE_REQUIREMENTS } from "@livearte/core";
import { anthropic, MissingCredentialError } from "./model";
import { scripted } from "./testing";
import { REVIEW_RULES, reviewSite, ReviewSchema } from "./qa-review";
import { skillText } from "./skill";

describe("model client", () => {
  it("refuses to run without an API key instead of faking a response", () => {
    const saved = process.env.ANTHROPIC_API_KEY;
    delete process.env.ANTHROPIC_API_KEY;
    try {
      expect(() => anthropic()).toThrow(MissingCredentialError);
    } finally {
      if (saved !== undefined) process.env.ANTHROPIC_API_KEY = saved;
    }
  });

  it("the brief and review schemas convert to structured-output formats", () => {
    expect(() => betaZodOutputFormat(BriefSchema)).not.toThrow();
    expect(() => betaZodOutputFormat(ReviewSchema)).not.toThrow();
  });

  it("loads the approved skill text", () => {
    const t = skillText(["skill", "rules"]);
    expect(t).toContain("name: livearte-website-builds");
    expect(t).toContain("| X1 |");
  });
});

describe("QA review", () => {
  const dir = mkdtempSync(join(tmpdir(), "lq-review-"));
  const shot = join(dir, "home-mobile.png");
  writeFileSync(shot, Buffer.from("89504e470d0a1a0a", "hex"));
  const input = { brief: EXAMPLE_BRIEF, requirements: EXAMPLE_REQUIREMENTS, pages: [{ path: "/", text: "Boiler repairs and servicing in Leeds" }], screenshots: [{ page: "/", viewport: "mobile", file: shot }] };
  const passAll = REVIEW_RULES.map((ruleId) => ({ ruleId, page: "/", verdict: "pass", evidence: "", fix: "" }));

  it("keeps evidenced fails, drops invented rules and evidence-free fails", async () => {
    const call = scripted([
      {
        summary: "x",
        findings: [
          ...passAll.filter((f) => f.ruleId !== "C11" && f.ruleId !== "C5"),
          { ruleId: "C11", page: "/", verdict: "fail", evidence: '"Award-winning engineers" has no source in the requirements', fix: "Remove the claim" },
          { ruleId: "C5", page: "/", verdict: "fail", evidence: "", fix: "Rewrite" },
          { ruleId: "Z9", page: "/", verdict: "fail", evidence: "made-up rule here", fix: "x" },
        ],
      },
    ]);
    const r = await reviewSite(call, input);
    expect(r.findings.map((f) => f.ruleId)).toEqual(["C11"]);
    expect(r.findings[0]).toMatchObject({ severity: "blocker", source: "brief", level: "fail" });
    expect(r.rejected.join("\n")).toMatch(/C5 on \/: fail without evidence/);
    expect(r.rejected.join("\n")).toMatch(/Z9: not a review rule/);
    const req = call.requests[0]!;
    expect(JSON.stringify(req.messages)).toContain('"type":"image"');
  });

  it("a rule the reviewer skipped counts as a failure, not a pass", async () => {
    const r = await reviewSite(scripted([{ summary: "x", findings: passAll.filter((f) => f.ruleId !== "C5") }]), input);
    expect(r.findings).toEqual([expect.objectContaining({ ruleId: "C5", level: "fail" })]);
  });
});
