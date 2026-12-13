import { COPY_CHECKS } from "./checks/copy";
import { MARKUP_CHECKS, SITE_CHECKS } from "./checks/markup";
import { VISUAL_CHECKS } from "./checks/visual";
import { parsePage } from "./parse";
import { RUBRIC, ruleOf, type Method, type Severity } from "./rubric";
import type { CheckResult, Finding, PageCheck, PageInput, ParsedPage, SiteContext } from "./types";

export const PAGE_CHECKS: Record<string, PageCheck> = { ...COPY_CHECKS, ...VISUAL_CHECKS, ...MARKUP_CHECKS };
export { SITE_CHECKS };

/** Rules this package checks automatically (D3 is the verdict itself). */
export const IMPLEMENTED = new Set([...Object.keys(PAGE_CHECKS), ...Object.keys(SITE_CHECKS), "D3"]);

export interface ScoredFinding extends Finding {
  severity: Severity;
  rule: string;
}

export interface PageReport {
  path: string;
  kind: string;
  findings: ScoredFinding[];
  blockerFailures: number;
  standardFailures: number;
  verdict: "pass" | "fail";
}

export interface QaReport {
  rubricVersion: string;
  verdict: "pass" | "fail";
  summary: string;
  pages: PageReport[];
  site: ScoredFinding[];
  /** Static rules that applied but couldn't be checked, with the reason (usually missing brief data). */
  skipped: { ruleId: string; reason: string; page?: string }[];
  /** Rules that need another kind of check, grouped by method; QA must still cover them before launch. */
  pending: Partial<Record<Method, string[]>>;
}

const asResult = (r: CheckResult | Finding[]): CheckResult => (Array.isArray(r) ? { findings: r, skipped: [] } : r);

function score(f: Finding): ScoredFinding {
  const rule = ruleOf(f.ruleId);
  return { ...f, severity: rule.severity, rule: rule.rule };
}

function runCheck(id: string, fn: () => CheckResult | Finding[]): CheckResult {
  try {
    return asResult(fn());
  } catch (err) {
    // A crashing check must never read as a pass.
    return { findings: [{ ruleId: id, level: "fail", message: `Check crashed: ${(err as Error).message}` }], skipped: [] };
  }
}

export function checkSite(inputs: PageInput[], ctx: SiteContext = {}, opts: { only?: Set<string> } = {}): QaReport {
  const pages: ParsedPage[] = inputs.map(parsePage);
  const skipped: QaReport["skipped"] = [];
  const want = (id: string) => !opts.only || opts.only.has(id);
  const { maxBlockerFailures, maxStandardFailuresPerPage } = RUBRIC.passCriteria;

  const pageReports: PageReport[] = pages.map((page) => {
    const findings: ScoredFinding[] = [];
    for (const [id, check] of Object.entries(PAGE_CHECKS)) {
      if (!want(id)) continue;
      const r = runCheck(id, () => check(page, ctx));
      findings.push(...r.findings.map((f) => score({ ...f, page: page.path })));
      skipped.push(...r.skipped.map((s) => ({ ...s, page: page.path })));
    }
    const fails = findings.filter((f) => f.level === "fail");
    const blockerFailures = fails.filter((f) => f.severity === "blocker").length;
    const standardRules = new Set(fails.filter((f) => f.severity === "standard").map((f) => f.ruleId));
    const standardFailures = standardRules.size;
    return {
      path: page.path,
      kind: page.kind,
      findings,
      blockerFailures,
      standardFailures,
      verdict: blockerFailures <= maxBlockerFailures && standardFailures <= maxStandardFailuresPerPage ? "pass" : "fail",
    };
  });

  const site: ScoredFinding[] = [];
  for (const [id, check] of Object.entries(SITE_CHECKS)) {
    if (!want(id)) continue;
    const r = runCheck(id, () => check(pages, ctx));
    site.push(...r.findings.map(score));
    skipped.push(...r.skipped);
  }

  // De-duplicate skip reasons that repeat on every page.
  const seen = new Set<string>();
  const uniqueSkipped = skipped.filter((s) => {
    const k = `${s.ruleId}:${s.reason}`;
    return seen.has(k) ? false : (seen.add(k), true);
  });

  const pending: QaReport["pending"] = {};
  for (const r of RUBRIC.rules) {
    if (IMPLEMENTED.has(r.id)) continue;
    (pending[r.method] ??= []).push(r.id);
  }

  const siteBlockers = site.filter((f) => f.level === "fail" && f.severity === "blocker").length;
  const siteStandard = site.filter((f) => f.level === "fail" && f.severity === "standard").length;
  const verdict = pageReports.every((p) => p.verdict === "pass") && siteBlockers === 0 && siteStandard <= maxStandardFailuresPerPage ? "pass" : "fail";
  const totalBlockers = pageReports.reduce((s, p) => s + p.blockerFailures, 0) + siteBlockers;
  const worstStandard = Math.max(0, ...pageReports.map((p) => p.standardFailures));
  const summary =
    `${verdict.toUpperCase()}: ${pageReports.length} page(s), ${totalBlockers} blocker failure(s), ` +
    `worst page ${worstStandard} standard failure(s) (limit ${maxStandardFailuresPerPage}). ` +
    `Automatic checks cover ${IMPLEMENTED.size} of ${RUBRIC.rules.length} rules; the rest need browser, brief, review, agency or process checks.`;

  return { rubricVersion: RUBRIC.version, verdict, summary, pages: pageReports, site, skipped: uniqueSkipped, pending };
}

/**
 * Fold browser-check results into a static report and recompute every verdict, so one report
 * covers both. Rules the browser runner covers leave the pending list.
 */
export function withBrowserFindings(
  report: QaReport,
  browser: { findings: Finding[]; skipped: { ruleId: string; reason: string; page?: string }[] },
  browserRules: readonly string[],
): QaReport {
  const { maxBlockerFailures, maxStandardFailuresPerPage } = RUBRIC.passCriteria;
  const pages = report.pages.map((p) => ({ ...p, findings: [...p.findings] }));
  for (const f of browser.findings) {
    let page = pages.find((p) => p.path === f.page);
    if (!page) {
      page = { path: f.page ?? "/", kind: "other", findings: [], blockerFailures: 0, standardFailures: 0, verdict: "pass" };
      pages.push(page);
    }
    page.findings.push(score(f));
  }
  for (const p of pages) {
    const fails = p.findings.filter((f) => f.level === "fail");
    p.blockerFailures = new Set(fails.filter((f) => f.severity === "blocker").map((f) => f.ruleId)).size;
    p.standardFailures = new Set(fails.filter((f) => f.severity === "standard").map((f) => f.ruleId)).size;
    p.verdict = p.blockerFailures <= maxBlockerFailures && p.standardFailures <= maxStandardFailuresPerPage ? "pass" : "fail";
  }
  const covered = new Set([...IMPLEMENTED, ...browserRules]);
  const pending: QaReport["pending"] = {};
  for (const r of RUBRIC.rules) if (!covered.has(r.id)) (pending[r.method] ??= []).push(r.id);

  const siteBlockers = report.site.filter((f) => f.level === "fail" && f.severity === "blocker").length;
  const siteStandard = report.site.filter((f) => f.level === "fail" && f.severity === "standard").length;
  const verdict = pages.every((p) => p.verdict === "pass") && siteBlockers === 0 && siteStandard <= maxStandardFailuresPerPage ? "pass" : "fail";
  const totalBlockers = pages.reduce((s, p) => s + p.blockerFailures, 0) + siteBlockers;
  const worst = Math.max(0, ...pages.map((p) => p.standardFailures));
  const summary =
    `${verdict.toUpperCase()}: ${pages.length} page(s), ${totalBlockers} blocker failure(s), worst page ${worst} standard failure(s) (limit ${maxStandardFailuresPerPage}). ` +
    `Automatic checks (static + browser) cover ${covered.size} of ${RUBRIC.rules.length} rules; the rest need brief, review, agency or process checks.`;
  return { ...report, verdict, summary, pages, skipped: [...report.skipped, ...browser.skipped], pending };
}

export function formatReport(report: QaReport): string {
  const lines = [report.summary, ""];
  for (const p of report.pages) {
    lines.push(`${p.verdict === "pass" ? "✓" : "✗"} ${p.path} (${p.kind}): ${p.blockerFailures} blocker, ${p.standardFailures} standard`);
    for (const f of p.findings.sort((a, b) => (a.severity === b.severity ? a.ruleId.localeCompare(b.ruleId) : a.severity === "blocker" ? -1 : 1))) {
      const tag = f.level === "warn" ? "warn" : f.severity === "blocker" ? "BLOCKER" : "fail";
      lines.push(`    [${tag}] ${f.ruleId}${f.viewport ? ` (${f.viewport})` : ""} ${f.message}${f.evidence?.length ? `: ${f.evidence.slice(0, 3).join("; ")}` : ""}`);
    }
  }
  for (const f of report.site) lines.push(`  site [${f.severity === "blocker" ? "BLOCKER" : f.level}] ${f.ruleId} ${f.message}: ${(f.evidence ?? []).join("; ")}`);
  if (report.skipped.length) {
    lines.push("", "Not checked (missing data):");
    for (const s of report.skipped) lines.push(`    ${s.ruleId}: ${s.reason}`);
  }
  return lines.join("\n");
}
