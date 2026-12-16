import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { runFixtures } from "./calibrate";
import { fleschKincaidGrade } from "./checks/copy";
import { oklchOf } from "./checks/visual";
import { kindFromPath, loadSiteFromDir } from "./load";
import { RUBRIC } from "./rubric";
import { renderRulesDoc, RULES_DOC_PATH } from "./rules-doc";
import { checkSite, IMPLEMENTED, PAGE_CHECKS } from "./run";
import type { SiteContext } from "./types";
import { describeUnfinished, unfinishedContent } from "./unfinished";

const FIX = join(dirname(fileURLToPath(import.meta.url)), "..", "fixtures");
const proHtml = readFileSync(join(FIX, "pro", "plumber.html"), "utf8");
const proCtx = (JSON.parse(readFileSync(join(FIX, "pro", "contexts.json"), "utf8")) as Record<string, SiteContext>).plumber!;

const run = (html: string, ctx: SiteContext = proCtx) => checkSite([{ path: "index.html", kind: "home", html }], ctx);
const failedRules = (html: string, ctx?: SiteContext) =>
  new Set(run(html, ctx).pages[0]!.findings.filter((f) => f.level === "fail").map((f) => f.ruleId));

describe("rubric", () => {
  it("has unique ids and valid fields", () => {
    const ids = RUBRIC.rules.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const r of RUBRIC.rules) {
      expect(["blocker", "standard"]).toContain(r.severity);
      expect(Object.keys(RUBRIC.methods)).toContain(r.method);
      expect(r.rule.length).toBeGreaterThan(5);
      expect(r.test.length).toBeGreaterThan(5);
    }
  });

  it("marks as 'static' exactly the rules the checker implements", () => {
    const staticRules = RUBRIC.rules.filter((r) => r.method === "static").map((r) => r.id).sort();
    expect(staticRules).toEqual([...IMPLEMENTED].sort());
  });

  it("the readable rules doc is generated from the current rubric (run `pnpm skill:rules`)", () => {
    expect(readFileSync(RULES_DOC_PATH, "utf8")).toBe(renderRulesDoc());
  });

  it("keeps the legal and accessibility floors as blockers", () => {
    for (const id of ["R1", "R2", "R5", "F8", "K9", "B1", "B6", "I8", "C13", "C11"]) {
      expect(RUBRIC.rules.find((r) => r.id === id)?.severity, id).toBe("blocker");
    }
  });
});

describe("calibration: the rubric separates AI-default pages from professional ones", () => {
  const results = runFixtures();

  it("has five of each", () => {
    expect(results.filter((r) => r.set === "ai")).toHaveLength(5);
    expect(results.filter((r) => r.set === "pro")).toHaveLength(5);
  });

  for (const r of results) {
    it(`${r.set}/${r.name} → ${r.set === "ai" ? "fail" : "pass"}`, () => {
      const page = r.report.pages[0]!;
      if (r.set === "ai") {
        expect(r.report.verdict).toBe("fail");
        // Every AI page should be caught decisively, not by a whisker.
        expect(page.blockerFailures + page.standardFailures).toBeGreaterThanOrEqual(10);
      } else {
        expect(r.report.verdict).toBe("pass");
        expect(page.blockerFailures).toBe(0);
        expect(page.standardFailures).toBeLessThanOrEqual(1);
      }
    });
  }
});

/* Mutation tests: one defect injected into a passing page must trip exactly the right rule. */
const sub = (find: string | RegExp, repl: string) => (h: string) => {
  const out = h.replace(find, repl);
  if (out === h) throw new Error(`mutation did not apply: ${find}`);
  return out;
};
const addBody = (snippet: string) => sub("</main>", `${snippet}</main>`);
const addCss = (css: string) => sub("</style>", `${css}</style>`);

const MUTATIONS: [string, (h: string) => string][] = [
  ["C1", sub("We fix, service and fit", "We seamlessly elevate, service and fit")],
  ["C2", addBody("<p>It's not just a boiler, it's your home.</p>")],
  ["C3", addBody("<p>Fast — fair — local.</p>")],
  ["C4", sub("<h2>Recent jobs</h2>", "<h2>Our Recent Plumbing Jobs</h2>")],
  ["C4", addBody("<ul><li>🔧 Repairs</li></ul>")],
  ["C7", sub("Gas Safe boiler engineers in Leeds</h1>", "Gas Safe boiler engineers near you</h1>")],
  ["C9", sub("<h2>Recent jobs</h2>", "<h2>Unlock warmer winters</h2>")],
  ["C10", addBody(`<p>${"Comprehensive heating infrastructure modernisation necessitates considerable professional consideration regarding thermodynamic efficiency characteristics. ".repeat(8)}</p>`)],
  ["C12", addBody("<p>Research shows a serviced boiler lasts longer.</p>")],
  ["C13", addBody("<p>[CLIENT TO SUPPLY]</p>")],
  ["C13", addBody("<p>Call us on [phone number].</p>")],
  ["C14", addBody("<p>Pick your favorite color.</p>")],
  ["C15", sub("If the job will cost more, we stop and ask first.", "If the job will cost more, we stop and ask first!")],
  ["T1", addCss("body { font-family: Inter, sans-serif; }")],
  ["T2", addCss("h2 { font-family: 'Space Grotesk', sans-serif; }")],
  ["T7", addCss(".tag { text-transform: uppercase; }")],
  ["T9", addCss(".a { font-family: 'Lora'; } .b { font-family: 'Merriweather'; }")],
  ["T10", addCss(".small { font-size: 13px; }")],
  ["K1", addCss(".band { background: linear-gradient(90deg, oklch(0.55 0.2 275), oklch(0.6 0.22 300)); }")],
  ["K2", addCss("h2 { background: linear-gradient(red, blue); background-clip: text; }")],
  ["K3", addCss(".glow { filter: blur(80px); }")],
  ["L1", sub('<section class="hero">', '<section class="hero text-center"><span class="badge">New</span>')],
  ["L2", addBody(["a", "b"].map((k) => `<div>${[1, 2, 3].map((i) => `<div><svg></svg><h3>${k}${i}</h3><p>x</p></div>`).join("")}</div>`).join(""))],
  ["L4", addBody('<div class="pricing-table">Plans</div>')],
  ["L5", addCss(".x { padding: 20px; }")],
  ["L8", addCss(".r1 { border-radius: 10px; } .r2 { border-radius: 20px; }")],
  ["B3", addBody('<a href="/x">Learn more</a>')],
  ["B5", sub('href="tel:+441134960123">Call 0113 496 0123</a>\n    </div>', 'href="tel:+441134960123">Call 0113 496 0123</a><a class="button" href="/x">See prices</a>\n    </div>')],
  ["B6", sub("a:focus-visible, button:focus-visible, input:focus-visible, textarea:focus-visible { outline: 3px solid var(--signal); outline-offset: 2px; }", "a:focus { outline: none; }")],
  ["B7", sub("html { scroll-padding-top: 4rem; }", "")],
  ["N3", sub('<a href="/servicing/">Servicing</a>', '<a href="/servicing/">Solutions</a>')],
  ["N5", sub('<a class="call" href="tel:+441134960123">Call 0113 496 0123</a>', "")],
  ["I7", addBody('<img src="/img/shutterstock_123.jpg" alt="Boiler" width="10" height="10" loading="lazy">')],
  ["I8", addBody('<img src="/img/a.svg" alt="image" width="10" height="10" loading="lazy">')],
  ["C22", addBody("<p>We usually arrive within two hours.</p><p>We usually arrive within two hours.</p>")],
  ["I9", addBody('<figure class="photo-space" data-photo-slot="x" style="aspect-ratio:4/3"><figcaption>Photo</figcaption></figure>')],
  ["P1", sub('fetchpriority="high"', 'loading="lazy"')],
  ["P2", sub('width="600" height="450" loading="lazy"', 'width="600" height="450"')],
  ["P3", sub('width="1200" height="900" ', "")],
  ["P4", addBody('<img src="/img/van.jpg" alt="Our van outside a job in Horsforth" width="10" height="10" loading="lazy">')],
  ["P6", addBody('<iframe src="https://www.google.com/maps/embed?pb=1"></iframe>')],
  ["M1", addCss(".a { transition: transform 800ms ease-out; } .b { transition: opacity 900ms ease-out; }")],
  ["M2", addCss(".a { transition: opacity 200ms linear; }")],
  ["M4", addBody('<div class="marquee">logos</div>')],
  ["M5", sub("@media (prefers-reduced-motion: reduce) { * { transition: none !important; } }", "")],
  ["M7", addCss(".a { transition: width 200ms ease-out; }")],
  ["M8", sub("</head>", '<script src="https://cdn.example/gsap.min.js"></script></head>')],
  ["F1", sub("<label for=\"job\">", Array.from({ length: 4 }, (_, i) => `<label for="x${i}">X${i} (optional)</label><input id="x${i}" name="x${i}">`).join("") + '<label for="job">')],
  ["F2", sub('<label for="postcode">Postcode (optional)</label>', "")],
  ["F3", sub("<label for=\"name\">Name *</label>", '<label for="name">Name</label>')],
  ["F5", sub('type="tel" autocomplete="tel"', 'type="text"')],
  ["F8", sub(/<p>\* Required\. We use your details only to reply\. See our <a href="\/privacy\/">privacy notice<\/a>\.<\/p>/, "")],
  ["F8", sub("</textarea>", '</textarea><label><input type="checkbox" checked> Send me offers</label>')],
  ["F9", sub("</textarea>", '</textarea><label><input type="checkbox" required> I agree to the privacy policy</label>')],
  ["F12", sub('<a class="call" href="tel:+441134960123">', '<a class="call" href="tel:01134960123">')],
  ["R4", sub('"areaServed"', '"aggregateRating":{"ratingValue":"5"},"areaServed"')],
  ["R5", sub("company number 08123456", "company no. pending")],
  ["R8", sub('"telephone":"+44 113 496 0123"', '"telephone":"+44 113 496 9999"')],
  ["R9", sub('"geo":{"@type":"GeoCoordinates","latitude":53.81234,"longitude":-1.58321},', "")],
  ["D2", addCss(".x { color: #333333; }")],
];

describe("each check catches its defect", () => {
  it("the unmutated professional page has no failures", () => {
    expect([...failedRules(proHtml)]).toEqual([]);
  });

  for (const [rule, mutate] of MUTATIONS) {
    it(`${rule}: ${mutate.toString().slice(0, 0)}detected`, () => {
      expect(failedRules(mutate(proHtml))).toContain(rule);
    });
  }

  it("covers every page-level check with at least one mutation", () => {
    const covered = new Set(MUTATIONS.map(([r]) => r));
    const untested = [...IMPLEMENTED].filter((r) => !covered.has(r) && !["B4", "D3"].includes(r));
    expect(untested).toEqual([]);
  });
});

describe("site-level and context behaviour", () => {
  it("B4: primary CTA wording must match across pages", () => {
    const other = proHtml.replace("Get a fixed-price quote</a>", "Request a quote</a>");
    const r = checkSite([{ path: "index.html", kind: "home", html: proHtml }, { path: "contact/index.html", kind: "contact", html: other }], proCtx);
    expect(r.site.map((f) => f.ruleId)).toContain("B4");
  });

  it("reports brief-dependent rules as skipped, never as passed, when the brief is missing", () => {
    const r = run(proHtml, {});
    expect(r.skipped.map((s) => s.ruleId).sort()).toEqual(expect.arrayContaining(["C7", "R5", "R8"]));
  });

  it("a limited company with no company details in the brief fails R5", () => {
    expect(failedRules(proHtml, { ...proCtx, company: { legalForm: "ltd" } })).toContain("R5");
  });

  it("lists rules that still need browser, brief, review, agency or process checks", () => {
    const r = run(proHtml);
    const pending = Object.values(r.pending).flat();
    expect(pending.length + IMPLEMENTED.size).toBe(RUBRIC.rules.length);
    expect(r.pending.browser).toContain("K9");
    expect(r.pending.brief).toContain("R1");
  });

  it("a crashing check reads as a failure, not a pass", () => {
    const original = PAGE_CHECKS.C1!;
    PAGE_CHECKS.C1 = () => {
      throw new Error("boom");
    };
    try {
      const r = run(proHtml);
      expect(r.verdict).toBe("pass"); // C1 is standard, so one crash alone doesn't block…
      expect(r.pages[0]!.findings).toContainEqual(expect.objectContaining({ ruleId: "C1", level: "fail", message: "Check crashed: boom" }));
    } finally {
      PAGE_CHECKS.C1 = original;
    }
  });
});

describe("photo spaces (I9)", () => {
  it("a labelled photo space is a warning on a preview, not a failure", () => {
    const html = proHtml.replace("</main>", '<figure class="photo-space" data-photo-slot="bathroom" style="aspect-ratio:4/3"><figcaption>Your photo · a finished bathroom</figcaption></figure></main>');
    const i9 = run(html).pages[0]!.findings.filter((f) => f.ruleId === "I9");
    expect(i9.map((f) => f.level)).toEqual(["warn"]);
  });

  it("the publish scan finds photo spaces and [CLIENT TO SUPPLY] markers on every page", () => {
    const dir = mkdtempSync(join(tmpdir(), "la-unfinished-"));
    try {
      mkdirSync(join(dir, "about"));
      writeFileSync(join(dir, "index.html"), '<figure data-photo-slot="a"><figcaption>Your photo · the van</figcaption></figure><figure data-photo-slot="b"></figure>');
      writeFileSync(join(dir, "about", "index.html"), "<p>Gas Safe [CLIENT TO SUPPLY]</p>");
      writeFileSync(join(dir, "contact.html"), "<p>All done</p>");
      const found = unfinishedContent(dir).sort((a, b) => a.page.localeCompare(b.page));
      expect(found).toEqual([
        { page: "about/index.html", photoSpaces: 0, clientToSupply: 1 },
        { page: "index.html", photoSpaces: 2, clientToSupply: 0 },
      ]);
      expect(describeUnfinished(found)).toBe("2 photo spaces and 1 [CLIENT TO SUPPLY] marker on about/index.html, index.html");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("helpers", () => {
  it("reading grade: plain copy scores low, dense copy high", () => {
    const plain = "We fix boilers. We come the same day. We tell you the price first. You pay when it works. ".repeat(6);
    const dense = "Comprehensive infrastructure modernisation necessitates considerable organisational deliberation regarding efficiency. ".repeat(10);
    expect(fleschKincaidGrade(plain)!).toBeLessThan(5);
    expect(fleschKincaidGrade(dense)!).toBeGreaterThan(14);
    expect(fleschKincaidGrade("Too short.")).toBeNull();
  });

  it("OKLCH hue puts Tailwind indigo-500 in the violet band", () => {
    const o = oklchOf("#6366f1")!;
    expect(o.h).toBeGreaterThan(255);
    expect(o.h).toBeLessThan(315);
    expect(oklchOf("not-a-colour")).toBeNull();
  });

  it("loads a built site from disk with its stylesheets", () => {
    const dir = mkdtempSync(join(tmpdir(), "qa-site-"));
    try {
      mkdirSync(join(dir, "css"));
      mkdirSync(join(dir, "services"));
      writeFileSync(join(dir, "css", "site.css"), "body { font-family: Inter; }");
      writeFileSync(join(dir, "index.html"), '<link rel="stylesheet" href="/css/site.css"><h1>x</h1>');
      writeFileSync(join(dir, "services", "boilers.html"), '<link rel="stylesheet" href="../css/site.css"><h1>y</h1>');
      const pages = loadSiteFromDir(dir);
      expect(pages.map((p) => [p.path, p.kind, p.css?.[0]?.name]).sort()).toEqual([
        ["index.html", "home", "css/site.css"],
        ["services/boilers.html", "service", "css/site.css"],
      ]);
      expect(kindFromPath("contact/index.html")).toBe("contact");
      expect(kindFromPath("about.html")).toBe("other");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
