import * as cheerio from "cheerio";
import postcss, { type Declaration, type Root } from "postcss";
import type { CssSource, PageInput, ParsedPage } from "./types";

const BLOCK_TAGS = ["h1", "h2", "h3", "h4", "h5", "h6", "p", "li", "blockquote", "figcaption", "td", "th", "dd", "dt", "summary", "label", "button"];
const BLOCK_SELECTOR = BLOCK_TAGS.join(",");

export const norm = (s: string) => s.replace(/\s+/g, " ").trim();

function safeParse(content: string): Root {
  try {
    return postcss.parse(content);
  } catch {
    return postcss.parse("");
  }
}

export function parsePage(input: PageInput): ParsedPage {
  const $ = cheerio.load(input.html);
  const css: ParsedPage["css"] = (input.css ?? []).map((c: CssSource) => ({
    name: c.name,
    root: safeParse(c.content),
    isTokens: /(^|[\\/])tokens[^\\/]*\.css$/i.test(c.name),
  }));
  $("style").each((i, el) => {
    css.push({ name: `inline-style-${i + 1}`, root: safeParse($(el).text()), isTokens: false });
  });

  const blocks: ParsedPage["blocks"] = [];
  $(BLOCK_SELECTOR).each((_, el) => {
    if (!$(el).closest("body").length && $("body").length) return;
    const $el = $(el);
    if ($el.parents(BLOCK_SELECTOR).length) return; // outermost only
    if ($el.closest("script,style,noscript,template").length) return;
    const clone = $el.clone();
    clone.find("script,style,noscript,template,svg").remove();
    const text = norm(clone.text());
    if (text) blocks.push({ tag: (el as { tagName?: string }).tagName?.toLowerCase() ?? "", text });
  });

  return {
    path: input.path,
    kind: input.kind ?? (/^\/?(index\.html)?$/.test(input.path) ? "home" : "other"),
    $,
    css,
    blocks,
    text: blocks.map((b) => b.text).join("\n"),
  };
}

/** Every declaration across the page's CSS, with its selector and the file it came from. */
export function* declarations(page: ParsedPage, prop?: RegExp): Generator<{ decl: Declaration; selector: string; file: string; isTokens: boolean; media: string }> {
  for (const sheet of page.css) {
    const decls: Declaration[] = [];
    sheet.root.walkDecls((d) => {
      if (!prop || prop.test(d.prop)) decls.push(d);
    });
    for (const decl of decls) {
      let selector = "";
      let media = "";
      let p = decl.parent;
      while (p) {
        if (p.type === "rule" && !selector) selector = (p as unknown as { selector: string }).selector;
        if (p.type === "atrule") media += `@${(p as unknown as { name: string; params: string }).name} ${(p as unknown as { params: string }).params};`;
        p = p.parent as typeof p;
      }
      yield { decl, selector, file: sheet.name, isTokens: sheet.isTokens, media };
    }
  }
}

/** Resolve `var(--x)` once against custom properties defined anywhere in the page's CSS. */
export function resolveVars(page: ParsedPage, value: string, depth = 0): string {
  if (depth > 5 || !value.includes("var(")) return value;
  return value.replace(/var\(\s*(--[\w-]+)\s*(?:,\s*([^)]+))?\)/g, (_, name: string, fallback?: string) => {
    for (const { decl } of declarations(page)) {
      if (decl.prop === name) return resolveVars(page, decl.value, depth + 1);
    }
    return fallback ?? "";
  });
}

export function classOf($el: { attr(name: string): string | undefined }): string {
  return ($el.attr("class") ?? "").toLowerCase();
}

export function plural(n: number, word: string) {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}
