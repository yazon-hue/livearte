import { BLOCKLISTS, matchesOf, straighten, termRegex } from "../blocklists";
import { norm, plural } from "../parse";
import type { CheckResult, Finding, PageCheck, ParsedPage, SiteContext } from "../types";

const LEXICON = termRegex(BLOCKLISTS.lexicon);
const VAGUE = termRegex(BLOCKLISTS.vagueAttribution);
const RESIDUE = termRegex(BLOCKLISTS.chatResidue);
const HYPE = termRegex(BLOCKLISTS.hypeSuperlatives);
const US = termRegex(Object.entries(BLOCKLISTS.usSpellings).filter(([, v]) => v).map(([k]) => k));
const PATTERNS = BLOCKLISTS.sentencePatterns.map((p) => ({ ...p, re: new RegExp(p.regex, "gi") }));
const EMOJI = /(?![©®™])\p{Extended_Pictographic}/u;
const MONTHS = "January|February|March|April|May|June|July|August|September|October|November|December";

const textOf = (page: ParsedPage) => straighten(page.text);
const uniq = (xs: string[]) => [...new Set(xs.map((x) => x.toLowerCase()))];

/** C1: maintained AI lexicon. Two or more hits fail the page; one hit is a warning. */
export const lexicon: PageCheck = (page) => {
  const hits = matchesOf(LEXICON, textOf(page));
  if (hits.length >= 2) return [{ ruleId: "C1", level: "fail", message: `${plural(hits.length, "AI-lexicon word")} on the page`, evidence: uniq(hits) }];
  if (hits.length === 1) return [{ ruleId: "C1", level: "warn", message: "One AI-lexicon word: rewrite that sentence", evidence: hits }];
  return [];
};

/** C2: AI sentence patterns. */
export const sentencePatterns: PageCheck = (page) => {
  const text = textOf(page);
  const found = PATTERNS.flatMap((p) => matchesOf(p.re, text).map((m) => `${p.label}: "${norm(m)}"`));
  return found.length ? [{ ruleId: "C2", level: "fail", message: `${plural(found.length, "AI sentence pattern")}`, evidence: found }] : [];
};

/** C3: at most one em dash in body copy. */
export const emDashes: PageCheck = (page) => {
  const n = (page.text.match(/—/g) ?? []).length;
  return n > 1 ? [{ ruleId: "C3", level: "fail", message: `${n} em dashes in the copy (limit 1)` }] : [];
};

/** C4: sentence-case headings, no emoji in headings or bullets, no bold-label bullet lists. */
export const headingsAndBullets: PageCheck = (page, ctx) => {
  const { $ } = page;
  const findings: Finding[] = [];
  const proper = [...(ctx.properNouns ?? []), ...(ctx.areas ?? []), ...(ctx.company?.registeredName ? [ctx.company.registeredName] : [])]
    .sort((a, b) => b.length - a.length);

  const titleCase: string[] = [];
  $("h1,h2,h3,h4,h5,h6").each((_, el) => {
    let t = straighten(norm($(el).text()));
    for (const p of proper) t = t.replace(new RegExp(p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), " ");
    const words = t.split(/\s+/).slice(1).filter((w) => /^[A-Za-z][a-z'’-]*$/.test(w));
    const caps = words.filter((w) => /^[A-Z]/.test(w));
    if (words.length >= 2 && caps.length / words.length >= 0.6) titleCase.push(norm($(el).text()));
  });
  if (titleCase.length) findings.push({ ruleId: "C4", level: "fail", message: "Headings in title case (use sentence case)", evidence: titleCase });

  const emoji: string[] = [];
  $("h1,h2,h3,h4,h5,h6,li").each((_, el) => {
    const t = norm($(el).text());
    if (EMOJI.test(t)) emoji.push(t.slice(0, 80));
  });
  if (emoji.length) findings.push({ ruleId: "C4", level: "fail", message: "Emoji in headings or bullets", evidence: emoji });

  const boldLabelLists: string[] = [];
  $("ul,ol").each((_, list) => {
    const items = $(list).children("li");
    let labelled = 0;
    items.each((_, li) => {
      const first = $(li).children().first();
      if (!first.is("strong,b")) return;
      const html = $(li).html() ?? "";
      if (html.trimStart().startsWith("<") && (/:\s*$/.test(first.text()) || /^<(strong|b)[^>]*>[^<]*<\/(strong|b)>\s*[:—–-]/.test(html.trim()))) labelled++;
    });
    if (labelled >= 2) boldLabelLists.push(norm($(list).text()).slice(0, 80));
  });
  if (boldLabelLists.length) findings.push({ ruleId: "C4", level: "fail", message: "Bold-label bullet lists (\"**Label:** text\")", evidence: boldLabelLists });
  return findings;
};

/** C7: the H1 on home and service pages names the service and the town or area. */
export const h1ServiceAndPlace: PageCheck = (page, ctx): CheckResult => {
  if (page.kind !== "home" && page.kind !== "service") return { findings: [], skipped: [] };
  if (!ctx.serviceKeywords?.length || !ctx.areas?.length) {
    return { findings: [], skipped: [{ ruleId: "C7", reason: "brief has no service keywords or areas" }] };
  }
  const h1 = norm(page.$("h1").first().text()).toLowerCase();
  const missing: string[] = [];
  if (!ctx.serviceKeywords.some((k) => h1.includes(k.toLowerCase()))) missing.push("service");
  if (!ctx.areas.some((a) => h1.includes(a.toLowerCase()))) missing.push("town or area");
  return {
    findings: missing.length ? [{ ruleId: "C7", level: "fail", message: `H1 doesn't name the ${missing.join(" or the ")}`, evidence: [h1 || "(no H1)"] }] : [],
    skipped: [],
  };
};

/** C9: no abstract verb-first slogans in H1/H2. */
export const sloganHeadings: PageCheck = (page) => {
  const verbs = new Set(BLOCKLISTS.abstractSloganVerbs);
  const hits: string[] = [];
  page.$("h1,h2").each((_, el) => {
    const t = norm(page.$(el).text());
    const first = t.split(/\s+/)[0]?.toLowerCase().replace(/[^a-z]/g, "") ?? "";
    if (verbs.has(first)) hits.push(t);
  });
  return hits.length ? [{ ruleId: "C9", level: "fail", message: "Abstract verb-first slogan headings", evidence: hits }] : [];
};

function syllables(word: string): number {
  const w = word.toLowerCase().replace(/[^a-z]/g, "");
  if (!w) return 0;
  if (w.length <= 3) return 1;
  const groups = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, "").replace(/^y/, "").match(/[aeiouy]{1,2}/g);
  return Math.max(1, groups?.length ?? 1);
}

export function fleschKincaidGrade(text: string): number | null {
  const sentences = text.split(/[.!?]+(?:\s|$)|\n/).map((s) => s.trim()).filter((s) => /[a-z]/i.test(s));
  const words = text.match(/[A-Za-z][A-Za-z'-]*/g) ?? [];
  if (words.length < 80 || sentences.length === 0) return null;
  const syl = words.reduce((s, w) => s + syllables(w), 0);
  return 0.39 * (words.length / sentences.length) + 11.8 * (syl / words.length) - 15.59;
}

/** C10: plain language (FK grade ≤ 8) on home and service pages, except professional services. */
export const readability: PageCheck = (page, ctx) => {
  if ((page.kind !== "home" && page.kind !== "service") || ctx.sector === "professional") return [];
  const prose = page.blocks.filter((b) => b.tag === "p" || b.tag === "li").map((b) => b.text).join("\n");
  const grade = fleschKincaidGrade(prose);
  return grade !== null && grade > 8
    ? [{ ruleId: "C10", level: "fail", message: `Reading grade ${grade.toFixed(1)} (limit 8): shorter sentences, plainer words` }]
    : [];
};

/** C12: vague attribution. */
export const vagueAttribution: PageCheck = (page) => {
  const hits = matchesOf(VAGUE, textOf(page));
  return hits.length ? [{ ruleId: "C12", level: "fail", message: "Vague attribution", evidence: uniq(hits) }] : [];
};

/** C13: chat residue, stray placeholders, and the explicit [CLIENT TO SUPPLY] token (blocks launch). */
export const residue: PageCheck = (page) => {
  const { $ } = page;
  const extra = [
    ...$("img[alt]").map((_, el) => $(el).attr("alt") ?? "").get(),
    $('meta[name="description"]').attr("content") ?? "",
    $("title").text(),
  ].join("\n");
  const all = straighten(`${page.text}\n${extra}`);
  const findings: Finding[] = [];
  const token = BLOCKLISTS.clientToSupplyToken;
  const tokenCount = all.split(token).length - 1;
  if (tokenCount) findings.push({ ruleId: "C13", level: "fail", message: `${plural(tokenCount, `"${token}" marker`)} still waiting for client content` });
  const hits = matchesOf(RESIDUE, all.split(token).join(" "));
  if (hits.length) findings.push({ ruleId: "C13", level: "fail", message: "Chat residue or placeholder text", evidence: uniq(hits) });
  return findings;
};

/** C14: UK spelling and formats. */
export const ukEnglish: PageCheck = (page) => {
  const text = textOf(page);
  const evidence = [
    ...uniq(matchesOf(US, text)).map((w) => `US spelling "${w}" (UK: ${(BLOCKLISTS.usSpellings as Record<string, string | null>)[w] ?? "?"})`),
    ...matchesOf(/\$\s?\d/g, text).map((m) => `dollar price "${m}"`),
    ...matchesOf(/£\s+\d/g, text).map((m) => `space after £ in "${m}"`),
    ...matchesOf(new RegExp(`\\b(?:${MONTHS})\\s+\\d{1,2}(?:st|nd|rd|th)?,\\s*\\d{4}`, "g"), text).map((m) => `US date order "${m}"`),
    ...matchesOf(/\(\d{3}\)\s?\d{3}-\d{4}|\b\d{3}-\d{3}-\d{4}\b/g, text).map((m) => `US phone format "${m}"`),
  ];
  return evidence.length ? [{ ruleId: "C14", level: "fail", message: "US spelling or formats", evidence }] : [];
};

/** C15: understated tone: no exclamation marks in body copy (verbatim quotes exempt), no hype. */
export const tone: PageCheck = (page) => {
  const { $ } = page;
  const bangs: string[] = [];
  $("p,li").each((_, el) => {
    if ($(el).closest("blockquote,q,[data-review],.review,.testimonial").length) return;
    const t = norm($(el).text());
    if (t.includes("!")) bangs.push(t.slice(0, 80));
  });
  const nonQuote = $("body").clone();
  nonQuote.find("blockquote,q,[data-review],.review,.testimonial,script,style").remove();
  const hype = matchesOf(HYPE, straighten(norm(nonQuote.text())));
  const findings: Finding[] = [];
  if (bangs.length) findings.push({ ruleId: "C15", level: "fail", message: "Exclamation marks in body copy", evidence: bangs });
  if (hype.length) findings.push({ ruleId: "C15", level: "fail", message: "Hype superlatives", evidence: uniq(hype) });
  return findings;
};

/**
 * C22: say each thing once. Padding a thin brief by repeating the same lines reads as a template.
 * Fails when a line of body copy (3+ words) appears twice in the main content, when one price or
 * "N years" figure appears more than twice, or when there are more than 3 call buttons in the main content.
 */
export const repetition: PageCheck = (page) => {
  const { $ } = page;
  const main = $("main").length ? $("main") : $("body");
  const calls = main.find('a[href^="tel:"], [data-cta]');
  const isCall = (el: Parameters<typeof $>[0]) => $(el).closest('a[href^="tel:"], [data-cta]').length > 0;
  const lines = new Map<string, number>();
  main.find("h1, h2, h3, h4, p, li, dt, dd, figcaption, blockquote, td").each((_, el) => {
    if ($(el).find("p, li, h1, h2, h3, h4").length) return; // count leaf blocks only
    if (isCall(el) || ($(el).find('a[href^="tel:"]').length && norm($(el).text()) === norm($(el).find('a[href^="tel:"]').text()))) return;
    const line = norm($(el).text()).toLowerCase().replace(/[.,:;!?]+$/g, "").replace(/\s+/g, " ");
    if (line.split(" ").length < 3) return;
    lines.set(line, (lines.get(line) ?? 0) + 1);
  });
  const evidence = [...lines].filter(([, n]) => n > 1).map(([l, n]) => `"${l}" ×${n}`);
  const text = straighten(norm(main.text()));
  const figures = new Map<string, number>();
  for (const m of text.matchAll(/£\s?\d(?:[\d,]*\d)?(?:\.\d{2})?|\b\d+\+? years?\b/gi)) {
    const k = m[0].toLowerCase().replace(/\s/g, "");
    figures.set(k, (figures.get(k) ?? 0) + 1);
  }
  evidence.push(...[...figures].filter(([, n]) => n > 2).map(([f, n]) => `${f} ×${n}`));
  const callCount = new Set(calls.toArray()).size;
  if (callCount > 3) evidence.push(`${callCount} call buttons in the main content (limit 3; the header and sticky bar don't count)`);
  return evidence.length ? [{ ruleId: "C22", level: "fail", message: "The page repeats itself", evidence: evidence.slice(0, 8) }] : [];
};

export const COPY_CHECKS: Record<string, PageCheck> = {
  C1: lexicon,
  C2: sentencePatterns,
  C3: emDashes,
  C4: headingsAndBullets,
  C7: h1ServiceAndPlace,
  C9: sloganHeadings,
  C10: readability,
  C12: vagueAttribution,
  C13: residue,
  C14: ukEnglish,
  C15: tone,
  C22: repetition,
};

export type { SiteContext };
