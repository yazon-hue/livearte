import { mkdirSync } from "node:fs";
import { join } from "node:path";
import axeCore from "axe-core";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import type { Finding, PageKind, SiteContext } from "../types";
import { PAGE_HELPERS } from "./page-helpers";

/** Rules the browser runner checks. Anything else with method "browser" stays pending. */
export const BROWSER_IMPLEMENTED = [
  "T3", "T4", "T5", "T6", "T8", "K7", "K9", "K10", "K11", "K12", "L6",
  "B1", "B8", "N1", "N2", "N4", "P5", "M3", "F4", "F10", "F16", "X1", "X2", "X3",
] as const;

export const VIEWPORTS = {
  mobile: { width: 375, height: 667, isMobile: true, hasTouch: true },
  tablet: { width: 768, height: 1024, isMobile: true, hasTouch: true },
  desktop: { width: 1280, height: 800, isMobile: false, hasTouch: false },
} as const;
export type ViewportName = keyof typeof VIEWPORTS;

export interface BrowserPage {
  path: string;
  kind?: PageKind;
}

export interface BrowserResult {
  findings: Finding[];
  skipped: { ruleId: string; reason: string; page?: string }[];
  metrics: Record<string, { lcpMs?: number; cls?: number }>;
  screenshots: { page: string; viewport: ViewportName; file: string }[];
}

export interface BrowserOptions {
  /** Save a full-page screenshot per page and viewport here (for the QA agent's visual review). */
  screenshotDir?: string;
  /** Measure Core Web Vitals on a throttled mobile connection (slow 4G, 4× CPU). Default true. */
  vitals?: boolean;
  /** Reuse a browser (tests). */
  browser?: Browser;
}

type Ev = (expr: string) => Promise<unknown>;
const ev = (page: Page): Ev => (expr) => page.evaluate(expr);
const slug = (p: string) => (p === "/" ? "home" : p.replace(/^\/|\/$/g, "").replace(/[^a-z0-9]+/gi, "-"));

/**
 * Load each page in Chromium at three viewports and check the rubric's browser rules.
 * baseUrl is a preview deployment or a local server from serveDir().
 */
export async function runBrowserChecks(baseUrl: string, pages: BrowserPage[], ctx: SiteContext = {}, opts: BrowserOptions = {}): Promise<BrowserResult> {
  const browser = opts.browser ?? (await chromium.launch());
  const res: BrowserResult = { findings: [], skipped: [], metrics: {}, screenshots: [] };
  const add = (f: Finding) => res.findings.push(f);
  const linksFrom = new Map<string, Set<string>>();
  if (opts.screenshotDir) mkdirSync(opts.screenshotDir, { recursive: true });

  try {
    for (const [vpName, vp] of Object.entries(VIEWPORTS) as [ViewportName, (typeof VIEWPORTS)[ViewportName]][]) {
      const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, isMobile: vp.isMobile, hasTouch: vp.hasTouch, reducedMotion: "no-preference" });
      try {
        for (const p of pages) {
          const page = await context.newPage();
          const errors: string[] = [];
          const failed: string[] = [];
          const origin = new URL(baseUrl).origin;
          // Failed resource loads are reported once, under X2, not again as console errors.
          page.on("console", (m) => { if (m.type() === "error" && !m.text().startsWith("Failed to load resource")) errors.push(m.text().slice(0, 200)); });
          page.on("pageerror", (e) => errors.push(`Uncaught: ${e.message.slice(0, 200)}`));
          page.on("response", (r) => { if (r.status() >= 400 && r.url().startsWith(origin)) failed.push(`${r.status()} ${r.url().slice(origin.length)}`); });
          page.on("requestfailed", (r) => { if (r.url().startsWith(origin)) failed.push(`failed ${r.url().slice(origin.length)}`); });

          const at = { page: p.path, viewport: vpName };
          const resp = await page.goto(pageUrl(baseUrl, p.path), { waitUntil: "load" });
          if (!resp || resp.status() >= 400) {
            add({ ruleId: "X2", level: "fail", message: `Page returned ${resp?.status() ?? "no response"}`, ...at });
            await page.close();
            continue;
          }
          await page.addScriptTag({ content: PAGE_HELPERS });
          await page.waitForTimeout(250);
          const e = ev(page);

          await checkCommon(e, add, at);
          if (vpName === "mobile" || vpName === "tablet") await checkTouch(e, add, at);
          if (vpName === "mobile") await checkMobile(e, add, at, p, ctx);
          if (vpName === "desktop") {
            await checkDesktop(page, e, add, at, p);
            const links = (await e("window.__lq.links()")) as { internal: string[]; brokenFragments: string[] };
            for (const l of links.internal) (linksFrom.get(l) ?? linksFrom.set(l, new Set()).get(l)!).add(p.path);
            if (links.brokenFragments.length) add({ ruleId: "X2", level: "fail", message: "Links to anchors that don't exist", evidence: links.brokenFragments.slice(0, 5), ...at });
          }

          if (opts.screenshotDir) {
            const file = join(opts.screenshotDir, `${slug(p.path)}-${vpName}.png`);
            await page.screenshot({ path: file, fullPage: true });
            res.screenshots.push({ page: p.path, viewport: vpName, file });
          }
          if (errors.length) add({ ruleId: "X1", level: "fail", message: `${errors.length} console error(s)`, evidence: [...new Set(errors)].slice(0, 5), ...at });
          if (failed.length) add({ ruleId: "X2", level: "fail", message: "Requests failed while loading the page", evidence: [...new Set(failed)].slice(0, 5), ...at });
          await page.close();
        }
      } finally {
        await context.close();
      }
    }

    // Internal links: fetch each once.
    for (const [url, from] of linksFrom) {
      let status = 0;
      try {
        status = (await fetch(url, { redirect: "follow" })).status;
      } catch {
        status = 0;
      }
      if (status === 0 || status >= 400)
        for (const page of from) add({ ruleId: "X2", level: "fail", message: `Broken link (${status || "no response"})`, evidence: [url.replace(new URL(baseUrl).origin, "")], page, viewport: "desktop" });
    }

    if (opts.vitals !== false) {
      for (const p of pages) {
        const m = await measureVitals(browser, pageUrl(baseUrl, p.path));
        res.metrics[p.path] = m;
        const bad: string[] = [];
        if (m.lcpMs !== undefined && m.lcpMs > 2500) bad.push(`LCP ${Math.round(m.lcpMs)}ms (limit 2500)`);
        if (m.cls !== undefined && m.cls > 0.1) bad.push(`CLS ${m.cls.toFixed(3)} (limit 0.1)`);
        if (bad.length) add({ ruleId: "P5", level: "fail", message: "Core Web Vitals fail on throttled mobile (lab)", evidence: bad, page: p.path, viewport: "mobile" });
      }
      res.skipped.push({ ruleId: "P5", reason: "INP needs real visitors: measured from field data after launch. LCP and CLS were measured in the lab." });
    }
    res.skipped.push({ ruleId: "B8", reason: "Hover and focus states are checked here; submit loading and double-submission states need the QA review." });
  } finally {
    if (!opts.browser) await browser.close();
  }
  return res;
}

type Add = (f: Finding) => void;
type At = { page: string; viewport: string };

async function checkCommon(e: Ev, add: Add, at: At) {
  const hidden = (await e("window.__lq.hiddenContent()")) as string[];
  if (hidden.length) add({ ruleId: "M3", level: "fail", message: "Content is invisible on first paint (waits for an animation or scroll)", evidence: hidden.slice(0, 5), ...at });
}

async function checkTouch(e: Ev, add: Add, at: At) {
  const small = (await e("window.__lq.targets()")) as { el: string; w: number; h: number }[];
  if (small.length) {
    const tiny = small.some((s) => s.w < 24 || s.h < 24);
    add({ ruleId: "B1", level: "fail", message: `${small.length} tap target(s) under 44×44px${tiny ? ", some under 24px" : ""}`, evidence: small.slice(0, 6).map((s) => `${s.el} ${s.w}×${s.h}`), ...at });
  }
}

async function checkMobile(e: Ev, add: Add, at: At, p: BrowserPage, ctx: SiteContext) {
  const fs = (await e("window.__lq.firstScreen()")) as { h1: boolean; cta: boolean; hasCta: boolean; tel: boolean; hasTel: boolean };
  if (p.kind === "home" || p.kind === "service" || p.kind === undefined) {
    const missing = [!fs.h1 && "H1", !fs.cta && "primary CTA", !fs.tel && "phone number"].filter(Boolean) as string[];
    if (missing.length) add({ ruleId: "F10", level: "fail", message: `Not visible on the first 375×667 screen: ${missing.join(", ")}`, ...at });
  }
  if (!fs.cta && !fs.tel && (fs.hasCta || fs.hasTel)) add({ ruleId: "N2", level: "fail", message: "The main action (call, book or quote) is only reachable through the menu or by scrolling", ...at });
  if (!fs.hasCta) add({ ruleId: "N2", level: "warn", message: 'No element marked data-cta="primary"', ...at });

  const h = (await e("window.__lq.header()")) as { position: string; bgAlpha: number; height: number } | null;
  if (h && (h.position === "sticky" || h.position === "fixed")) {
    const bad = [h.bgAlpha < 1 && "background is not opaque", h.height > 72 && `${h.height}px tall (limit 72)`].filter(Boolean) as string[];
    if (bad.length) add({ ruleId: "N4", level: "fail", message: `Sticky header: ${bad.join("; ")}`, ...at });
  }

  const bars = (await e("window.__lq.stickyBottom()")) as { el: string; height: number; actions: number; small: string[] }[];
  for (const b of bars) {
    const bad = [b.actions > 2 && `${b.actions} actions (limit 2)`, b.small.length && `targets under 44px: ${b.small.join(", ")}`].filter(Boolean) as string[];
    await e("scrollTo(0, document.documentElement.scrollHeight)");
    const { last, vh } = (await e("window.__lq.lastContentBottom()")) as { last: number; vh: number };
    if (last > vh - b.height + 1) bad.push("covers the end of the page when scrolled to the bottom");
    if (bad.length) add({ ruleId: "F16", level: "fail", message: `Sticky bottom bar ${b.el}: ${bad.join("; ")}`, ...at });
  }
  void ctx;
}

async function checkDesktop(page: Page, e: Ev, add: Add, at: At, p: BrowserPage) {
  const t = (await e("window.__lq.typography()")) as {
    bodySize: number; bodyLineHeight: number; h1Size: number | null; h1LineHeight: number | null; wide: string[]; maxCh: number; weights: number[]; missingFamilies: string[]; failedFaces: string[]; paragraphs: number;
  };
  if (t.missingFamilies.length || t.failedFaces.length) add({ ruleId: "T3", level: "fail", message: "Fonts fall back because they didn't load", evidence: [...t.missingFamilies, ...t.failedFaces.map((f) => `${f} failed to load`)].slice(0, 5), ...at });
  if (t.paragraphs) {
    if (t.bodySize < 16 || t.bodySize > 20) add({ ruleId: "T4", level: "fail", message: `Body text is ${t.bodySize}px (16–20px)`, ...at });
    if (t.bodyLineHeight < 1.3 || t.bodyLineHeight > 1.6) add({ ruleId: "T5", level: "fail", message: `Body line height is ${t.bodyLineHeight.toFixed(2)} (1.3–1.6)`, ...at });
    if (t.maxCh > 75) add({ ruleId: "T6", level: "fail", message: `Paragraphs up to ${Math.round(t.maxCh)} characters wide (limit 75)`, evidence: t.wide.slice(0, 3), ...at });
  }
  if (t.h1LineHeight !== null && (t.h1LineHeight < 0.95 || t.h1LineHeight > 1.25)) add({ ruleId: "T5", level: "fail", message: `H1 line height is ${t.h1LineHeight.toFixed(2)} (1.0–1.2)`, ...at });
  if (t.h1Size !== null && t.bodySize) {
    const ratio = t.h1Size / t.bodySize;
    const spread = Math.max(...t.weights) - Math.min(...t.weights);
    const bad = [ratio < 2.5 && `H1 is ${ratio.toFixed(1)}× body size (at least 2.5×)`, spread < 300 && `weights in use differ by only ${spread}`].filter(Boolean) as string[];
    if (bad.length) add({ ruleId: "T8", level: "fail", message: `Weak hierarchy: ${bad.join("; ")}`, ...at });
  }

  const h = (await e("window.__lq.header()")) as { navLinks: string[]; hamburger: string | null } | null;
  if (h) {
    if (h.hamburger) add({ ruleId: "N1", level: "fail", message: `Menu button shown at desktop width: ${h.hamburger}`, ...at });
    if (h.navLinks.length > 7) add({ ruleId: "N1", level: "fail", message: `${h.navLinks.length} top-level navigation items (limit 7)`, ...at });
  }

  const pads = (await e("window.__lq.sectionPadding()")) as string[];
  if (pads.length >= 3 && new Set(pads).size === 1) add({ ruleId: "L6", level: "fail", message: `All ${pads.length} sections have the same vertical padding (${pads[0]})`, ...at });

  for (const msg of (await e("window.__lq.inlineLinks()")) as string[]) add({ ruleId: "K11", level: "fail", message: "Link not distinguishable from body text", evidence: [msg], ...at });
  const borders = (await e("window.__lq.inputBorders()")) as string[];
  if (borders.length) add({ ruleId: "K10", level: "fail", message: "Form field edges under 3:1", evidence: borders.slice(0, 5), ...at });

  // Colour proportion over the whole page, with media hidden.
  const full = (await e("document.documentElement.scrollHeight")) as number;
  await page.setViewportSize({ width: 1280, height: Math.min(Math.max(full, 800), 8000) });
  const share = (await e("window.__lq.colourShare()")) as { neutral: number; secondHue: number };
  await page.setViewportSize({ width: 1280, height: 800 });
  if (share.neutral < 0.5) add({ ruleId: "K7", level: "fail", message: `Neutrals cover ${Math.round(share.neutral * 100)}% of the page (aim for 60–80%)`, ...at });
  else if (share.neutral < 0.6 || share.secondHue > 0.1) add({ ruleId: "K7", level: "warn", message: `Neutrals ${Math.round(share.neutral * 100)}%, second colour ${Math.round(share.secondHue * 100)}%`, ...at });

  await checkStates(page, e, add, at);
  await checkAxe(page, add, at);
  if (p.kind === "contact" || (await e("!!document.querySelector('form [required], form [aria-required=true]')"))) await checkForms(page, e, add, at);
}

async function checkStates(page: Page, e: Ev, add: Add, at: At) {
  await e("document.activeElement && document.activeElement.blur && document.activeElement.blur()");
  await e("scrollTo(0,0)");
  const controls = (await e("window.__lq.controls()")) as { id: number; el: string; button: boolean; snapshot: string }[];
  const byId = new Map(controls.map((c) => [String(c.id), c]));

  // Focus: walk the page with the keyboard as a visitor would.
  const noFocus: string[] = [];
  const weakFocus: string[] = [];
  const seen = new Set<string>();
  await page.mouse.click(1, 1);
  for (let i = 0; i < Math.min(controls.length + 2, 40); i++) {
    await page.keyboard.press("Tab");
    const id = (await e("window.__lq.activeId()")) as string | null;
    if (id === null || seen.has(id)) continue;
    seen.add(id);
    const base = byId.get(id);
    const now = (await e("window.__lq.styleOf(':focus')")) as { indicator: number; snapshot: string } | null;
    if (!base || !now) continue;
    if (now.snapshot === base.snapshot) noFocus.push(base.el);
    else if (now.indicator > 0 && now.indicator < 3) weakFocus.push(`${base.el} ${now.indicator.toFixed(2)}:1`);
  }
  if (noFocus.length) add({ ruleId: "B8", level: "fail", message: "No visible change on keyboard focus", evidence: noFocus.slice(0, 5), ...at });
  if (weakFocus.length) add({ ruleId: "K10", level: "fail", message: "Focus indicator under 3:1 against the background", evidence: weakFocus.slice(0, 5), ...at });

  // Hover on buttons and CTAs.
  await e("document.activeElement && document.activeElement.blur && document.activeElement.blur()");
  const noHover: string[] = [];
  for (const c of controls.filter((x) => x.button).slice(0, 8)) {
    const loc = page.locator(`[data-lq-id="${c.id}"]`);
    if (!(await loc.isVisible())) continue;
    await page.mouse.move(1, 1);
    await page.waitForTimeout(50);
    const before = (await e(`window.__lq.styleOf('[data-lq-id="${c.id}"]').snapshot`)) as string;
    await loc.hover({ timeout: 2000 }).catch(() => undefined);
    await page.waitForTimeout(450);
    const after = (await e(`window.__lq.styleOf('[data-lq-id="${c.id}"]').snapshot`)) as string;
    if (before === after) noHover.push(c.el);
  }
  if (noHover.length) add({ ruleId: "B8", level: "fail", message: "No visible change on hover", evidence: noHover.slice(0, 5), ...at });
}

interface AxeNode { target: string[]; any: { id: string; data?: { contrastRatio?: number; expectedContrastRatio?: string; messageKey?: string } }[] }
interface AxeResult { id: string; impact: string | null; help: string; nodes: AxeNode[] }

async function checkAxe(page: Page, add: Add, at: At) {
  await page.addScriptTag({ content: axeCore.source });
  const r = (await page.evaluate(
    "axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa'] }, resultTypes: ['violations','incomplete'] }).then(r => ({ violations: r.violations, incomplete: r.incomplete }))",
  )) as { violations: AxeResult[]; incomplete: AxeResult[] };

  for (const v of r.violations) {
    if (v.id === "color-contrast") {
      add({
        ruleId: "K9",
        level: "fail",
        message: `${v.nodes.length} text element(s) below the contrast minimum`,
        evidence: v.nodes.slice(0, 5).map((n) => `${n.target.join(" ")} ${n.any[0]?.data?.contrastRatio ?? "?"}:1 (needs ${n.any[0]?.data?.expectedContrastRatio ?? "4.5:1"})`),
        ...at,
      });
    } else if (v.impact === "serious" || v.impact === "critical") {
      add({ ruleId: "X3", level: "fail", message: `axe ${v.id}: ${v.help}`, evidence: v.nodes.slice(0, 3).map((n) => n.target.join(" ")), ...at });
    }
  }
  const overImage = r.incomplete
    .filter((v) => v.id === "color-contrast")
    .flatMap((v) => v.nodes)
    .filter((n) => /bgImage|bgGradient|imgNode|pseudoContent/.test(n.any[0]?.data?.messageKey ?? ""));
  if (overImage.length)
    add({ ruleId: "K12", level: "fail", message: "Text over an image or gradient whose contrast can't be guaranteed; put it on a solid scrim", evidence: overImage.slice(0, 5).map((n) => n.target.join(" ")), ...at });
}

async function checkForms(page: Page, e: Ev, add: Add, at: At) {
  const count = (await e("document.querySelectorAll('form').length")) as number;
  for (let i = 0; i < Math.min(count, 3); i++) {
    const hasRequired = (await e(`!!document.querySelectorAll('form')[${i}].querySelector('[required], [aria-required=true]')`)) as boolean;
    if (!hasRequired) continue;
    await e(`(() => { document.querySelectorAll('[data-lq-form]').forEach(f => f.removeAttribute('data-lq-form')); const f = document.querySelectorAll('form')[${i}]; f.setAttribute('data-lq-form', '1'); f.querySelectorAll('input:not([type=hidden]):not([type=submit]):not([type=checkbox]):not([type=radio]), textarea').forEach(x => x.value = ''); window.addEventListener('submit', ev => ev.preventDefault(), { capture: true }); })()`);
    const submit = page.locator('[data-lq-form] button[type=submit], [data-lq-form] input[type=submit], [data-lq-form] button:not([type])').first();
    if (!(await submit.count())) continue;
    await submit.click({ timeout: 3000 }).catch(() => undefined);
    await page.waitForTimeout(300);
    const r = (await e("window.__lq.formCheck()")) as { focusedFirst: boolean; focused: string | null; describedBy: string[]; invalid: string | null };
    const bad = [!r.focusedFirst && `focus went to ${r.focused ?? "nothing"}, not the first missing field`, !r.describedBy.length && "no error text linked with aria-describedby"].filter(Boolean) as string[];
    if (bad.length) add({ ruleId: "F4", level: "fail", message: `Submitting the empty form: ${bad.join("; ")}`, ...at });
  }
}

/** Lab LCP and CLS on a throttled phone: 150ms RTT, ~1.6Mbps down, 4× slower CPU. */
async function measureVitals(browser: Browser, url: string): Promise<{ lcpMs?: number; cls?: number }> {
  const context: BrowserContext = await browser.newContext({ viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true });
  try {
    const page = await context.newPage();
    await page.addInitScript(`
      window.__vitals = { lcp: undefined, cls: 0 };
      new PerformanceObserver((l) => { const e = l.getEntries(); const last = e[e.length - 1]; if (last) window.__vitals.lcp = last.startTime; }).observe({ type: "largest-contentful-paint", buffered: true });
      new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__vitals.cls += e.value; }).observe({ type: "layout-shift", buffered: true });
    `);
    const cdp = await context.newCDPSession(page);
    await cdp.send("Network.enable");
    await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await page.goto(url, { waitUntil: "load", timeout: 60_000 });
    await page.waitForTimeout(1500);
    const v = (await page.evaluate("window.__vitals")) as { lcp?: number; cls: number };
    return { lcpMs: v.lcp, cls: v.cls };
  } finally {
    await context.close();
  }
}

/** Join a site's base URL and a page path, whether the path is "/contact/", "contact/index.html" or a Windows path. */
export function pageUrl(baseUrl: string, path: string): string {
  return `${baseUrl.replace(/\/+$/, "")}/${path.replace(/\\/g, "/").replace(/^\/+/, "")}`;
}
