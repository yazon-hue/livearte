import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import * as cheerio from "cheerio";
import type { CssSource, PageInput, PageKind } from "./types";

export function kindFromPath(path: string): PageKind {
  const p = path.replace(/\\/g, "/").toLowerCase();
  if (/^(index\.html?)?$/.test(p) || p === "/") return "home";
  if (/contact/.test(p)) return "contact";
  if (/(^|\/)services?\//.test(p) || /service-/.test(p)) return "service";
  return "other";
}

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (name === "node_modules" || name.startsWith(".")) return [];
    return statSync(full).isDirectory() ? walk(full) : /\.html?$/i.test(name) ? [full] : [];
  });
}

/** Load a built static site: every HTML page plus the local stylesheets it links. */
export function loadSiteFromDir(root: string): PageInput[] {
  const base = resolve(root);
  return walk(base).map((file) => {
    const html = readFileSync(file, "utf8");
    const $ = cheerio.load(html);
    const css: CssSource[] = [];
    $('link[rel="stylesheet"][href]').each((_, el) => {
      const href = $(el).attr("href") ?? "";
      if (/^(https?:)?\/\//.test(href)) return;
      const path = href.startsWith("/") ? join(base, href) : resolve(dirname(file), href);
      try {
        css.push({ name: relative(base, path).replace(/\\/g, "/"), content: readFileSync(path, "utf8") });
      } catch {
        /* missing stylesheet: T3/browser checks will catch it */
      }
    });
    const path = relative(base, file).replace(/\\/g, "/");
    return { path, kind: kindFromPath(path), html, css };
  });
}

/** Fetch one live page and its same-origin stylesheets (used for calibration against real sites). */
export async function loadPageFromUrl(url: string, kind: PageKind = "home"): Promise<PageInput> {
  const ua = { "user-agent": "Mozilla/5.0 (compatible; LivearteQA/1.0)" };
  const res = await fetch(url, { headers: ua, redirect: "follow" });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const html = await res.text();
  const $ = cheerio.load(html);
  const css: CssSource[] = [];
  for (const el of $('link[rel="stylesheet"][href]').toArray().slice(0, 12)) {
    const href = new URL($(el).attr("href") ?? "", res.url).toString();
    if (/fonts\.googleapis\.com/.test(href)) continue;
    try {
      const r = await fetch(href, { headers: ua });
      if (r.ok) css.push({ name: href, content: await r.text() });
    } catch {
      /* ignore */
    }
  }
  return { path: url, kind, html, css };
}
