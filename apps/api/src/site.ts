import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import formbody from "@fastify/formbody";
import type { FastifyInstance, FastifyReply } from "fastify";
import type { Db } from "@livearte/db";
import { BUSINESS, listPriceBook, startFromWebsite, validateWebStart, ValidationError, WEB_TRADES, type PriceBookEntry, type Terms, type WebStartInput } from "@livearte/core";
import type { HumanCheck } from "@livearte/integrations";
import { esc } from "./html";
import { renderLegal } from "./portal";

export interface SiteDeps {
  db: Db;
  /** Public address of this service, used for the canonical link. */
  publicUrl: string;
  contactEmail: string;
  terms: () => Terms;
  /** Cloudflare Turnstile. Without it the start form stays off and says so; nothing is faked. */
  human?: HumanCheck;
  /** Sign-ups one IP address may send in an hour. */
  startsPerHourPerIp?: number;
}

/** The trades the live preview can draw (site.js has their words and colours). */
const PREVIEW_TRADES = ["plumber", "electrician", "builder", "cafe", "salon", "florist"] as const;
const LOOKS: Record<string, string> = { editorial: "l1", bold: "l2", warm: "l3" };

const publicDir = join(dirname(fileURLToPath(import.meta.url)), "..", "public");
function asset(name: string) {
  const body = readFileSync(join(publicDir, name), "utf8");
  return { body, path: `/assets/${name.replace(/\.(\w+)$/, `.${createHash("sha256").update(body).digest("hex").slice(0, 10)}.$1`)}` };
}

const FONTS =
  "https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,400;0,500;1,400;1,500&family=Cormorant+SC:wght@500&family=Jost:wght@300;400;500&family=Young+Serif&family=Bricolage+Grotesque:opsz,wght@12..96,400..800&family=DM+Serif+Display:ital@0;1&family=Hanken+Grotesk:wght@400;500;600&display=swap";
const gbp0 = (pence: number) => `£${(pence / 100).toLocaleString("en-GB", { maximumFractionDigits: 2 })}`;
const WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const count = (n: number) => WORDS[n] ?? String(n);
const pages = (p: PriceBookEntry) => (p.maxPages === 1 ? "One page" : p.maxPages ? `Up to ${count(p.maxPages)} pages` : "As many pages as you need");
/** The first-draft promise. Masterpiece is checked by hand, so it gets longer. */
const draftTime = (p: PriceBookEntry) => (p.pricePence > 100_000 ? "first draft in 3 to 5 working days" : "first draft in 1 to 2 working days");
const rounds = (p: PriceBookEntry) => (p.revisionRounds === null ? "unlimited rounds of changes" : `${count(p.revisionRounds)} round${p.revisionRounds === 1 ? "" : "s"} of changes`);

/** Small sliding-window limiter, per address, kept in memory (one api instance). */
function limiter(max: number, windowMs: number) {
  const hits = new Map<string, number[]>();
  return (key: string) => {
    const now = Date.now();
    const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
    if (recent.length >= max) {
      hits.set(key, recent);
      return false;
    }
    recent.push(now);
    hits.set(key, recent);
    if (hits.size > 10_000) for (const [k, v] of hits) if (!v.some((t) => now - t < windowMs)) hits.delete(k);
    return true;
  };
}

/**
 * Livearte's own public site: the landing page with the live preview, the start form that
 * turns a visitor into a quote, and the public terms. Prices always come from the price book.
 */
export function registerSite(app: FastifyInstance, deps: SiteDeps): void {
  const css = asset("site.css");
  const js = asset("site.js");
  const base = deps.publicUrl.replace(/\/$/, "");
  const allow = limiter(deps.startsPerHourPerIp ?? 5, 3_600_000);

  const shell = (o: { title: string; description: string; path: string; body: string; script?: boolean; turnstile?: boolean; index?: boolean }) => `<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(o.title)}</title>
<meta name="description" content="${esc(o.description)}">
${o.index === false ? `<meta name="robots" content="noindex">` : `<link rel="canonical" href="${esc(base + o.path)}">`}
<meta property="og:title" content="${esc(o.title)}">
<meta property="og:description" content="${esc(o.description)}">
<meta property="og:type" content="website">
<meta name="theme-color" content="#0f0e0c">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' fill='%23121212'/%3E%3Ccircle cx='32' cy='32' r='27' fill='none' stroke='%23C9A45C' stroke-width='1.5'/%3E%3Ctext x='32' y='42' text-anchor='middle' font-family='Georgia,serif' font-size='28' fill='%23C9A45C'%3EL%3C/text%3E%3C/svg%3E">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="${FONTS}">
<link rel="stylesheet" href="${css.path}">
${o.script ? `<script src="${js.path}" defer></script>` : ""}
${o.turnstile ? `<script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>` : ""}
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header class="bar">
  <a class="logo" href="/">LIVEARTE</a>
  <nav aria-label="Main"><a href="/#prices">Prices</a><a href="/#how">How it works</a><a href="mailto:${esc(deps.contactEmail)}">Contact</a><a class="start" href="/start">Get started</a></nav>
</header>
${o.body}
<footer class="foot">
  <span>Livearte, ${esc(BUSINESS.address)}. Full business details are in our <a href="/terms">terms</a>.</span>
  <span><a href="mailto:${esc(deps.contactEmail)}">${esc(deps.contactEmail)}</a> · <a href="/terms">Terms of business</a> · <a href="/privacy">Privacy notice</a></span>
</footer>
</body>
</html>`;

  const send = (reply: FastifyReply, status: number, html: string) => reply.code(status).type("text/html; charset=utf-8").send(html);

  app.register(async (scope) => {
    await scope.register(formbody);
    scope.addHook("onSend", async (req, reply) => {
      if (req.url.startsWith("/assets/")) return;
      reply.header("Cache-Control", "no-cache");
      reply.header("Referrer-Policy", "strict-origin-when-cross-origin");
      reply.header("X-Frame-Options", "DENY");
      reply.header("X-Content-Type-Options", "nosniff");
      reply.header(
        "Content-Security-Policy",
        "default-src 'none'; script-src 'self' https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self' https://challenges.cloudflare.com; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
      );
    });

    for (const a of [css, js])
      scope.get(a.path, async (_req, reply) =>
        reply
          .type(a === css ? "text/css; charset=utf-8" : "text/javascript; charset=utf-8")
          .header("Cache-Control", "public, max-age=31536000, immutable")
          .header("X-Content-Type-Options", "nosniff")
          .send(a.body),
      );

    scope.get("/robots.txt", async (_req, reply) => reply.type("text/plain").send(`User-agent: *\nDisallow: /portal/\nDisallow: /u/\nAllow: /\n`));

    // ---------- Landing page ----------
    scope.get("/", async (_req, reply) => {
      const pkgs = await listPriceBook(deps.db, { kind: "package" });
      const from = pkgs.length ? Math.min(...pkgs.map((p) => p.pricePence)) : null;
      const trades = PREVIEW_TRADES.map(
        (k, i) => `<label><input type="radio" name="trade" value="${k}"${i === 0 ? " checked" : ""}><span>${esc(WEB_TRADES[k])}</span></label>`,
      ).join("");
      const body = `<main class="hero intro" id="hero">
  <canvas id="dust" aria-hidden="true"></canvas>
  <div class="glow" aria-hidden="true"></div>
  <div class="grain" aria-hidden="true"></div>
  <div class="wrap" id="main">
    <div>
      <p class="kicker">Websites for local businesses</p>
      <h1 id="h1">See your new website <em>before</em> you spend a&nbsp;penny.</h1>
      <p class="lede">Type your business name and watch it take shape. Then we design the real one around your own photos, prices and reviews.</p>
      <form id="start" action="/start" method="get">
        <div class="namebox">
          <label class="cap" for="biz">Your business name</label>
          <input class="name" id="biz" name="business" autocomplete="organization" placeholder="Harbour Plumbing" maxlength="80">
        </div>
        <fieldset class="trades" id="trades"><legend class="cap">What you do</legend>${trades}</fieldset>
        <input type="hidden" name="look" id="lookField" value="editorial">
        <button class="cta" type="submit" id="go">Start designing my website
          <svg width="18" height="12" viewBox="0 0 18 12" aria-hidden="true"><path d="M0 6h16M11 1l5 5-5 5" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>
        </button>
        <p class="fine" id="fine">${from !== null ? `Fixed prices from ${gbp0(from)}. ` : ""}You see your quote before you pay anything.</p>
      </form>
    </div>
    <div class="stage" id="stage">
      <div class="controls">
        <div class="looks" role="group" aria-label="Choose a look for the preview">
          <button type="button" data-look="l1" aria-pressed="true">Editorial</button>
          <button type="button" data-look="l2" aria-pressed="false">Bold</button>
          <button type="button" data-look="l3" aria-pressed="false">Warm</button>
        </div>
        <p class="fontnote" id="fontnote"></p>
      </div>
      <div class="tilt" id="tilt">
        <div class="frame">
          <div class="chrome"><i></i><i></i><i></i><span class="url" id="url">yourbusiness.co.uk</span></div>
          <div class="vp" id="vpD" aria-hidden="true"></div>
          <div class="scan" id="scan"></div>
        </div>
        <div class="phone" aria-hidden="true"><div class="vp" id="vpM"></div></div>
      </div>
      <p class="note">A first sketch to show the idea. Your finished site is designed to order, and the dashed boxes are filled with your real details, never made up.</p>
    </div>
  </div>
  <button class="pause" id="pause" type="button" aria-pressed="false">
    <svg width="10" height="12" viewBox="0 0 10 12" aria-hidden="true"><path d="M1 0h3v12H1zM6 0h3v12H6z" fill="currentColor"/></svg>
    <span>Pause motion</span>
  </button>
</main>

<section class="prices" id="prices" aria-labelledby="prices-h">
  <h2 id="prices-h" class="hp">Packages and prices</h2>
  ${pkgs
    .map(
      (p) => `<div><h3>${esc(p.name)}</h3><p class="p">${gbp0(p.pricePence)}</p><p class="d">${esc(p.description)}</p>
    <p class="facts">${esc(pages(p))} · ${esc(rounds(p))} · ${esc(draftTime(p))} · ${p.depositBp / 100}% deposit to start</p>
    ${Array.isArray(p.inclusions) && p.inclusions.length ? `<ul class="incl">${(p.inclusions as string[]).map((i) => `<li>${esc(i)}</li>`).join("")}</ul>` : ""}</div>`,
    )
    .join("\n  ")}
</section>

<section class="section" id="how" aria-labelledby="how-h">
  <h2 class="t" id="how-h">From your first click to your site going live</h2>
  <ol class="steps">
    <li><b>Tell us the basics</b><p>Your business name, what you do and which package. We email your fixed-price quote, usually within minutes.</p></li>
    <li><b>Say yes and pay the deposit</b><p>Accept the quote and our terms on your private page, and pay the deposit by card. Nothing is agreed until you do.</p></li>
    <li><b>Tell us about your business</b><p>Your services, prices, reviews and photos. Everything on your site comes from what you give us. Your first draft follows within 1 to 2 working days (3 to 5 for Masterpiece).</p></li>
    <li><b>Approve it and go live</b><p>Review a preview on your phone and computer, ask for changes, then pay the balance and it goes live.</p></li>
  </ol>
</section>`;
      return send(
        reply,
        200,
        shell({
          title: "Livearte · Websites for local businesses, designed to order",
          description: `Fixed-price websites for UK trades, cafés, salons and local businesses${from !== null ? `, from ${gbp0(from)}` : ""}. See a first sketch of yours in seconds, then get your quote by email.`,
          path: "/",
          body,
          script: true,
        }),
      );
    });

    // ---------- Public terms ----------
    scope.get("/terms", async (_req, reply) => {
      const t = deps.terms();
      return send(
        reply,
        200,
        shell({
          title: "Terms of business · Livearte",
          description: "Livearte's terms of business.",
          path: "/terms",
          body: `<main class="formpage legal" id="main"><p class="fine">Version ${esc(t.version)}</p>${renderLegal(t.markdown)}</main>`,
        }),
      );
    });

    // ---------- Start form ----------
    type Values = Partial<Record<"business" | "trade" | "look" | "name" | "email" | "package" | "message", string>>;
    const form = async (v: Values, errors: Record<string, string> = {}, alert?: string) => {
      const pkgs = await listPriceBook(deps.db, { kind: "package" });
      const field = (k: keyof Values) => (errors[k] ? ` aria-invalid="true" aria-describedby="${k}-err"` : "");
      const err = (k: string) => (errors[k] ? `<span class="bad" id="${k}-err">${esc(errors[k])}</span>` : "");
      const chosen = v.package ?? "";
      const trades = Object.entries(WEB_TRADES)
        .map(([k, label]) => `<option value="${k}"${v.trade === k ? " selected" : ""}>${esc(label)}</option>`)
        .join("");
      const pkgOptions = [
        ...pkgs.map(
          (p) => `<label class="pkg"><input type="radio" name="package" value="${esc(p.code)}"${chosen === p.code ? " checked" : ""} required><b>${esc(p.name)}</b><span class="pr">${gbp0(p.pricePence)}</span><small>${esc(pages(p))}, ${esc(rounds(p))}, ${esc(draftTime(p))}${p.pricePence > 100_000 ? ". Checked by hand before it's sent." : ""}</small></label>`,
        ),
        `<label class="pkg"><input type="radio" name="package" value="unsure"${chosen === "unsure" ? " checked" : ""}><b>Not sure yet</b><span class="pr">Ask us</span><small>We reply within one working day to help you choose.</small></label>`,
      ].join("");
      const on = Boolean(deps.human);
      return `<main class="formpage" id="main">
  <p class="kicker">Start your website</p>
  <h1>Let's get your quote to you.</h1>
  <p class="lede">A few details and your fixed-price quote arrives by email, with a private link to accept it. You won't pay anything until you've seen it and said yes.</p>
  ${alert ? `<p class="alert" role="alert">${esc(alert)}</p>` : ""}
  ${on ? "" : `<p class="alert calm">Online sign-up isn't switched on yet. Email <a href="mailto:${esc(deps.contactEmail)}">${esc(deps.contactEmail)}</a> with your business name and what you're after, and we'll send your quote.</p>`}
  <form method="post" action="/start" novalidate${on ? "" : " hidden"}>
    <div class="field"><label class="cap" for="f-business">Business name</label>
      <input type="text" id="f-business" name="business" value="${esc(v.business ?? "")}" autocomplete="organization" maxlength="80" required${field("business")}>${err("business")}</div>
    <div class="field"><label class="cap" for="f-trade">What you do</label>
      <select id="f-trade" name="trade"><option value="">Choose one</option>${trades}</select></div>
    <div class="field"><label class="cap" for="f-name">Your name</label>
      <input type="text" id="f-name" name="name" value="${esc(v.name ?? "")}" autocomplete="name" maxlength="80" required${field("name")}>${err("name")}</div>
    <div class="field"><label class="cap" for="f-email">Your email</label>
      <input type="email" id="f-email" name="email" value="${esc(v.email ?? "")}" autocomplete="email" maxlength="254" required${field("email")}>
      <span class="hint">We send your quote and private link here.</span>${err("email")}</div>
    <fieldset class="pkgs"${errors.package ? ` aria-describedby="package-err"` : ""}><legend class="cap">Which package?</legend>${pkgOptions}</fieldset>${err("package") ? `<div class="field">${err("package")}</div>` : ""}
    <div class="field"><label class="cap" for="f-message">Anything we should know? (optional)</label>
      <textarea id="f-message" name="message" maxlength="2000"${field("message")}>${esc(v.message ?? "")}</textarea>${err("message")}</div>
    <div class="hp" aria-hidden="true"><label for="f-website">Leave this empty</label><input type="text" id="f-website" name="website" tabindex="-1" autocomplete="off"></div>
    <input type="hidden" name="look" value="${esc(v.look && v.look in LOOKS ? v.look : "")}">
    ${on ? `<div class="cf-turnstile" data-sitekey="${esc(deps.human!.siteKey)}" data-theme="dark" data-size="flexible"></div>` : ""}
    <button class="cta" type="submit">Send me my quote
      <svg width="18" height="12" viewBox="0 0 18 12" aria-hidden="true"><path d="M0 6h16M11 1l5 5-5 5" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>
    </button>
    <p class="privacy">We use these details to send your quote and, if you go ahead, to build your website. We don't add you to any mailing list. See our <a href="/privacy">privacy notice</a>.</p>
  </form>
</main>`;
    };
    const startPage = async (reply: FastifyReply, status: number, v: Values, errors?: Record<string, string>, alert?: string) =>
      send(
        reply,
        status,
        shell({ title: "Start your website · Livearte", description: "Get a fixed-price quote for your website by email.", path: "/start", body: await form(v, errors, alert), turnstile: Boolean(deps.human), index: false }),
      );

    scope.get<{ Querystring: Values }>("/start", async (req, reply) => {
      const q = req.query ?? {};
      const v: Values = { business: String(q.business ?? "").slice(0, 80), trade: q.trade && q.trade in WEB_TRADES ? q.trade : undefined, look: q.look && q.look in LOOKS ? q.look : undefined };
      return startPage(reply, 200, v);
    });

    scope.post<{ Body: Values & { website?: string; "cf-turnstile-response"?: string } }>("/start", async (req, reply) => {
      const b = req.body ?? {};
      const v: Values = {
        business: String(b.business ?? ""),
        trade: String(b.trade ?? "") || undefined,
        look: String(b.look ?? "") || undefined,
        name: String(b.name ?? ""),
        email: String(b.email ?? ""),
        package: String(b.package ?? "") || undefined,
        message: String(b.message ?? ""),
      };
      if (!deps.human) return startPage(reply, 503, v);
      if (!allow(req.ip)) return startPage(reply, 429, v, {}, `That's a lot of sign-ups from one connection. Please try again in an hour, or email ${deps.contactEmail}.`);

      const input: WebStartInput = { businessName: v.business!, contactName: v.name!, email: v.email!, packageCode: v.package ?? "", trade: v.trade, look: v.look, message: v.message };
      try {
        // Check the fields before asking Cloudflare, so a typo doesn't use up the visitor's check.
        validateWebStart(input);
      } catch (err) {
        if (!(err instanceof ValidationError)) throw err;
        const errors = Object.fromEntries(err.issues.map((i) => [i.path ?? "form", i.message]));
        return startPage(reply, 422, v, errors, "Please check the highlighted fields.");
      }
      // A bot that filled the hidden field gets the same page as a person, and nothing is saved.
      if (String(b.website ?? "").trim()) return done(reply, v.email!);
      if (!(await deps.human.verify(String(b["cf-turnstile-response"] ?? ""), req.ip)))
        return startPage(reply, 422, v, {}, "We couldn't confirm you're a person. Please tick the check box again and resend.");

      const r = await startFromWebsite(deps.db, input);
      req.log.info({ outcome: r.outcome }, "website start");
      if (r.outcome === "busy")
        return startPage(reply, 503, v, {}, `We've had a lot of sign-ups today, so the form is paused until tomorrow. Email ${deps.contactEmail} and we'll send your quote.`);
      return done(reply, v.email!);
    });

    // The same page whatever happened, so it never reveals whether an email is already a customer.
    const done = (reply: FastifyReply, email: string) =>
      send(
        reply,
        200,
        shell({
          title: "Check your inbox · Livearte",
          description: "Your quote is on its way.",
          path: "/start",
          index: false,
          body: `<main class="formpage" id="main">
  <p class="kicker">Thank you</p>
  <h1>Check your inbox.</h1>
  <div class="done">
    <p>We've emailed <strong>${esc(email.trim().toLowerCase())}</strong> with your quote and a private link to accept it. It usually arrives within a few minutes; if it doesn't, check your spam folder.</p>
    <p>If you chose Masterpiece or weren't sure which package, we check it by hand and you'll hear from us within one working day.</p>
    <p>Nothing is agreed and you won't pay anything until you've seen your quote and said yes.</p>
  </div>
  <p><a class="cta" href="/">Back to the home page</a></p>
</main>`,
        }),
      );
  });
}

export const _test = { limiter };
