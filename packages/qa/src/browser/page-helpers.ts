/**
 * Measurement helpers injected into the page under test as plain JavaScript (window.__lq).
 * Kept as a string so no build tool can rewrite it (esbuild's name helpers break functions
 * passed to page.evaluate). Every function returns plain JSON.
 */
export const PAGE_HELPERS = String.raw`
(() => {
  if (window.__lq) return;
  const cv = document.createElement("canvas");
  cv.width = cv.height = 1;
  const cx = cv.getContext("2d", { willReadFrequently: true });

  /** Any CSS colour (oklch, lab, hex…) to sRGB [r,g,b,a] through the canvas. */
  function rgba(c) {
    cx.clearRect(0, 0, 1, 1);
    cx.fillStyle = "rgba(0,0,0,0)";
    cx.fillStyle = c;
    cx.fillRect(0, 0, 1, 1);
    const d = cx.getImageData(0, 0, 1, 1).data;
    return [d[0], d[1], d[2], d[3] / 255];
  }
  function lin(v) { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }
  function lum(c) { return 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]); }
  function contrast(a, b) { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
  function over(fg, bg) { const a = fg[3]; return [fg[0] * a + bg[0] * (1 - a), fg[1] * a + bg[1] * (1 - a), fg[2] * a + bg[2] * (1 - a), 1]; }
  function oklch(c) {
    const r = lin(c[0]), g = lin(c[1]), b = lin(c[2]);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
    const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
    const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
    const C = Math.hypot(A, B);
    let h = Math.atan2(B, A) * 180 / Math.PI; if (h < 0) h += 360;
    return { l: L, c: C, h };
  }

  /** The solid colour behind an element, compositing translucent ancestors over white. */
  function bgOf(el) {
    const stack = [];
    let image = false;
    for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (cs.backgroundImage && cs.backgroundImage !== "none") image = true;
      const c = rgba(cs.backgroundColor);
      if (c[3] > 0) { stack.push(c); if (c[3] >= 1) break; }
    }
    let bg = [255, 255, 255, 1];
    for (let i = stack.length - 1; i >= 0; i--) bg = over(stack[i], bg);
    return { color: bg, image };
  }

  function opacityChain(el) {
    let o = 1;
    for (let e = el; e && e.nodeType === 1; e = e.parentElement) o *= parseFloat(getComputedStyle(e).opacity || "1");
    return o;
  }
  function rendered(el) {
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== "hidden" && cs.display !== "none";
  }
  function shown(el) { return rendered(el) && opacityChain(el) > 0.1; }
  function inViewport(el) {
    const r = el.getBoundingClientRect();
    return r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth && r.top >= -1 && r.bottom <= innerHeight + 1;
  }
  function label(el) {
    const t = (el.getAttribute("aria-label") || el.textContent || el.getAttribute("value") || el.getAttribute("name") || "").replace(/\s+/g, " ").trim();
    return el.tagName.toLowerCase() + (t ? ' "' + t.slice(0, 40) + '"' : "") + (el.id ? "#" + el.id : "");
  }
  function selector(el) {
    if (el.id) return "#" + CSS.escape(el.id);
    const parts = [];
    for (let e = el; e && e.nodeType === 1 && parts.length < 4; e = e.parentElement) {
      let s = e.tagName.toLowerCase();
      if (e.classList.length) s += "." + [...e.classList].slice(0, 2).map((c) => CSS.escape(c)).join(".");
      parts.unshift(s);
      if (e.id) break;
    }
    return parts.join(" > ");
  }
  const INTERACTIVE = 'a[href], button, input:not([type="hidden"]), select, textarea, summary, [role="button"], [role="link"], [tabindex]:not([tabindex="-1"])';
  const TEXT = "h1, h2, h3, h4, p, li, dd, td, blockquote, figcaption, label";
  const GENERIC = new Set(["serif", "sans-serif", "monospace", "cursive", "fantasy", "system-ui", "ui-serif", "ui-sans-serif", "ui-monospace", "ui-rounded", "emoji", "math", "fangsong", "-apple-system", "blinkmacsystemfont", "inherit", "initial"]);

  function firstFamily(stack) { return (stack.split(",")[0] || "").trim().replace(/^["']|["']$/g, ""); }
  function familyAvailable(f) {
    const span = document.createElement("span");
    span.textContent = "mmmmmmmmmmlliWW0@#";
    span.style.cssText = "position:absolute;left:-9999px;top:0;font-size:72px;white-space:nowrap";
    document.body.appendChild(span);
    let differs = false;
    for (const g of ["monospace", "serif", "sans-serif"]) {
      span.style.fontFamily = g; const w0 = span.getBoundingClientRect().width;
      span.style.fontFamily = '"' + f + '", ' + g; const w1 = span.getBoundingClientRect().width;
      if (Math.abs(w1 - w0) > 0.5) differs = true;
    }
    span.remove();
    return differs;
  }

  function median(a) { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; }

  window.__lq = {
    typography() {
      const ps = [...document.querySelectorAll("main p, body > p, article p, section p")].filter(shown).filter((p) => (p.textContent || "").trim().length > 40);
      const sizes = ps.map((p) => parseFloat(getComputedStyle(p).fontSize));
      const lhs = ps.map((p) => { const cs = getComputedStyle(p); const lh = parseFloat(cs.lineHeight); return isNaN(lh) ? 1.2 : lh / parseFloat(cs.fontSize); });
      const widths = ps.map((p) => {
        const cs = getComputedStyle(p);
        const s = document.createElement("span"); s.textContent = "0"; s.style.font = cs.font; s.style.position = "absolute"; s.style.visibility = "hidden";
        document.body.appendChild(s); const ch = s.getBoundingClientRect().width || 8; s.remove();
        return { ch: p.clientWidth / ch, el: label(p) };
      });
      const h1 = document.querySelector("h1");
      const h1cs = h1 && shown(h1) ? getComputedStyle(h1) : null;
      const weights = new Set();
      const families = new Map();
      for (const el of document.querySelectorAll(TEXT + ", a, button, span, strong, em")) {
        if (!shown(el) || !(el.textContent || "").trim()) continue;
        const cs = getComputedStyle(el);
        weights.add(Math.round(parseFloat(cs.fontWeight) / 100) * 100);
        const f = firstFamily(cs.fontFamily);
        if (f && !GENERIC.has(f.toLowerCase()) && !families.has(f)) families.set(f, label(el));
      }
      const missing = [];
      for (const [f, where] of families) if (!familyAvailable(f)) missing.push(f + " (used by " + where + ")");
      const failedFaces = [];
      if (document.fonts) document.fonts.forEach((ff) => { if (ff.status === "error") failedFaces.push(ff.family + " " + ff.weight); });
      return {
        bodySize: median(sizes),
        bodyLineHeight: median(lhs),
        h1Size: h1cs ? parseFloat(h1cs.fontSize) : null,
        h1LineHeight: h1cs ? (isNaN(parseFloat(h1cs.lineHeight)) ? 1.2 : parseFloat(h1cs.lineHeight) / parseFloat(h1cs.fontSize)) : null,
        wide: widths.filter((w) => w.ch > 75).map((w) => w.el + " " + Math.round(w.ch) + "ch"),
        maxCh: Math.max(0, ...widths.map((w) => w.ch)),
        weights: [...weights].sort(),
        missingFamilies: missing,
        failedFaces,
        paragraphs: ps.length,
      };
    },

    targets() {
      const out = [];
      for (const el of document.querySelectorAll(INTERACTIVE)) {
        if (!shown(el)) continue;
        const r = el.getBoundingClientRect();
        if (el.tagName === "A") {
          const block = el.closest("p, li, td, dd, blockquote, figcaption");
          if (block) {
            const own = (el.textContent || "").trim().length;
            const all = (block.textContent || "").trim().length;
            if (all > own + 10) continue; // inline link in running text: WCAG exception
          }
        }
        if (el.matches('input[type="checkbox"], input[type="radio"]')) {
          const lab = el.labels && el.labels[0];
          if (lab) { const lr = lab.getBoundingClientRect(); if (lr.height >= 44 || (lr.height >= 24 && lr.width >= 44)) continue; }
        }
        if (r.width < 44 || r.height < 44) out.push({ el: label(el), selector: selector(el), w: Math.round(r.width), h: Math.round(r.height) });
      }
      return out;
    },

    header() {
      const h = document.querySelector("header, [role=banner]");
      if (!h || !rendered(h)) return null;
      const cs = getComputedStyle(h);
      const r = h.getBoundingClientRect();
      const navLinks = [...h.querySelectorAll("nav a, nav button")].filter(shown).filter((a) => !a.closest("nav ul ul, nav [role=menu] [role=menu]"));
      const burger = [...h.querySelectorAll("button, [role=button]")].filter(shown).find((b) =>
        b.hasAttribute("aria-expanded") || b.hasAttribute("aria-controls") || /menu|burger|nav-toggle|navtoggle/i.test((b.className || "") + " " + (b.id || "") + " " + (b.getAttribute("aria-label") || "")));
      return {
        position: cs.position,
        bgAlpha: bgOwnAlpha(h),
        height: Math.round(r.height),
        navLinks: navLinks.map(label),
        hamburger: burger ? label(burger) : null,
      };
    },

    firstScreen() {
      scrollTo(0, 0);
      const h1 = document.querySelector("h1");
      const cta = [...document.querySelectorAll('[data-cta="primary"]')].find((e) => shown(e) && inViewport(e));
      const tel = [...document.querySelectorAll('a[href^="tel:"]')].find((e) => shown(e) && inViewport(e));
      return {
        h1: !!(h1 && shown(h1) && inViewport(h1)),
        h1Text: h1 ? (h1.textContent || "").replace(/\s+/g, " ").trim() : null,
        cta: !!cta,
        hasCta: !!document.querySelector('[data-cta="primary"]'),
        tel: !!tel,
        hasTel: !!document.querySelector('a[href^="tel:"]'),
      };
    },

    hiddenContent() {
      const sel = 'h1, h2, h3, p, li, a[href^="tel:"], [data-cta], [data-price], .price';
      const out = [];
      for (const el of document.querySelectorAll(sel)) {
        if (!(el.textContent || "").trim()) continue;
        if (el.closest('[hidden], [aria-hidden="true"], details:not([open]), dialog:not([open]), template, noscript, [inert]')) continue;
        if (!rendered(el)) continue;
        const o = opacityChain(el);
        const cs = getComputedStyle(el);
        if (o < 0.1 || cs.visibility === "hidden") out.push(label(el) + " opacity " + o.toFixed(2));
        if (out.length >= 12) break;
      }
      return out;
    },

    inlineLinks() {
      const out = [];
      for (const a of document.querySelectorAll("p a[href], li a[href], dd a[href], td a[href]")) {
        if (!shown(a)) continue;
        const block = a.closest("p, li, dd, td");
        if ((block.textContent || "").trim().length <= (a.textContent || "").trim().length + 10) continue;
        const cs = getComputedStyle(a);
        if (/underline/.test(cs.textDecorationLine) || (parseFloat(cs.borderBottomWidth) > 0 && cs.borderBottomStyle !== "none")) continue;
        const bg = bgOf(a).color;
        const ratio = contrast(over(rgba(cs.color), bg), over(rgba(getComputedStyle(block).color), bg));
        if (ratio < 3) out.push(label(a) + " " + ratio.toFixed(2) + ":1 against surrounding text, not underlined");
        if (out.length >= 10) break;
      }
      return out;
    },

    inputBorders() {
      const out = [];
      for (const el of document.querySelectorAll('input:not([type=hidden]):not([type=submit]):not([type=button]):not([type=checkbox]):not([type=radio]), select, textarea')) {
        if (!shown(el)) continue;
        const cs = getComputedStyle(el);
        const parentBg = bgOf(el.parentElement || el).color;
        const own = rgba(cs.backgroundColor);
        const fill = own[3] > 0 ? over(own, parentBg) : parentBg;
        const edges = ["Top", "Right", "Bottom", "Left"].filter((s) => parseFloat(cs["border" + s + "Width"]) > 0 && cs["border" + s + "Style"] !== "none");
        let best = 0;
        for (const s of edges) best = Math.max(best, contrast(over(rgba(cs["border" + s + "Color"]), parentBg), parentBg));
        best = Math.max(best, contrast(fill, parentBg));
        if (best < 3) out.push(label(el) + " boundary " + best.toFixed(2) + ":1");
      }
      return out;
    },

    styleOf(sel) {
      const el = document.activeElement && sel === ":focus" ? document.activeElement : document.querySelector(sel);
      if (!el || el === document.body) return null;
      const cs = getComputedStyle(el);
      const bg = bgOf(el.parentElement || el).color;
      let indicator = 0;
      if (cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) >= 1) indicator = Math.max(indicator, contrast(over(rgba(cs.outlineColor), bg), bg));
      if (cs.boxShadow && cs.boxShadow !== "none") {
        const m = cs.boxShadow.match(/(rgba?\([^)]*\)|oklch\([^)]*\)|lab\([^)]*\)|#[0-9a-f]{3,8})/i);
        if (m) indicator = Math.max(indicator, contrast(over(rgba(m[1]), bg), bg));
      }
      return {
        el: label(el),
        selector: selector(el),
        indicator,
        snapshot: [cs.color, cs.backgroundColor, cs.outlineStyle, cs.outlineColor, cs.outlineWidth, cs.boxShadow, cs.textDecorationLine, cs.borderColor, cs.transform, cs.backgroundImage].join("|"),
      };
    },

    /** Tag visible controls with data-lq-id and return their resting style, for state comparisons. */
    controls() {
      const out = [];
      let n = 0;
      for (const el of document.querySelectorAll(INTERACTIVE)) {
        if (!shown(el)) continue;
        el.setAttribute("data-lq-id", String(n));
        const s = window.__lq.styleOf('[data-lq-id="' + n + '"]');
        out.push({ id: n, el: label(el), button: el.matches('button, [data-cta], .btn, .button, [role=button], input[type=submit]'), snapshot: s.snapshot });
        n++;
        if (n >= 80) break;
      }
      return out;
    },

    activeId() { const a = document.activeElement; return a && a.getAttribute ? a.getAttribute("data-lq-id") : null; },

    formCheck() {
      const f = document.querySelector("[data-lq-form]");
      const a = document.activeElement;
      const required = [...f.querySelectorAll("[required], [aria-required=true]")].filter(shown);
      const first = required[0];
      const ids = (a && a.getAttribute("aria-describedby") || "").split(/\s+/).filter(Boolean);
      const described = ids.map((i) => document.getElementById(i)).filter((e) => e && shown(e) && (e.textContent || "").trim());
      return { required: required.length, focusedFirst: !!first && a === first, focused: a ? label(a) : null, describedBy: described.map((e) => (e.textContent || "").trim().slice(0, 60)), invalid: a ? a.getAttribute("aria-invalid") : null };
    },

    sectionPadding() {
      const secs = [...document.querySelectorAll("main > section, main > div > section, body > section")].filter(rendered);
      return secs.map((s) => { const cs = getComputedStyle(s); return cs.paddingTop + " " + cs.paddingBottom; });
    },

    colourShare() {
      const hidden = [];
      for (const m of document.querySelectorAll("img, picture, video, svg, canvas, iframe")) { hidden.push([m, m.style.visibility]); m.style.visibility = "hidden"; }
      let neutral = 0, total = 0;
      const bins = new Map();
      const stepX = Math.max(8, Math.floor(innerWidth / 48)), stepY = 16;
      for (let y = stepY / 2; y < innerHeight; y += stepY) for (let x = stepX / 2; x < innerWidth; x += stepX) {
        const el = document.elementFromPoint(x, y);
        if (!el) continue;
        const c = oklch(bgOf(el).color);
        total++;
        if (c.c < 0.04) neutral++;
        else { const b = Math.floor(c.h / 30) * 30; bins.set(b, (bins.get(b) || 0) + 1); }
      }
      for (const [m, v] of hidden) m.style.visibility = v;
      const chromatic = [...bins.values()].sort((a, b) => b - a);
      return { neutral: total ? neutral / total : 1, secondHue: total && chromatic[1] ? chromatic[1] / total : 0, samples: total };
    },

    stickyBottom() {
      const bars = [...document.querySelectorAll("body *")].filter((e) => {
        const cs = getComputedStyle(e);
        if (cs.position !== "fixed" && cs.position !== "sticky") return false;
        const r = e.getBoundingClientRect();
        return rendered(e) && r.bottom >= innerHeight - 2 && r.height < innerHeight * 0.3 && r.width > innerWidth * 0.5;
      });
      return bars.map((b) => {
        const actions = [...b.querySelectorAll("a[href], button")].filter(shown);
        return { el: label(b), height: Math.round(b.getBoundingClientRect().height), actions: actions.length, small: actions.filter((a) => a.getBoundingClientRect().height < 44).map(label) };
      });
    },

    lastContentBottom() {
      const all = [...document.querySelectorAll("footer *, main *")].filter(rendered).filter((e) => !["fixed", "sticky"].includes(getComputedStyle(e).position) && !e.closest('[style*="fixed"]'));
      const last = all.reduce((m, e) => Math.max(m, e.getBoundingClientRect().bottom), 0);
      return { last, vh: innerHeight };
    },

    links() {
      const here = location.origin;
      const out = new Set(), frags = [];
      for (const a of document.querySelectorAll("a[href]")) {
        const href = a.getAttribute("href");
        if (!href || /^(mailto:|tel:|sms:|javascript:)/i.test(href)) continue;
        if (href.startsWith("#")) { if (href.length > 1 && !document.getElementById(decodeURIComponent(href.slice(1)))) frags.push(href); continue; }
        try { const u = new URL(href, location.href); if (u.origin === here) { u.hash = ""; out.add(u.href); } } catch (e) { frags.push(href); }
      }
      return { internal: [...out], brokenFragments: frags };
    },
  };

  function bgOwnAlpha(el) { return rgba(getComputedStyle(el).backgroundColor)[3]; }
})();
`;
