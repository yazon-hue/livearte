import type { Cheerio } from "cheerio";
import type { Element } from "domhandler";
import { BLOCKLISTS } from "../blocklists";
import { classOf, declarations, norm, plural } from "../parse";
import type { CheckResult, Finding, PageCheck, ParsedPage, SiteCheck } from "../types";

const uniq = <T>(xs: T[]) => [...new Set(xs)];
const BUTTONISH = 'button, input[type="submit"], input[type="button"], a[role="button"], a[class*="btn"], a[class*="button"], a[data-cta]';
const FIELD = 'input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="reset"]):not([type="image"]), select, textarea';
const labelText = (s: string) => norm(s).toLowerCase().replace(/[→›»>←‹«<]+/g, "").trim();

/* ───────────── layout ───────────── */

function heroOf(page: ParsedPage): Cheerio<Element> {
  const { $ } = page;
  const h1 = $("h1").first();
  const named = h1.closest('[class*="hero"],[id*="hero"]');
  if (named.length) return named as Cheerio<Element>;
  const named2 = $('[class*="hero"],[id*="hero"]').first();
  if (named2.length) return named2 as Cheerio<Element>;
  return h1.closest("section, header, main > div, body > div") as Cheerio<Element>;
}

function isCentred(page: ParsedPage, els: Cheerio<Element>[]): boolean {
  const classes = new Set<string>();
  for (const el of els) {
    const c = classOf(el);
    if (/(^|\s)(text-center|mx-auto text-center)(\s|$)/.test(c)) return true;
    if (/text-align\s*:\s*center/.test(el.attr("style") ?? "")) return true;
    c.split(/\s+/).filter(Boolean).forEach((x) => classes.add(x));
  }
  for (const sheet of page.css) {
    let centred = false;
    sheet.root.walkRules((rule) => {
      if (centred) return;
      const hits = [...classes].some((c) => rule.selector.includes(`.${c}`)) || /\bh1\b/.test(rule.selector);
      if (!hits) return;
      rule.walkDecls("text-align", (d) => {
        if (d.value.trim() === "center") centred = true;
      });
    });
    if (centred) return true;
  }
  return false;
}

/** L1 (blocker): no centred hero + pill badge + two adjacent buttons. */
export const defaultHero: PageCheck = (page) => {
  const { $ } = page;
  const hero = heroOf(page);
  const h1 = hero.find("h1").first();
  if (!h1.length) return [];
  const centred = isCentred(page, [hero, h1, h1.parent() as Cheerio<Element>]);
  const before = hero.find("*").toArray();
  const h1Index = before.indexOf(h1.get(0)!);
  const badge = before.slice(0, h1Index).some((el) => {
    const c = classOf($(el));
    return /(badge|pill|chip|rounded-full)/.test(c) && norm($(el).text()).length > 0 && norm($(el).text()).length < 60;
  });
  const buttons = hero.find(BUTTONISH).toArray().filter((el) => before.indexOf(el) > h1Index);
  const adjacent = buttons.some((b, i) => i > 0 && $(b).parent().get(0) === $(buttons[i - 1]!).parent().get(0));
  return centred && badge && adjacent
    ? [{ ruleId: "L1", level: "fail", message: "Default AI hero: centred, pill badge above the H1 and two buttons side by side" }]
    : [];
};

function signature(page: ParsedPage, el: Element, depth = 0): string {
  if (depth > 3) return "";
  const kids = page.$(el).children().toArray().slice(0, 6);
  return `${el.tagName}(${kids.map((k) => signature(page, k, depth + 1)).join(",")})`;
}

/** L2: at most one row of 3+ identical icon cards per page. */
export const cardRows: PageCheck = (page) => {
  const rows: string[] = [];
  page.$("body *").each((_, parent) => {
    const kids = page.$(parent).children().toArray();
    if (kids.length < 3) return;
    const sigs = kids.map((k) => signature(page, k));
    const counts = new Map<string, number>();
    sigs.forEach((s) => counts.set(s, (counts.get(s) ?? 0) + 1));
    for (const [sig, n] of counts) {
      if (n >= 3 && /(svg|img|i)\(/.test(sig) && /h[2-4]\(/.test(sig) && /p\(/.test(sig)) {
        rows.push(norm(page.$(parent).text()).slice(0, 60));
        break;
      }
    }
  });
  return rows.length > 1 ? [{ ruleId: "L2", level: "fail", message: `${rows.length} rows of identical icon cards (limit 1)`, evidence: rows }] : [];
};

/** L4 (blocker): no pricing grids, client-logo strips or bento dashboards the business can't evidence. */
export const fabricatedModules: PageCheck = (page) => {
  const { $ } = page;
  const m = BLOCKLISTS.fabricatedModuleMarkers;
  const evidence: string[] = [];
  $("[class],[id]").each((_, el) => {
    const s = `${classOf($(el))} ${($(el).attr("id") ?? "").toLowerCase()}`;
    for (const [kind, markers] of Object.entries(m)) {
      const hit = markers.find((x) => !x.includes(" ") && s.includes(x));
      if (hit) evidence.push(`${kind}: "${hit}"`);
    }
  });
  const text = page.text.toLowerCase();
  for (const [kind, markers] of Object.entries(m)) for (const x of markers) if (x.includes(" ") && text.includes(x)) evidence.push(`${kind}: "${x}"`);
  $("*").each((_, el) => {
    const logos = $(el).children("img").filter((_, img) => /logo/i.test(`${$(img).attr("alt") ?? ""} ${$(img).attr("src") ?? ""}`));
    if (logos.length >= 4) evidence.push(`logoStrip: ${logos.length} logos in a row`);
  });
  return evidence.length ? [{ ruleId: "L4", level: "fail", message: "Template modules a local business can't evidence", evidence: uniq(evidence).slice(0, 6) }] : [];
};

/* ───────────── buttons and navigation ───────────── */

/** B3: descriptive, verb-first labels; no Submit / Click here / Learn more. */
export const buttonLabels: PageCheck = (page) => {
  const { $ } = page;
  const banned = new Set(BLOCKLISTS.bannedButtonLabels);
  const bad: string[] = [];
  $(`${BUTTONISH}, a`).each((_, el) => {
    const t = labelText($(el).is("input") ? ($(el).attr("value") ?? "submit") : $(el).text());
    if (banned.has(t)) bad.push(t);
  });
  return bad.length ? [{ ruleId: "B3", level: "fail", message: "Vague button or link labels", evidence: uniq(bad) }] : [];
};

const primaryCta = (page: ParsedPage) =>
  page.$('[data-cta="primary"], [class*="btn-primary"], [class*="button-primary"], [class*="button--primary"], [class*="btn--primary"]').first();

/** B4: the primary CTA reads the same on every page. */
export const consistentCta: SiteCheck = (pages): CheckResult => {
  const labels = pages.map((p) => ({ page: p.path, text: labelText(primaryCta(p).text()) })).filter((l) => l.text);
  if (!labels.length) return { findings: [], skipped: [{ ruleId: "B4", reason: 'no primary CTA marked (use data-cta="primary")' }] };
  const distinct = uniq(labels.map((l) => l.text));
  return {
    findings: distinct.length > 1 ? [{ ruleId: "B4", level: "fail", message: "Primary CTA wording differs between pages", evidence: labels.map((l) => `${l.page}: "${l.text}"`) }] : [],
    skipped: [],
  };
};

/** B5: at most one primary and one secondary CTA in the hero. */
export const heroCtaCount: PageCheck = (page) => {
  const hero = heroOf(page);
  if (!hero.length) return [];
  const n = hero.find(BUTTONISH).filter((_, el) => !page.$(el).closest("nav").length).length;
  return n > 2 ? [{ ruleId: "B5", level: "fail", message: `${n} calls to action in the hero (limit 2)` }] : [];
};

/** B6 (blocker): focus is never removed without a visible :focus-visible replacement. */
export const visibleFocus: PageCheck = (page) => {
  const removed: string[] = [];
  let replacement = false;
  for (const { decl, selector } of declarations(page, /^outline(-style)?$|^box-shadow$/)) {
    if (/^outline/.test(decl.prop) && /^(none|0)(\s|$)/.test(decl.value.trim())) removed.push(selector);
    if (/:focus-visible|:focus-within/.test(selector) && !/^(none|0)/.test(decl.value.trim())) replacement = true;
  }
  page.$("[class]").each((_, el) => {
    const c = classOf(page.$(el));
    if (/(^|\s)(focus:)?outline-none(\s|$)/.test(c) && !/focus-visible:(ring|outline)/.test(c)) removed.push(`class "${c.slice(0, 50)}"`);
  });
  return removed.length && !replacement
    ? [{ ruleId: "B6", level: "fail", message: "Focus outline removed with no :focus-visible style", evidence: uniq(removed).slice(0, 6) }]
    : [];
};

/** B7 (blocker): a sticky header needs scroll-padding-top so focused elements aren't hidden under it. */
export const focusNotObscured: PageCheck = (page) => {
  let sticky = false;
  for (const { decl, selector } of declarations(page, /^position$/)) {
    if (/sticky|fixed/.test(decl.value) && /header|nav|banner|top-?bar/i.test(selector)) sticky = true;
  }
  page.$("header, nav, [role=banner]").each((_, el) => {
    const c = classOf(page.$(el));
    if (/(^|\s)(sticky|fixed)(\s|$)/.test(c) && /top-0/.test(c)) sticky = true;
  });
  if (!sticky) return [];
  const padded = [...declarations(page, /^scroll-padding(-top|-block-start|-block)?$/)].length > 0 || /scroll-pt-/.test(page.$("html").attr("class") ?? "");
  return padded ? [] : [{ ruleId: "B7", level: "fail", message: "Sticky header without scroll-padding-top: it can hide focused elements" }];
};

/** N3: navigation labels carry information scent. */
export const navLabels: PageCheck = (page) => {
  const banned = new Set(BLOCKLISTS.bannedNavLabels);
  const bad = page.$("nav a, header a").map((_, el) => labelText(page.$(el).text())).get().filter((t: string) => banned.has(t));
  return bad.length ? [{ ruleId: "N3", level: "fail", message: "Vague navigation labels", evidence: uniq(bad) }] : [];
};

/** N5: trades show a tappable +44 phone number in the header. */
export const headerPhone: PageCheck = (page, ctx) => {
  if (ctx.sector !== "trades") return [];
  const ok = page.$('header a[href^="tel:+44"], [role="banner"] a[href^="tel:+44"]').filter((_, el) => (page.$(el).text().match(/\d/g) ?? []).length >= 8).length;
  return ok ? [] : [{ ruleId: "N5", level: "fail", message: "No visible tap-to-call +44 number in the header" }];
};

/* ───────────── images and performance ───────────── */

const srcOf = (page: ParsedPage, el: Element) => (page.$(el).attr("src") ?? "").toLowerCase();
const basename = (s: string) => s.split(/[?#]/)[0]!.split("/").pop() ?? s;

/** I7: stock or AI provenance markers in image files; images reused across sections. */
export const imageProvenance: PageCheck = (page) => {
  const evidence: string[] = [];
  const markers = BLOCKLISTS.stockImageMarkers;
  const seen = new Map<string, number>();
  page.$("img, source").each((_, el) => {
    const all = `${page.$(el).attr("src") ?? ""} ${page.$(el).attr("srcset") ?? ""}`.toLowerCase();
    const hit = markers.find((m) => all.includes(m));
    if (hit) evidence.push(`"${hit}" in ${basename(all.trim().split(/\s/)[0] ?? "")}`);
    if (el.tagName === "img") {
      const b = basename(srcOf(page, el));
      if (b && !/logo|icon|\.svg$/.test(b)) seen.set(b, (seen.get(b) ?? 0) + 1);
    }
  });
  for (const [b, n] of seen) if (n > 1) evidence.push(`${b} used ${n} times`);
  const cssUrls = [
    ...[...declarations(page, /^background(-image)?$/)].map(({ decl }) => decl.value),
    ...page.$("[style]").map((_, el) => page.$(el).attr("style") ?? "").get(),
  ].join(" ").toLowerCase();
  const cssHit = markers.find((m) => new RegExp(`url\\([^)]*${m.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`).test(cssUrls));
  if (cssHit) evidence.push(`"${cssHit}" image in CSS`);
  return evidence.length ? [{ ruleId: "I7", level: "fail", message: "Image provenance problems", evidence: uniq(evidence).slice(0, 6) }] : [];
};

/** I8 (blocker): every image has meaningful alt text (or alt="" if decorative). */
export const altText: PageCheck = (page) => {
  const bad: string[] = [];
  page.$("img").each((_, el) => {
    const $el = page.$(el);
    const alt = $el.attr("alt");
    const file = basename(srcOf(page, el));
    if (alt === undefined) return void bad.push(`${file}: no alt`);
    const a = alt.trim().toLowerCase();
    const link = $el.closest("a");
    if (!a && link.length && !norm(link.text())) bad.push(`${file}: linked image with empty alt`);
    if (a && (a === file || a === file.replace(/\.\w+$/, "") || /^(image|photo|picture|img|graphic)$/.test(a) || /^(an? )?(image|photo|picture) of\b/.test(a))) bad.push(`${file}: alt "${alt}"`);
  });
  return bad.length ? [{ ruleId: "I8", level: "fail", message: `${plural(bad.length, "image")} with missing or meaningless alt text`, evidence: bad.slice(0, 8) }] : [];
};

/**
 * I9: a photo space (on a preview, where the customer hasn't supplied enough photos) says which
 * photo goes there. Spaces are reported as a warning: the publish step refuses a site that still has any.
 */
export const photoSpaces: PageCheck = (page) => {
  const spaces = page.$("[data-photo-slot]");
  if (!spaces.length) return [];
  const unnamed: string[] = [];
  spaces.each((_, el) => {
    const label = norm(page.$(el).text());
    if (label.split(" ").filter(Boolean).length < 3) unnamed.push(label ? `"${label}"` : "(no label)");
  });
  const findings: Finding[] = [{ ruleId: "I9", level: "warn", message: `${plural(spaces.length, "photo space")} waiting for the customer's photos (must be filled before going live)` }];
  if (unnamed.length) findings.push({ ruleId: "I9", level: "fail", message: "Photo space that doesn't say which photo goes there", evidence: unnamed.slice(0, 6) });
  return findings;
};

function lcpCandidate(page: ParsedPage): Element | undefined {
  const hero = heroOf(page);
  const inHero = hero.find("img").toArray().filter((el) => !/logo/i.test(srcOf(page, el)));
  if (inHero[0]) return inHero[0];
  // A text-led hero (rule I5's fallback): the headline is the LCP element, and later images stay lazy.
  if (hero.length && hero.find("h1").length) return undefined;
  return page.$("main img, body img").toArray().find((el) => !/logo|icon/i.test(srcOf(page, el)) && !page.$(el).closest("header,nav,footer").length);
}

/** P1 (blocker): the hero image is a real <img>, high priority and never lazy-loaded. */
export const lcpImage: PageCheck = (page) => {
  const findings: Finding[] = [];
  const hero = heroOf(page);
  const lcp = lcpCandidate(page);
  const heroHasBg =
    /background(-image)?\s*:[^;]*url\(/.test(hero.attr("style") ?? "") ||
    [...declarations(page, /^background(-image)?$/)].some(({ decl, selector }) => /url\(/.test(decl.value) && /hero/i.test(selector));
  if (heroHasBg && !hero.find("img").length) findings.push({ ruleId: "P1", level: "fail", message: "Hero image is a CSS background (the browser finds it late)" });
  if (lcp) {
    const $l = page.$(lcp);
    if ($l.attr("loading") === "lazy") findings.push({ ruleId: "P1", level: "fail", message: `Hero image ${basename(srcOf(page, lcp))} is lazy-loaded` });
    if ($l.attr("fetchpriority") !== "high") findings.push({ ruleId: "P1", level: "fail", message: `Hero image ${basename(srcOf(page, lcp))} lacks fetchpriority="high"` });
  }
  const high = page.$('[fetchpriority="high"]').length;
  if (high > 2) findings.push({ ruleId: "P1", level: "fail", message: `${high} high-priority images (limit 2)` });
  return findings;
};

/** P2: below-the-fold images are lazy-loaded. */
export const lazyBelowFold: PageCheck = (page) => {
  const lcp = lcpCandidate(page);
  const hero = heroOf(page).get(0);
  const eager = page.$("img").toArray().filter((el) => {
    if (el === lcp) return false;
    const $el = page.$(el);
    if ($el.closest("header").length || (hero && $el.closest(hero as never).length)) return false;
    return $el.attr("loading") !== "lazy";
  });
  return eager.length
    ? [{ ruleId: "P2", level: "fail", message: `${plural(eager.length, "below-the-fold image")} not lazy-loaded`, evidence: eager.map((el) => basename(srcOf(page, el))).slice(0, 6) }]
    : [];
};

/** P3: every image reserves its space (width and height, or aspect-ratio). */
export const reservedSpace: PageCheck = (page) => {
  const bad = page.$("img").toArray().filter((el) => {
    const $el = page.$(el);
    return !($el.attr("width") && $el.attr("height")) && !/aspect-ratio/.test($el.attr("style") ?? "");
  });
  return bad.length
    ? [{ ruleId: "P3", level: "fail", message: `${plural(bad.length, "image")} without width and height (layout shift)`, evidence: bad.map((el) => basename(srcOf(page, el))).slice(0, 6) }]
    : [];
};

/** P4: photos served as AVIF/WebP with responsive srcset; logos and icons as SVG. */
export const modernFormats: PageCheck = (page) => {
  const bad: string[] = [];
  page.$("img").each((_, el) => {
    const $el = page.$(el);
    const src = srcOf(page, el);
    const file = basename(src);
    if (!/\.(jpe?g|png)$/.test(file.split("?")[0] ?? "")) return;
    if (/logo|icon/.test(file)) return void bad.push(`${file}: logo/icon should be SVG`);
    const picture = $el.parent("picture");
    const modern = picture.find('source[type="image/avif"], source[type="image/webp"]').length > 0;
    const responsive = /\d+w/.test($el.attr("srcset") ?? "") || picture.find("source[srcset]").toArray().some((s) => /\d+w/.test(page.$(s).attr("srcset") ?? ""));
    if (!modern) bad.push(`${file}: no AVIF/WebP source`);
    else if (!responsive) bad.push(`${file}: no width-based srcset`);
  });
  return bad.length ? [{ ruleId: "P4", level: "fail", message: "Images not in modern, responsive formats", evidence: bad.slice(0, 6) }] : [];
};

/** P6: map embeds are lazy-loaded. */
export const lightMaps: PageCheck = (page) => {
  const bad = page.$("iframe").toArray().filter((el) => /google\.[^/]+\/maps|maps\.google/.test(srcOf(page, el)) && page.$(el).attr("loading") !== "lazy");
  return bad.length ? [{ ruleId: "P6", level: "fail", message: "Map embed loads eagerly (use loading=\"lazy\" or a facade)" }] : [];
};

/* ───────────── forms ───────────── */

function labelFor(page: ParsedPage, el: Element): string | null {
  const $el = page.$(el);
  const id = $el.attr("id");
  if (id) {
    const l = page.$(`label[for="${id}"]`);
    if (l.length) return norm(l.text());
  }
  const wrap = $el.closest("label");
  if (wrap.length) return norm(wrap.text());
  const by = $el.attr("aria-labelledby");
  if (by) return norm(by.split(/\s+/).map((x) => page.$(`#${x}`).text()).join(" "));
  return null;
}

const forms = (page: ParsedPage) => page.$("form").toArray().filter((f) => page.$(f).attr("role") !== "search" && page.$(f).find(FIELD).length > 1);

/** F1: lead forms have at most six visible inputs. */
export const shortForms: PageCheck = (page) => {
  const findings: Finding[] = [];
  for (const f of forms(page)) {
    const names = new Set<string>();
    page.$(f).find(FIELD).each((i, el) => {
      const type = page.$(el).attr("type") ?? "";
      if (type === "checkbox") return;
      names.add(type === "radio" ? `radio:${page.$(el).attr("name")}` : `f${i}`);
    });
    if (names.size > 6) findings.push({ ruleId: "F1", level: "fail", message: `Form with ${names.size} inputs (limit 6)` });
  }
  return findings;
};

/** F2 (blocker): every field has a visible label. */
export const visibleLabels: PageCheck = (page) => {
  const bad: string[] = [];
  page.$("form").find(FIELD).each((_, el) => {
    if (labelFor(page, el) === null || labelFor(page, el) === "") bad.push(page.$(el).attr("name") ?? page.$(el).attr("placeholder") ?? el.tagName);
  });
  return bad.length ? [{ ruleId: "F2", level: "fail", message: `${plural(bad.length, "field")} without a visible label`, evidence: bad.slice(0, 8) }] : [];
};

/** F3: required fields marked, and optional ones say "(optional)". */
export const requiredMarked: PageCheck = (page) => {
  const bad: string[] = [];
  for (const f of forms(page)) {
    const fields = page.$(f).find(FIELD).toArray().filter((el) => page.$(el).attr("type") !== "checkbox");
    const anyRequired = fields.some((el) => page.$(el).attr("required") !== undefined);
    for (const el of fields) {
      const label = (labelFor(page, el) ?? "").toLowerCase();
      const required = page.$(el).attr("required") !== undefined;
      if (required && !/\*|required/.test(label)) bad.push(`"${label || page.$(el).attr("name")}" is required but not marked`);
      if (!required && anyRequired && !/optional/.test(label)) bad.push(`"${label || page.$(el).attr("name")}" is optional but not marked`);
    }
  }
  return bad.length ? [{ ruleId: "F3", level: "fail", message: "Required/optional fields not marked", evidence: bad.slice(0, 8) }] : [];
};

/** A field for the person's own name (not "dog's name", "company name"…). */
function isPersonName(name?: string, id?: string, label?: string | null): boolean {
  const attr = /^(name|full[-_]?name|your[-_]?name|contact[-_]?name)$/i;
  return attr.test(name ?? "") || attr.test(id ?? "") || /^(your |full )?name\b(?!\s+(of|and))/i.test((label ?? "").trim());
}

/** F5: correct input types and autocomplete. */
export const inputTypes: PageCheck = (page) => {
  const bad: string[] = [];
  page.$("form").find("input").each((_, el) => {
    const $el = page.$(el);
    const key = `${$el.attr("name") ?? ""} ${$el.attr("id") ?? ""} ${labelFor(page, el) ?? ""}`.toLowerCase();
    const type = $el.attr("type") ?? "text";
    const ac = $el.attr("autocomplete") ?? "";
    if (/phone|tel\b|mobile/.test(key) && (type !== "tel" || !ac.includes("tel"))) bad.push(`phone field: type="${type}" autocomplete="${ac}"`);
    else if (/e-?mail/.test(key) && (type !== "email" || !ac.includes("email"))) bad.push(`email field: type="${type}" autocomplete="${ac}"`);
    else if (/post\s?code|postal|zip/.test(key) && !ac.includes("postal-code")) bad.push(`postcode field: autocomplete="${ac}"`);
    else if (isPersonName($el.attr("name"), $el.attr("id"), labelFor(page, el)) && type === "text" && !/name/.test(ac)) bad.push(`name field: autocomplete="${ac}"`);
  });
  return bad.length ? [{ ruleId: "F5", level: "fail", message: "Inputs missing the right type or autocomplete", evidence: uniq(bad) }] : [];
};

const CONSENT = /marketing|newsletter|offers|updates|consent|agree|privacy|terms|gdpr|data/i;

/** F8 (blocker): privacy notice by submit; marketing opt-in never pre-ticked. */
export const privacyAndConsent: PageCheck = (page) => {
  const findings: Finding[] = [];
  for (const f of forms(page)) {
    const $f = page.$(f);
    const personal = $f.find('input[type="email"], input[type="tel"], input[name*="email" i], input[name*="phone" i], input[name*="name" i]').length > 0;
    const container = $f.closest("section").length ? $f.closest("section") : $f;
    const privacy = container.find("a").toArray().some((a) => /privacy/i.test(`${page.$(a).attr("href") ?? ""} ${page.$(a).text()}`));
    if (personal && !privacy) findings.push({ ruleId: "F8", level: "fail", message: "Form collects personal data with no privacy notice link" });
    $f.find('input[type="checkbox"][checked]').each((_, el) => {
      if (CONSENT.test(labelFor(page, el) ?? "")) findings.push({ ruleId: "F8", level: "fail", message: "Pre-ticked consent or marketing box", evidence: [labelFor(page, el) ?? ""] });
    });
  }
  return findings;
};

/** F9: no mandatory consent tick just to send an enquiry. */
export const noForcedConsent: PageCheck = (page) => {
  const bad = page.$('form input[type="checkbox"][required]').toArray().map((el) => labelFor(page, el) ?? "").filter((l) => CONSENT.test(l));
  return bad.length ? [{ ruleId: "F9", level: "fail", message: "Mandatory consent checkbox on an enquiry form", evidence: bad }] : [];
};

/** F12: phone links are E.164 (+44). */
export const phoneLinks: PageCheck = (page) => {
  const bad = page.$('a[href^="tel:"]').map((_, el) => page.$(el).attr("href") ?? "").get().filter((h: string) => !/^tel:\+44\d{9,10}$/.test(h.replace(/[\s-]/g, "")));
  return bad.length ? [{ ruleId: "F12", level: "fail", message: "Phone links not in +44 format", evidence: uniq(bad) }] : [];
};

/* ───────────── trust, legal and structured data ───────────── */

function jsonLd(page: ParsedPage): unknown[] {
  const out: unknown[] = [];
  page.$('script[type="application/ld+json"]').each((_, el) => {
    try {
      const data = JSON.parse(page.$(el).text()) as unknown;
      const graph = (data as { "@graph"?: unknown[] })["@graph"];
      out.push(...(Array.isArray(data) ? data : graph ?? [data]));
    } catch {
      out.push({ "@invalid": true });
    }
  });
  return out;
}

function hasKey(obj: unknown, keys: string[]): boolean {
  if (!obj || typeof obj !== "object") return false;
  return Object.entries(obj).some(([k, v]) => keys.includes(k) || hasKey(v, keys));
}

/** R4: no self-serving review markup. */
export const reviewSchema: PageCheck = (page) =>
  jsonLd(page).some((n) => hasKey(n, ["aggregateRating", "review", "reviews"])) || page.$('[itemprop="aggregateRating"], [itemprop="review"]').length
    ? [{ ruleId: "R4", level: "fail", message: "Review or rating markup for the business's own testimonials" }]
    : [];

/** R5 (blocker): limited companies show their statutory details in the footer of every page. */
export const companyDisclosure: PageCheck = (page, ctx): CheckResult => {
  const c = ctx.company;
  if (!c) return { findings: [], skipped: [{ ruleId: "R5", reason: "brief doesn't record the legal form" }] };
  if (!["ltd", "llp", "plc"].includes(c.legalForm)) return { findings: [], skipped: [] };
  if (!c.number || !c.registeredName || !c.registeredIn || !c.registeredOfficePostcode) {
    return { findings: [{ ruleId: "R5", level: "fail", message: "Company details missing from the brief, so the footer can't be verified" }], skipped: [] };
  }
  const footer = norm(page.$("footer").text()).toLowerCase();
  const missing = [
    !footer.includes(c.registeredName.toLowerCase()) && "registered name",
    !footer.replace(/\s/g, "").includes(c.number.toLowerCase()) && "company number",
    !footer.includes(`registered in ${c.registeredIn.toLowerCase()}`) && `"registered in ${c.registeredIn}"`,
    !footer.replace(/\s/g, "").includes(c.registeredOfficePostcode.toLowerCase().replace(/\s/g, "")) && "registered office",
  ].filter(Boolean) as string[];
  return { findings: missing.length ? [{ ruleId: "R5", level: "fail", message: `Footer is missing: ${missing.join(", ")}` }] : [], skipped: [] };
};

/** R8: the phone number is identical everywhere (links and structured data). */
export const consistentNap: PageCheck = (page, ctx): CheckResult => {
  if (!ctx.phoneE164) return { findings: [], skipped: [{ ruleId: "R8", reason: "brief has no phone number" }] };
  const want = ctx.phoneE164.replace(/\D/g, "");
  const seen = [
    ...page.$('a[href^="tel:"]').map((_, el) => page.$(el).attr("href") ?? "").get(),
    ...jsonLd(page).map((n) => (n as { telephone?: string }).telephone).filter((t): t is string => !!t),
  ];
  const wrong = seen.filter((s: string) => s.replace(/\D/g, "").replace(/^0/, "44") !== want);
  return { findings: wrong.length ? [{ ruleId: "R8", level: "fail", message: "Phone number differs from the brief", evidence: uniq(wrong) }] : [], skipped: [] };
};

const NON_LOCAL_TYPES = /^(Organization|WebSite|WebPage|BreadcrumbList|FAQPage|ImageObject|Person|Service|Offer|ItemList)$/;

/** R9: LocalBusiness JSON-LD on the home page with the details Google uses. */
export const localBusinessSchema: PageCheck = (page, ctx) => {
  if (page.kind !== "home") return [];
  const nodes = jsonLd(page).filter((n) => {
    const t = (n as { "@type"?: string | string[] })["@type"];
    const types = Array.isArray(t) ? t : t ? [t] : [];
    return types.length > 0 && types.some((x) => !NON_LOCAL_TYPES.test(x));
  }) as Record<string, unknown>[];
  if (!nodes.length) return [{ ruleId: "R9", level: "fail", message: "No LocalBusiness structured data on the home page" }];
  const n = nodes[0]!;
  const problems: string[] = [];
  const findings: Finding[] = [];
  if (n["@type"] === "LocalBusiness") findings.push({ ruleId: "R9", level: "warn", message: "Use the most specific LocalBusiness subtype (e.g. Plumber, Restaurant)" });
  if (!String(n.telephone ?? "").startsWith("+44")) problems.push("telephone with +44");
  const geo = n.geo as { latitude?: number | string; longitude?: number | string } | undefined;
  const decimals = (v: unknown) => (String(v ?? "").split(".")[1] ?? "").length;
  if (!geo || decimals(geo.latitude) < 5 || decimals(geo.longitude) < 5) problems.push("geo to 5+ decimals");
  if (!n.openingHoursSpecification) problems.push("openingHoursSpecification");
  if (ctx.sector === "restaurant" && (!n.servesCuisine || !n.menu)) problems.push("servesCuisine and menu");
  if (problems.length) findings.push({ ruleId: "R9", level: "fail", message: `LocalBusiness data missing: ${problems.join(", ")}` });
  return findings;
};

export const MARKUP_CHECKS: Record<string, PageCheck> = {
  L1: defaultHero,
  L2: cardRows,
  L4: fabricatedModules,
  B3: buttonLabels,
  B5: heroCtaCount,
  B6: visibleFocus,
  B7: focusNotObscured,
  N3: navLabels,
  N5: headerPhone,
  I7: imageProvenance,
  I8: altText,
  I9: photoSpaces,
  P1: lcpImage,
  P2: lazyBelowFold,
  P3: reservedSpace,
  P4: modernFormats,
  P6: lightMaps,
  F1: shortForms,
  F2: visibleLabels,
  F3: requiredMarked,
  F5: inputTypes,
  F8: privacyAndConsent,
  F9: noForcedConsent,
  F12: phoneLinks,
  R4: reviewSchema,
  R5: companyDisclosure,
  R8: consistentNap,
  R9: localBusinessSchema,
};

export const SITE_CHECKS: Record<string, SiteCheck> = { B4: consistentCta };
