/**
 * Calibration: run the rubric over the reference fixtures and report how well it separates
 * AI-default pages from professional ones. `pnpm --filter @livearte/qa calibrate [--verbose]`
 */
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { checkSite, formatReport, type QaReport } from "./run";
import type { SiteContext } from "./types";

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), "..", "fixtures");

export interface FixtureResult {
  set: "ai" | "pro";
  name: string;
  report: QaReport;
}

export function runFixtures(): FixtureResult[] {
  const out: FixtureResult[] = [];
  for (const set of ["ai", "pro"] as const) {
    const dir = join(FIXTURES, set);
    const contexts = JSON.parse(readFileSync(join(dir, "contexts.json"), "utf8")) as Record<string, SiteContext>;
    for (const file of readdirSync(dir).filter((f) => f.endsWith(".html"))) {
      const name = file.replace(/\.html$/, "");
      const html = readFileSync(join(dir, file), "utf8");
      out.push({ set, name, report: checkSite([{ path: "index.html", kind: "home", html }], contexts[name] ?? {}) });
    }
  }
  return out;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const verbose = process.argv.includes("--verbose");
  const results = runFixtures();
  for (const r of results) {
    const p = r.report.pages[0]!;
    const correct = (r.set === "ai") === (r.report.verdict === "fail");
    console.log(`${correct ? "ok  " : "MISS"} ${r.set}/${r.name}: ${r.report.verdict}, ${p.blockerFailures} blocker, ${p.standardFailures} standard`);
    if (verbose || !correct) console.log(formatReport(r.report).split("\n").map((l) => `      ${l}`).join("\n"));
  }
  const wrong = results.filter((r) => (r.set === "ai") !== (r.report.verdict === "fail"));
  console.log(wrong.length ? `\n${wrong.length} fixture(s) misclassified` : `\nAll ${results.length} fixtures classified correctly`);
  process.exit(wrong.length ? 1 : 0);
}
