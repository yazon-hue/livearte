#!/usr/bin/env tsx
/**
 * livearte-qa <site-dir | url...> [--context brief-context.json] [--json] [--only C1,K1] [--browser [--screenshots dir]]
 * Exit code 0 = pass, 1 = fail, 2 = usage error.
 */
import { readFileSync } from "node:fs";
import { loadPageFromUrl, loadSiteFromDir } from "./load";
import { checkSite, formatReport, withBrowserFindings } from "./run";
import type { PageInput, SiteContext } from "./types";

const args = process.argv.slice(2);
const flag = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args.splice(i, 2)[1] : undefined;
};
const json = args.includes("--json");
if (json) args.splice(args.indexOf("--json"), 1);
const contextFile = flag("--context");
const only = flag("--only");
const shots = flag("--screenshots");
const browser = args.includes("--browser");
if (browser) args.splice(args.indexOf("--browser"), 1);

if (!args.length) {
  console.error("usage: livearte-qa <site-dir | url...> [--context ctx.json] [--json] [--only C1,K1]");
  process.exit(2);
}

const ctx: SiteContext = contextFile ? (JSON.parse(readFileSync(contextFile, "utf8")) as SiteContext) : {};
const pages: PageInput[] = [];
for (const target of args) {
  if (/^https?:\/\//.test(target)) pages.push(await loadPageFromUrl(target));
  else pages.push(...loadSiteFromDir(target));
}

let report = checkSite(pages, ctx, only ? { only: new Set(only.split(",")) } : {});
if (browser) {
  if (args.length !== 1 || /^https?:\/\//.test(args[0]!)) {
    console.error("--browser needs exactly one built site folder");
    process.exit(2);
  }
  // Loaded only when asked for, so the static checker runs without Playwright installed.
  const { BROWSER_IMPLEMENTED, runBrowserChecks } = await import("./browser/runner");
  const { serveDir } = await import("./browser/serve");
  const server = await serveDir(args[0]!);
  try {
    const b = await runBrowserChecks(server.url, pages.map((p) => ({ path: p.path, kind: p.kind })), ctx, { screenshotDir: shots });
    report = withBrowserFindings(report, b, BROWSER_IMPLEMENTED);
  } finally {
    await server.close();
  }
}
console.log(json ? JSON.stringify(report, null, 2) : formatReport(report));
process.exit(report.verdict === "pass" ? 0 : 1);
