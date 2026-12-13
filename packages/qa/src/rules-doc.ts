/**
 * Generates skills/livearte-website-builds/references/rules.md from qa-rubric.json,
 * so the readable rules can never drift from the rubric QA marks against.
 * `pnpm skill:rules` writes it; a test fails if it is out of date.
 */
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { RUBRIC } from "./rubric";

export const RULES_DOC_PATH = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "skills", "livearte-website-builds", "references", "rules.md");

const TITLES: Record<string, string> = {
  copy: "Copywriting",
  typography: "Typography",
  colour: "Colour and branding",
  layout: "Layout",
  interaction: "Buttons and interaction",
  navigation: "Navigation",
  imagery: "Imagery",
  performance: "Performance",
  motion: "Motion",
  conversion: "Conversion and forms",
  trust: "Trust, legal and local SEO",
  process: "Process and brand system",
  technical: "Technical",
};

const cell = (s: string) => s.replace(/\|/g, "\\|").replace(/\n/g, " ");

export function renderRulesDoc(): string {
  const out: string[] = [
    "# Rules",
    "",
    `<!-- Generated from qa-rubric.json v${RUBRIC.version} by \`pnpm skill:rules\`. Edit the rubric, not this file. -->`,
    "",
    `${RUBRIC.rules.length} rules. **Blocker** rules stop launch on any failure. A page passes with zero blocker failures and at most ${RUBRIC.passCriteria.maxStandardFailuresPerPage} standard failures.`,
    "",
    "How each rule is checked:",
    "",
    ...Object.entries(RUBRIC.methods).map(([k, v]) => `- **${k}**: ${v}`),
    "",
  ];
  for (const [cat, title] of Object.entries(TITLES)) {
    const rules = RUBRIC.rules.filter((r) => r.category === cat);
    if (!rules.length) continue;
    out.push(`## ${title}`, "", "| ID | Rule | Pass/fail test | Checked by | Severity |", "|---|---|---|---|---|");
    for (const r of rules) out.push(`| ${r.id} | ${cell(r.rule)} | ${cell(r.test)} | ${r.method} | ${r.severity === "blocker" ? "**blocker**" : "standard"} |`);
    out.push("");
  }
  out.push("Sources for every rule are in `qa-rubric.json` and the research report `reports/Professional vs AI website design.md`.", "");
  return out.join("\n");
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  writeFileSync(RULES_DOC_PATH, renderRulesDoc());
  console.log(`wrote ${RULES_DOC_PATH}`);
}
