/**
 * A small site built to pass every browser rule, plus single-defect variants of its home page.
 * Uses generic font families so it renders the same on any machine (T1 is a static rule
 * and isn't part of these tests).
 */

export const CSS = `
:root { --ink: #1d1d1b; --surface: #fafaf7; --primary: #1f5a3c; --primary-strong: #163f2a; --line: #6b6b66; }
* { box-sizing: border-box; }
html { scroll-padding-top: 16px; }
body { margin: 0; background: var(--surface); color: var(--ink); font-family: Georgia, serif; font-size: 18px; line-height: 1.5; }
header { padding: 8px 16px; display: flex; flex-wrap: wrap; gap: 8px; align-items: center; justify-content: space-between; background: var(--surface); }
header nav { display: flex; flex-wrap: wrap; gap: 4px; }
header a { display: inline-flex; align-items: center; min-height: 44px; min-width: 44px; padding: 0 8px; color: var(--ink); }
main { max-width: 1100px; margin: 0 auto; padding: 0 16px; }
h1 { font-size: 48px; line-height: 1.1; font-weight: 700; margin: 16px 0; }
h2 { font-size: 32px; line-height: 1.2; font-weight: 700; }
p { max-width: 65ch; font-weight: 400; }
p a { color: var(--primary); text-decoration: underline; }
.hero { padding: 32px 0 64px; }
.prices { padding: 96px 0; }
.contact { padding: 48px 0; }
.btn { display: inline-flex; align-items: center; justify-content: center; min-height: 48px; padding: 0 24px; background: var(--primary); color: #fff; border: 0; border-radius: 4px; font: inherit; font-weight: 700; text-decoration: none; cursor: pointer; }
.btn:hover { background: var(--primary-strong); }
a:focus-visible, button:focus-visible, input:focus-visible, textarea:focus-visible { outline: 3px solid var(--ink); outline-offset: 2px; }
label { display: block; margin-top: 16px; }
input, textarea { display: block; width: 100%; max-width: 400px; min-height: 48px; padding: 8px; font: inherit; border: 2px solid var(--line); border-radius: 4px; background: #fff; color: var(--ink); }
.error { color: #a1260d; }
footer { padding: 32px 16px; border-top: 1px solid var(--line); }
footer a { display: inline-flex; align-items: center; min-height: 44px; color: var(--ink); }
`;

const FORM_JS = `
document.querySelectorAll("form[data-validate]").forEach(function (form) {
  form.addEventListener("submit", function (ev) {
    var first = null;
    form.querySelectorAll("[required]").forEach(function (field) {
      var err = document.getElementById(field.id + "-error");
      if (!field.value.trim()) {
        err.textContent = "Please enter your " + field.dataset.label + ".";
        field.setAttribute("aria-invalid", "true");
        field.setAttribute("aria-describedby", err.id);
        if (!first) first = field;
      } else {
        err.textContent = "";
        field.removeAttribute("aria-invalid");
      }
    });
    if (first) { ev.preventDefault(); first.focus(); }
  });
});
`;

export interface Parts {
  extraCss?: string;
  navItems?: string[];
  beforeH1?: string;
  heroExtra?: string;
  sections?: string;
  footerExtra?: string;
  form?: string;
  script?: string;
  headerAttrs?: string;
}

const FORM = `
<form data-validate novalidate action="/contact/" method="post">
  <label for="name">Your name</label>
  <input id="name" name="name" autocomplete="name" required data-label="name">
  <p id="name-error" class="error" aria-live="polite"></p>
  <label for="phone">Phone number</label>
  <input id="phone" name="phone" type="tel" autocomplete="tel" required data-label="phone number">
  <p id="phone-error" class="error" aria-live="polite"></p>
  <p>We use these details only to reply. Read our <a href="/privacy/">privacy notice</a>.</p>
  <button class="btn" type="submit">Send my enquiry</button>
</form>`;

export function page(title: string, p: Parts = {}): string {
  const nav = (p.navItems ?? ["Boiler repair", "Prices", "Contact"]).map((n, i) => `<a href="${i === 2 ? "/contact/" : "/"}">${n}</a>`).join("");
  return `<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<link rel="stylesheet" href="/styles.css">
${p.extraCss ? `<style>${p.extraCss}</style>` : ""}
</head>
<body>
<header ${p.headerAttrs ?? ""}><a href="/">Kirkstall Heating</a><nav aria-label="Main">${nav}</nav></header>
<main>
<section class="hero">
${p.beforeH1 ?? ""}
<h1>Boiler repairs and servicing in Leeds</h1>
<p>We fix and service gas boilers across north-west Leeds. Most weekday call-outs are reached within two hours.</p>
<a class="btn" data-cta="primary" href="tel:+441134960123">Call 0113 496 0123</a>
${p.heroExtra ?? ""}
</section>
<section class="prices">
<h2>Prices</h2>
<p>A boiler service is £79. Repairs start at £85, and we tell you the price before we start. Read <a href="/contact/">how to book</a> or ring us.</p>
</section>
${p.sections ?? ""}
<section class="contact">
<h2>Ask for a call back</h2>
${p.form ?? FORM}
</section>
</main>
<footer><p>Kirkstall Heating Ltd, registered in England and Wales, company 08123456. <a href="/privacy/">Privacy</a></p>${p.footerExtra ?? ""}</footer>
<script>${FORM_JS}</script>
${p.script ? `<script>${p.script}</script>` : ""}
</body>
</html>`;
}

/** Each defect page carries exactly one seeded problem and the rule that must catch it. */
export const DEFECTS: { path: string; rule: string; parts: Parts; note: string }[] = [
  { path: "/d-broken-link/", rule: "X2", note: "link to a missing page", parts: { footerExtra: '<a href="/old-prices/">Old prices</a>' } },
  { path: "/d-anchor/", rule: "X2", note: "link to a missing anchor", parts: { footerExtra: '<a href="#reviews">Reviews</a>' } },
  { path: "/d-missing-image/", rule: "X2", note: "image file missing", parts: { sections: '<section style="padding:24px 0"><img src="/img/van.jpg" alt="Green van outside a house" width="400" height="300"></section>' } },
  { path: "/d-console/", rule: "X1", note: "script error", parts: { script: 'document.querySelector("#nope").addEventListener("click", function(){});' } },
  { path: "/d-contrast/", rule: "K9", note: "pale grey text", parts: { sections: '<section style="padding:24px 0"><p style="color:#b5b5b5">Gas Safe registered engineers.</p></section>' } },
  { path: "/d-small-target/", rule: "B1", note: "20px icon button", parts: { heroExtra: '<button type="button" aria-label="Share" style="width:20px;height:20px;padding:0">+</button>' } },
  { path: "/d-reveal/", rule: "M3", note: "text hidden until scroll", parts: { sections: '<section style="padding:24px 0;opacity:0"><h2>Why choose us</h2><p>Fourteen years fixing boilers in Leeds.</p></section>' } },
  { path: "/d-nav/", rule: "N1", note: "nine top-level links", parts: { navItems: ["One", "Two", "Contact", "Four", "Five", "Six", "Seven", "Eight", "Nine"] } },
  { path: "/d-body-size/", rule: "T4", note: "14px body text", parts: { extraCss: "p { font-size: 14px; }" } },
  { path: "/d-line-height/", rule: "T5", note: "cramped body text", parts: { extraCss: "body, p { line-height: 1.1; }" } },
  { path: "/d-measure/", rule: "T6", note: "unconstrained paragraphs", parts: { extraCss: "p { max-width: none; } main { max-width: none; }" } },
  { path: "/d-hierarchy/", rule: "T8", note: "timid H1", parts: { extraCss: "h1 { font-size: 27px; font-weight: 400; } h2 { font-weight: 400; } .btn { font-weight: 400; }" } },
  { path: "/d-first-screen/", rule: "F10", note: "H1 pushed below the fold on mobile", parts: { beforeH1: '<div style="height:900px" aria-hidden="true"></div>' } },
  { path: "/d-link-style/", rule: "K11", note: "link looks like body text", parts: { extraCss: "p a { color: inherit; text-decoration: none; }" } },
  { path: "/d-no-states/", rule: "B8", note: "button with no hover or focus change", parts: { extraCss: ".btn:hover { background: var(--primary); } a:focus-visible, button:focus-visible, input:focus-visible, textarea:focus-visible { outline: none; }" } },
  { path: "/d-input-edge/", rule: "K10", note: "barely visible input borders", parts: { extraCss: "input, textarea { border-color: #ececec; }" } },
  { path: "/d-form-errors/", rule: "F4", note: "native validation only, no linked error text", parts: { form: '<form action="/contact/"><label for="n2">Your name</label><input id="n2" name="name" required><button class="btn" type="submit">Send my enquiry</button></form>' } },
  { path: "/d-text-on-image/", rule: "K12", note: "text over a gradient", parts: { extraCss: ".hero { background-image: linear-gradient(90deg, #1f5a3c, #fafaf7); }" } },
  { path: "/d-axe/", rule: "X3", note: "image with no alt", parts: { sections: '<section style="padding:24px 0"><img src="/van.svg" width="100" height="60"></section>' } },
  { path: "/d-sticky-header/", rule: "N4", note: "tall translucent sticky header", parts: { extraCss: "header { position: sticky; top: 0; min-height: 120px; background: rgba(250,250,247,0.6); }" } },
  { path: "/d-padding/", rule: "L6", note: "identical section padding", parts: { extraCss: ".hero, .prices, .contact { padding: 64px 0; }" } },
  { path: "/d-sticky-bar/", rule: "F16", note: "three-button bar covering the footer", parts: { footerExtra: '<div style="position:fixed;left:0;right:0;bottom:0;display:flex;gap:4px;background:#fff;padding:4px"><a class="btn" href="tel:+441134960123">Call</a><a class="btn" href="/contact/">Quote</a><a class="btn" href="/contact/">Book</a></div>' } },
  { path: "/d-saturated/", rule: "K7", note: "page drenched in colour", parts: { extraCss: "body, header { background: #e0400a; } input, textarea { background: #e0400a; }" } },
  { path: "/d-hidden-cta/", rule: "N2", note: "call button only below the fold on mobile", parts: { extraCss: '@media (max-width: 767px) { .hero [data-cta] { margin-top: 1000px; } }' } },
];

export const VAN_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 60"><rect width="100" height="60" fill="#1f5a3c"/></svg>';
