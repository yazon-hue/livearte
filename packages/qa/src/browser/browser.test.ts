import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Browser } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CSS, DEFECTS, page, VAN_SVG } from "../../fixtures/browser/site";
import { checkSite, withBrowserFindings } from "../run";
import { loadSiteFromDir } from "../load";
import { BROWSER_IMPLEMENTED, pageUrl, runBrowserChecks, type BrowserResult } from "./runner";
import { serveDir } from "./serve";

let dir: string;
let browser: Browser;
let result: BrowserResult;
let server: Awaited<ReturnType<typeof serveDir>>;

function write(path: string, html: string) {
  const d = join(dir, path);
  mkdirSync(d, { recursive: true });
  writeFileSync(join(d, "index.html"), html);
}

const CLEAN = ["/", "/contact/", "/privacy/"];

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), "lq-browser-"));
  writeFileSync(join(dir, "styles.css"), CSS);
  writeFileSync(join(dir, "van.svg"), VAN_SVG);
  write("/", page("Kirkstall Heating: boiler repairs in Leeds"));
  write("/contact/", page("Contact Kirkstall Heating"));
  write("/privacy/", page("Privacy notice"));
  for (const d of DEFECTS) write(d.path, page(`Defect ${d.rule}`, d.parts));
  browser = await chromium.launch();
  server = await serveDir(dir);
  const pages = [...CLEAN, ...DEFECTS.map((d) => d.path)].map((path) => ({ path, kind: path === "/contact/" ? ("contact" as const) : ("home" as const) }));
  result = await runBrowserChecks(server.url, pages, {}, { browser, vitals: false });
}, 300_000);

afterAll(async () => {
  await server?.close();
  await browser?.close();
  if (dir) rmSync(dir, { recursive: true, force: true });
});

const failsOn = (path: string) => [...new Set(result.findings.filter((f) => f.page === path && f.level === "fail").map((f) => f.ruleId))].sort();

describe("browser runner", () => {
  it.each(CLEAN)("the clean page %s passes every browser rule", (path) => {
    expect(result.findings.filter((f) => f.page === path && f.level === "fail")).toEqual([]);
  });

  it.each(DEFECTS.map((d) => [d.rule, d.note, d.path] as const))("catches %s: %s", (rule, _note, path) => {
    expect(failsOn(path)).toContain(rule);
  });

  it("every browser rule the runner claims, except P5, has a seeded defect", () => {
    const seeded = new Set(DEFECTS.map((d) => d.rule));
    expect(BROWSER_IMPLEMENTED.filter((r) => r !== "P5" && r !== "T3" && !seeded.has(r))).toEqual([]);
  });

  it("states honestly what it did not measure", () => {
    expect(result.skipped.map((s) => s.ruleId)).toContain("B8");
  });

  it("missing fonts are caught (T3)", async () => {
    const d = join(dir, "d-font");
    mkdirSync(d, { recursive: true });
    writeFileSync(join(d, "index.html"), page("Font", { extraCss: 'h1 { font-family: "Livearte Missing Sans", serif; }' }));
    const r = await runBrowserChecks(server.url, [{ path: "/d-font/", kind: "home" }], {}, { browser, vitals: false });
    expect(r.findings.filter((f) => f.level === "fail").map((f) => f.ruleId)).toContain("T3");
  }, 120_000);

  it("folds browser findings into the static report and its verdict", () => {
    const staticReport = checkSite(loadSiteFromDir(dir).filter((p) => p.path === "/" || p.path === "/d-contrast/"));
    const merged = withBrowserFindings(staticReport, { findings: result.findings.filter((f) => f.page === "/d-contrast/"), skipped: [] }, BROWSER_IMPLEMENTED);
    const contrastPage = merged.pages.find((p) => p.path === "/d-contrast/")!;
    expect(contrastPage.findings.some((f) => f.ruleId === "K9" && f.severity === "blocker")).toBe(true);
    expect(contrastPage.verdict).toBe("fail");
    expect(merged.verdict).toBe("fail");
    // L10 (trust signal and service count above the fold) is left to the QA agent's review.
    expect(merged.pending.browser ?? []).toEqual(["L10"]);
  });
});

describe("page URLs", () => {
  it("joins every path form the loaders produce", () => {
    expect(pageUrl("http://127.0.0.1:5000", "index.html")).toBe("http://127.0.0.1:5000/index.html");
    expect(pageUrl("http://127.0.0.1:5000/", "/contact/")).toBe("http://127.0.0.1:5000/contact/");
    expect(pageUrl("https://x.pages.dev", "contact\\index.html")).toBe("https://x.pages.dev/contact/index.html");
  });
});
