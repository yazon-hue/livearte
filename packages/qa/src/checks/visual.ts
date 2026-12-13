import { converter, parse } from "culori";
import { BLOCKLISTS } from "../blocklists";
import { classOf, declarations, resolveVars } from "../parse";
import type { Finding, PageCheck, ParsedPage } from "../types";

const toOklch = converter("oklch");
const COLOUR_TOKEN = /#[0-9a-f]{3,8}\b|(?:rgba?|hsla?|oklch|oklab|lab|lch|hwb)\([^)]*\)/gi;
const TIER_A = new Set(BLOCKLISTS.fonts.tierA);
const TIER_B = new Set(BLOCKLISTS.fonts.tierB);
const GENERIC = new Set(BLOCKLISTS.genericFontFamilies);
const uniq = <T>(xs: T[]) => [...new Set(xs)];

export function oklchOf(colour: string): { l: number; c: number; h: number | undefined } | null {
  const parsed = parse(colour);
  if (!parsed) return null;
  const o = toOklch(parsed);
  return o ? { l: o.l, c: o.c, h: o.h } : null;
}

/* ───────────── fonts ───────────── */

const familyList = (value: string) =>
  value.split(",").map((f) => f.trim().replace(/^['"]|['"]$/g, "").toLowerCase()).filter(Boolean);

function fontFamilyFromShorthand(value: string): string | null {
  const m = value.match(/(?:^|\s)[\d.]+(?:px|rem|em|%|pt|vw|vh)?(?:\/[\w.%-]+)?\s+(.+)$/);
  return m?.[1] ?? null;
}

interface FontUse {
  first: string;
  selector: string;
}

function fontUses(page: ParsedPage): FontUse[] {
  const uses: FontUse[] = [];
  for (const { decl, selector } of declarations(page, /^(font-family|font|--font[\w-]*)$/)) {
    let value = resolveVars(page, decl.value);
    if (decl.prop === "font") value = fontFamilyFromShorthand(value) ?? "";
    if (decl.prop.startsWith("--") && !/[a-z]/i.test(value)) continue;
    const first = familyList(value)[0];
    if (first && !first.startsWith("var(")) uses.push({ first, selector: decl.prop.startsWith("--") ? decl.prop : selector });
  }
  return uses;
}

function googleFonts(page: ParsedPage): { family: string; weights: string[] }[] {
  const out: { family: string; weights: string[] }[] = [];
  page.$('link[href*="fonts.googleapis.com"]').each((_, el) => {
    const href = page.$(el).attr("href") ?? "";
    for (const m of href.matchAll(/family=([^&:]+)(?::([^&]+))?/g)) {
      const family = decodeURIComponent((m[1] ?? "").replace(/\+/g, " ")).toLowerCase();
      const axis = m[2] ?? "";
      const weights = axis.includes("..") ? ["variable"] : (axis.split("@")[1] ?? "400").split(";").map((w) => w.split(",").pop() ?? w);
      out.push({ family, weights: uniq(weights) });
    }
  });
  return out;
}

function fontFaces(page: ParsedPage): { family: string; weight: string }[] {
  const out: { family: string; weight: string }[] = [];
  for (const sheet of page.css) {
    sheet.root.walkAtRules("font-face", (rule) => {
      let family = "";
      let weight = "400";
      rule.walkDecls((d) => {
        if (d.prop === "font-family") family = familyList(d.value)[0] ?? "";
        if (d.prop === "font-weight") weight = /\s/.test(d.value.trim()) ? "variable" : d.value.trim();
      });
      if (family) out.push({ family, weight });
    });
  }
  return out;
}

const tailwindSansDefault = (page: ParsedPage) =>
  page.$('[class*="font-sans"], body, html').filter((_, el) => /(^|\s)font-sans(\s|$)/.test(classOf(page.$(el)))).length > 0;

/** T1: no Tier A font as the main family for body, headings or buttons. */
export const fontDefaults: PageCheck = (page) => {
  const uses = fontUses(page);
  const key = uses.filter((u) => /(^|[\s,>+~])(html|body|:root|\*|h1|button)\b|^\*$|\.btn|--font-(body|sans|base|text|heading|display)/.test(u.selector));
  const bad = key.filter((u) => TIER_A.has(u.first)).map((u) => `${u.selector}: ${u.first}`);
  const loaded = googleFonts(page).filter((g) => TIER_A.has(g.family)).map((g) => `Google Fonts loads ${g.family}`);
  const findings: Finding[] = [];
  if (bad.length || loaded.length) findings.push({ ruleId: "T1", level: "fail", message: "Default (Tier A) font used as a main family", evidence: uniq([...bad, ...loaded]) });
  else if (uses.length === 0 && [...declarations(page, /^font(-family)?$/)].length === 0) {
    findings.push({
      ruleId: "T1",
      level: "fail",
      message: tailwindSansDefault(page) ? "Tailwind's default system font stack is the only font" : "No font chosen: the browser default is in use",
    });
  }
  return findings;
};

/** T2: Tier B fonts only with a written rationale in DESIGN.md. */
export const fontSecondOrder: PageCheck = (page, ctx) => {
  const used = uniq([...fontUses(page).map((u) => u.first), ...googleFonts(page).map((g) => g.family), ...fontFaces(page).map((f) => f.family)]);
  const unexplained = used.filter((f) => TIER_B.has(f) && !ctx.fontRationale?.[f]);
  return unexplained.length
    ? [{ ruleId: "T2", level: "fail", message: "Second-order AI font with no rationale in DESIGN.md", evidence: unexplained }]
    : [];
};

/** T7: uppercase text is tracked (letter-spacing ≥ 0.05em). */
export const capsTracking: PageCheck = (page) => {
  const bad: string[] = [];
  for (const sheet of page.css) {
    sheet.root.walkRules((rule) => {
      let upper = false;
      let tracking = 0;
      rule.walkDecls((d) => {
        if (d.prop === "text-transform" && d.value.trim() === "uppercase") upper = true;
        if (d.prop === "letter-spacing") {
          const v = resolveVars(page, d.value);
          const m = v.match(/(-?[\d.]+)(em|rem|px)/);
          if (m) tracking = m[2] === "px" ? Number(m[1]) / 16 : Number(m[1]);
        }
      });
      if (upper && tracking < 0.05) bad.push(rule.selector);
    });
  }
  page.$("[class]").each((_, el) => {
    const c = classOf(page.$(el));
    if (/(^|\s)uppercase(\s|$)/.test(c) && !/tracking-(wide|wider|widest|\[)/.test(c)) bad.push(`<${el.tagName} class="${c.slice(0, 60)}">`);
  });
  return bad.length ? [{ ruleId: "T7", level: "fail", message: "Uppercase text without letter-spacing ≥0.05em", evidence: uniq(bad).slice(0, 8) }] : [];
};

/** T9: at most 2 families (3 if one is mono) and at most 4 weights loaded. */
export const fontRestraint: PageCheck = (page) => {
  const families = uniq([...fontUses(page).map((u) => u.first), ...googleFonts(page).map((g) => g.family), ...fontFaces(page).map((f) => f.family)]).filter(
    (f) => !GENERIC.has(f),
  );
  const findings: Finding[] = [];
  const mono = families.some((f) => /mono|code/.test(f));
  if (families.length > 3 || (families.length === 3 && !mono)) {
    findings.push({ ruleId: "T9", level: "fail", message: `${families.length} font families (limit 2, or 3 with a mono)`, evidence: families });
  }
  const weights = uniq([
    ...googleFonts(page).flatMap((g) => g.weights.map((w) => `${g.family} ${w}`)),
    ...fontFaces(page).map((f) => `${f.family} ${f.weight}`),
  ]);
  if (weights.length > 4) findings.push({ ruleId: "T9", level: "fail", message: `${weights.length} font weights loaded (limit 4)`, evidence: weights });
  return findings;
};

/** T10: font sizes in rem (no px), so text scales with the user's settings. */
export const scalableType: PageCheck = (page) => {
  const bad: string[] = [];
  for (const { decl, selector } of declarations(page, /^(font-size|font)$/)) {
    const v = decl.prop === "font" ? decl.value.split(/\s+/).find((t) => /^[\d.]+px(\/|$)/.test(t)) ?? "" : decl.value;
    if (/\d(\.\d+)?px/.test(v)) bad.push(`${selector}: ${decl.prop} ${decl.value}`);
  }
  return bad.length ? [{ ruleId: "T10", level: "fail", message: "Font sizes in px", evidence: bad.slice(0, 8) }] : [];
};

/* ───────────── colour ───────────── */

function gradientsIn(page: ParsedPage): { where: string; value: string }[] {
  const out: { where: string; value: string }[] = [];
  for (const { decl, selector } of declarations(page)) {
    const v = resolveVars(page, decl.value);
    if (/gradient\(/i.test(v)) out.push({ where: selector || decl.prop, value: v });
  }
  page.$("[style]").each((_, el) => {
    const v = page.$(el).attr("style") ?? "";
    if (/gradient\(/i.test(v)) out.push({ where: `<${el.tagName} style>`, value: v });
  });
  return out;
}

const INDIGO_DEFAULTS = ["#6366f1", "#4f46e5", "#4338ca", "#818cf8", "#8b5cf6", "#7c3aed", "#6d28d9", "#a855f7", "#9333ea", "#7e22ce", "#a78bfa", "#c084fc"];
const SHADCN_PRIMARY_DEFAULTS = ["222.2 47.4% 11.2%", "240 5.9% 10%", "oklch(0.205 0 0)", "oklch(0.21 0.006 285.885)"];

/** K1 (blocker): no indigo/violet gradient, Tailwind indigo/violet defaults or an unchanged shadcn palette. */
export const purpleDefault: PageCheck = (page) => {
  const evidence: string[] = [];
  for (const g of gradientsIn(page)) {
    const hues = (g.value.match(COLOUR_TOKEN) ?? []).map(oklchOf).filter((o): o is NonNullable<typeof o> => !!o && o.c >= 0.04);
    if (hues.length >= 2 && hues.every((o) => o.h !== undefined && o.h >= 255 && o.h <= 315)) evidence.push(`indigo/violet gradient on ${g.where}`);
  }
  const allCss = page.css.map((s) => s.root.toString().toLowerCase()).join("\n") + (page.$.html() ?? "").toLowerCase();
  for (const hex of INDIGO_DEFAULTS) if (allCss.includes(hex)) evidence.push(`Tailwind indigo/violet default ${hex}`);
  page.$("[class]").each((_, el) => {
    const c = classOf(page.$(el));
    if (/(^|\s)(bg-gradient-to|bg-linear-to)-/.test(c) && /(from|via|to)-(indigo|violet|purple|fuchsia)-/.test(c)) evidence.push(`Tailwind gradient classes "${c.slice(0, 80)}"`);
    else if (/(^|\s)(bg|text|border|from|to)-(indigo|violet)-\d00/.test(c)) evidence.push(`Tailwind indigo/violet class "${c.slice(0, 60)}"`);
  });
  let shadcn = 0;
  let primaryDefault = false;
  for (const { decl } of declarations(page, /^--/)) {
    if (["--card-foreground", "--popover", "--muted-foreground", "--accent-foreground", "--destructive"].includes(decl.prop)) shadcn++;
    if (decl.prop === "--primary" && SHADCN_PRIMARY_DEFAULTS.includes(decl.value.trim())) primaryDefault = true;
  }
  if (shadcn >= 4 && primaryDefault) evidence.push("unchanged shadcn/ui palette");
  return evidence.length ? [{ ruleId: "K1", level: "fail", message: "Default AI purple/indigo palette", evidence: uniq(evidence).slice(0, 8) }] : [];
};

/** K2: no gradient-filled heading text. */
export const gradientText: PageCheck = (page) => {
  const bad: string[] = [];
  for (const sheet of page.css) {
    sheet.root.walkRules((rule) => {
      let clip = false;
      let gradient = false;
      rule.walkDecls((d) => {
        if (/background-clip$/.test(d.prop) && d.value.includes("text")) clip = true;
        if (/^background(-image)?$/.test(d.prop) && /gradient\(/.test(resolveVars(page, d.value))) gradient = true;
      });
      if (clip && gradient) bad.push(rule.selector);
    });
  }
  page.$("[class]").each((_, el) => {
    const c = classOf(page.$(el));
    if (/(^|\s)bg-clip-text(\s|$)/.test(c) && /text-transparent/.test(c)) bad.push(`<${el.tagName} class="${c.slice(0, 60)}">`);
  });
  return bad.length ? [{ ruleId: "K2", level: "fail", message: "Gradient-filled text", evidence: uniq(bad) }] : [];
};

/** K3: no glow orbs or blobs; backdrop blur only with a recorded reason. */
export const orbsAndGlass: PageCheck = (page, ctx) => {
  const evidence: string[] = [];
  for (const { decl, selector } of declarations(page, /^(-webkit-)?(backdrop-)?filter$/)) {
    const m = decl.value.match(/blur\(\s*([\d.]+)(px|rem)/);
    if (!m) continue;
    const px = m[2] === "rem" ? Number(m[1]) * 16 : Number(m[1]);
    if (decl.prop.includes("backdrop") && !ctx.backdropBlurRationale) evidence.push(`backdrop blur on ${selector}`);
    if (!decl.prop.includes("backdrop") && px >= 24) evidence.push(`${px}px blur (glow orb) on ${selector}`);
  }
  page.$("[class]").each((_, el) => {
    const c = classOf(page.$(el));
    if (/(^|\s)blur-(2xl|3xl|\[\d{2,}px\])/.test(c)) evidence.push(`blurred element "${c.slice(0, 60)}"`);
    if (/(^|\s)backdrop-blur/.test(c) && !ctx.backdropBlurRationale) evidence.push(`backdrop blur "${c.slice(0, 60)}"`);
  });
  return evidence.length ? [{ ruleId: "K3", level: "fail", message: "Glow orbs, blobs or unexplained glass blur", evidence: uniq(evidence).slice(0, 8) }] : [];
};

/* ───────────── spacing and radius ───────────── */

const SPACING_SCALE = new Set([0, 1, 2, 4, 8, 12, 16, 24, 32, 48, 64, 96, 128]);

/** L5: margins, padding and gaps on the 4/8 scale. */
export const spacingScale: PageCheck = (page) => {
  const off: string[] = [];
  for (const { decl, selector, isTokens } of declarations(page, /^(margin|padding|gap|row-gap|column-gap)(-(top|right|bottom|left|inline|block)(-(start|end))?)?$|^--space/)) {
    if (isTokens && !decl.prop.startsWith("--")) continue;
    for (const m of resolveVars(page, decl.value).matchAll(/(-?[\d.]+)(px|rem)\b/g)) {
      const px = Math.abs(m[2] === "rem" ? Number(m[1]) * 16 : Number(m[1]));
      if (!SPACING_SCALE.has(Math.round(px * 100) / 100)) off.push(`${selector || decl.prop}: ${decl.prop} ${decl.value}`);
    }
  }
  page.$("[class]").each((_, el) => {
    for (const m of classOf(page.$(el)).matchAll(/(?:^|\s)-?(?:[a-z]+:)*(?:p|px|py|pt|pb|pl|pr|ps|pe|m|mx|my|mt|mb|ml|mr|gap|gap-x|gap-y|space-x|space-y)-(\d+(?:\.5)?)(?=\s|$)/g)) {
      const px = Number(m[1]) * 4;
      if (!SPACING_SCALE.has(px)) off.push(`class ${m[0].trim()} (${px}px)`);
    }
  });
  const u = uniq(off);
  return u.length ? [{ ruleId: "L5", level: "fail", message: `${u.length} spacing values off the 4/8 scale`, evidence: u.slice(0, 8) }] : [];
};

/** L8: at most two corner radius values site-wide (pills excluded). */
export const radiusTokens: PageCheck = (page) => {
  const values = new Set<string>();
  for (const { decl } of declarations(page, /^(border(-\w+)*-radius|--radius[\w-]*)$/)) {
    const v = resolveVars(page, decl.value).trim();
    if (/^(0|0px|50%|inherit|initial|unset)$/.test(v) || /(9{3,}|100vmax|100vw|100%)/.test(v)) continue;
    if (/calc\(/.test(v)) continue;
    values.add(v);
  }
  page.$("[class]").each((_, el) => {
    for (const m of classOf(page.$(el)).matchAll(/(?:^|\s)(?:[a-z]+:)*rounded(?:-[trblse]{1,2})?(-(?:none|sm|md|lg|xl|2xl|3xl|\[[^\]]+\]))?(?=\s|$)/g)) {
      const size = m[1] ?? "-default";
      if (size !== "-none") values.add(`rounded${size}`);
    }
  });
  return values.size > 2 ? [{ ruleId: "L8", level: "fail", message: `${values.size} different corner radii (limit 2)`, evidence: [...values].slice(0, 8) }] : [];
};

/* ───────────── motion ───────────── */

const toMs = (n: string, unit: string) => (unit === "s" ? Number(n) * 1000 : Number(n));

/** M1: UI transitions 100–400ms; at most one deliberate longer moment. */
export const durations: PageCheck = (page) => {
  const long: string[] = [];
  for (const { decl, selector } of declarations(page, /^(transition|transition-duration|animation|animation-duration)$/)) {
    if (/infinite/.test(decl.value)) continue;
    for (const seg of resolveVars(page, decl.value).split(",")) {
      const m = seg.match(/([\d.]+)(ms|s)\b/);
      if (m && toMs(m[1]!, m[2]!) > 400) long.push(`${selector}: ${seg.trim()}`);
    }
  }
  return long.length > 1 ? [{ ruleId: "M1", level: "fail", message: `${long.length} animations longer than 400ms (one is allowed)`, evidence: long.slice(0, 8) }] : [];
};

/** M2: no linear easing except progress bars and spinners. */
export const easing: PageCheck = (page) => {
  const bad: string[] = [];
  for (const { decl, selector } of declarations(page, /^(transition|transition-timing-function|animation|animation-timing-function)$/)) {
    if (/\blinear\b/.test(decl.value) && !/spin|progress|load|marquee/i.test(selector + decl.value)) bad.push(`${selector}: ${decl.prop} ${decl.value}`);
  }
  return bad.length ? [{ ruleId: "M2", level: "fail", message: "Linear easing on UI motion", evidence: bad.slice(0, 8) }] : [];
};

/** M4: the AI motion fingerprint. */
export const motionFingerprint: PageCheck = (page) => {
  const { $ } = page;
  const fp = BLOCKLISTS.motionFingerprint;
  const evidence: string[] = [];
  const reveal = $(fp.attributeMarkers.map((a) => `[${a}]`).join(",")).length;
  const revealClasses = $("[class]").filter((_, el) => /(^|\s)(animate-fade|fade-up|fade-in-up|reveal|animate-on-scroll|wow)\b/.test(classOf($(el)))).length;
  if (reveal + revealClasses >= fp.aosEverywhereThreshold) evidence.push(`${reveal + revealClasses} scroll-reveal elements`);
  $("[class]").each((_, el) => {
    const c = classOf($(el));
    const hit = fp.classMarkers.find((m) => new RegExp(`(^|[\\s_-])${m}([\\s_-]|$)`).test(c));
    if (hit) evidence.push(`"${hit}" element`);
  });
  for (const sheet of page.css) {
    sheet.root.walkAtRules(/keyframes$/, (r) => {
      if (/marquee|typewriter|typing|blob|orb|float/i.test(r.params)) evidence.push(`@keyframes ${r.params}`);
    });
  }
  for (const { decl, selector } of declarations(page, /^cursor$/)) if (decl.value.trim() === "none") evidence.push(`cursor: none on ${selector} (custom cursor)`);
  $("script[src]").each((_, el) => {
    const src = ($(el).attr("src") ?? "").toLowerCase();
    if (/\b(aos|typed|countup|rellax|jarallax|parallax)\b/.test(src)) evidence.push(`script ${src.split("/").pop()}`);
  });
  return evidence.length ? [{ ruleId: "M4", level: "fail", message: "AI motion fingerprint", evidence: uniq(evidence).slice(0, 8) }] : [];
};

const hasReducedMotion = (page: ParsedPage) => page.css.some((s) => /prefers-reduced-motion\s*:\s*reduce/.test(s.root.toString()));

/** M5 (blocker): motion has a prefers-reduced-motion fallback. */
export const reducedMotion: PageCheck = (page) => {
  let moving = page.$("[data-aos],[data-scroll],[data-parallax]").length > 0;
  for (const s of page.css) {
    s.root.walkAtRules(/keyframes$/, () => {
      moving = true;
    });
  }
  for (const { decl } of declarations(page, /^(transition|transition-property|scroll-behavior)$/)) {
    if (/transform|all|smooth/.test(decl.value)) moving = true;
  }
  return moving && !hasReducedMotion(page)
    ? [{ ruleId: "M5", level: "fail", message: "Motion with no prefers-reduced-motion: reduce fallback" }]
    : [];
};

const LAYOUT_PROPS = /^(all|width|height|max-height|max-width|min-height|top|left|right|bottom|margin.*|padding.*|font-size|letter-spacing|line-height|inset)$/;

/** M7: animate only transform and opacity; no global will-change. */
export const compositorOnly: PageCheck = (page) => {
  const bad: string[] = [];
  for (const s of page.css) {
    s.root.walkAtRules(/keyframes$/, (r) => {
      r.walkDecls((d) => {
        if (!/^(transform|opacity|translate|rotate|scale|offset|animation-timing-function)$/.test(d.prop)) bad.push(`@keyframes ${r.params} animates ${d.prop}`);
      });
    });
  }
  for (const { decl, selector } of declarations(page, /^(transition|transition-property)$/)) {
    for (const seg of decl.value.split(",")) {
      const prop = seg.trim().split(/\s+/)[0] ?? "";
      if (decl.prop === "transition" && /^[\d.]+m?s$/.test(prop)) continue;
      if (LAYOUT_PROPS.test(prop)) bad.push(`${selector}: transition on ${prop}`);
    }
  }
  for (const { decl, selector } of declarations(page, /^will-change$/)) {
    if (/^(\*|html|body|:root)$/.test(selector.trim())) bad.push(`global will-change: ${decl.value}`);
  }
  page.$("[class]").each((_, el) => {
    if (/(^|\s)transition-all(\s|$)/.test(classOf(page.$(el)))) bad.push("class transition-all");
  });
  return bad.length ? [{ ruleId: "M7", level: "fail", message: "Animating layout properties", evidence: uniq(bad).slice(0, 8) }] : [];
};

/** M8: no heavy animation libraries. */
export const motionStack: PageCheck = (page) => {
  const heavy: string[] = [];
  page.$("script[src],link[href]").each((_, el) => {
    const src = (page.$(el).attr("src") ?? page.$(el).attr("href") ?? "").toLowerCase();
    if (/\b(gsap|scrolltrigger|aos|locomotive|lottie|scrollmagic|anime(\.min)?\.js|animejs|scrollreveal|wow(\.min)?\.js|framer-motion)\b/.test(src)) heavy.push(src.split("/").pop() ?? src);
  });
  return heavy.length ? [{ ruleId: "M8", level: "fail", message: "Heavy animation library (use CSS or View Transitions)", evidence: uniq(heavy) }] : [];
};

/* ───────────── tokens ───────────── */

/** D2: colours come from tokens: no raw colour values outside the token file. */
export const tokensOnly: PageCheck = (page) => {
  const raw: string[] = [];
  for (const { decl, selector, isTokens } of declarations(page)) {
    if (isTokens || decl.prop.startsWith("--")) continue;
    const hits = decl.value.match(COLOUR_TOKEN);
    if (hits) raw.push(`${selector}: ${decl.prop} ${hits.join(" ")}`);
  }
  page.$("[style]").each((_, el) => {
    const hits = (page.$(el).attr("style") ?? "").match(COLOUR_TOKEN);
    if (hits) raw.push(`<${el.tagName} style>: ${hits.join(" ")}`);
  });
  return raw.length ? [{ ruleId: "D2", level: "fail", message: `${raw.length} raw colour values outside the token file`, evidence: raw.slice(0, 6) }] : [];
};

export const VISUAL_CHECKS: Record<string, PageCheck> = {
  T1: fontDefaults,
  T2: fontSecondOrder,
  T7: capsTracking,
  T9: fontRestraint,
  T10: scalableType,
  K1: purpleDefault,
  K2: gradientText,
  K3: orbsAndGlass,
  L5: spacingScale,
  L8: radiusTokens,
  M1: durations,
  M2: easing,
  M4: motionFingerprint,
  M5: reducedMotion,
  M7: compositorOnly,
  M8: motionStack,
  D2: tokensOnly,
};
