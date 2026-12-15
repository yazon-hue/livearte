import type { FastifyInstance, FastifyReply } from "fastify";
import formbody from "@fastify/formbody";
import { and, desc, eq, inArray } from "drizzle-orm";
import { schema, type Db } from "@livearte/db";
import { acceptQuoteWithTerms, applyPaymentEvent, applySubscriptionEvent, PolicyError, projectForEngagement, quoteView, raiseEscalation, resolvePortalToken, type Terms } from "@livearte/core";
import { MissingIntegrationError, paymentEventFrom, subscriptionEventFrom, type PaymentGateway } from "@livearte/integrations";
import type Stripe from "stripe";
import { esc, gbp, page } from "./html";
import { registerDetails, type DetailsDeps } from "./portal-details";
import { registerProjectPortal, type ProjectPortalDeps } from "./portal-project";

export interface PortalDeps extends DetailsDeps, ProjectPortalDeps {
  db: Db;
  payments: PaymentGateway;
  /** Public address of this service, e.g. https://portal.livearte.example */
  publicUrl: string;
  terms: () => Terms;
  privacy: () => Terms;
  verifyStripe: (raw: Buffer, signature: string | undefined) => Stripe.Event;
}

/**
 * Very small Markdown subset for your legal pages: headings, paragraphs, lists, tables, bold and
 * links (site-relative or https only). Everything is escaped before any markup is added.
 */
export function renderLegal(md: string): string {
  const inline = (s: string) =>
    esc(s)
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\[([^\]]+)\]\((\/[^)\s]*|https:\/\/[^)\s]+)\)/g, '<a href="$2">$1</a>');
  const cells = (line: string) => line.trim().replace(/^\||\|$/g, "").split("|").map((x) => x.trim());
  const out: string[] = [];
  let list: "ul" | "ol" | null = null;
  let table: string[][] = [];
  const close = () => {
    if (list) out.push(`</${list}>`);
    list = null;
    if (table.length) {
      const [head, ...rows] = table;
      out.push(
        `<table><thead><tr>${head!.map((x) => `<th scope="col">${inline(x)}</th>`).join("")}</tr></thead><tbody>${rows
          .map((r) => `<tr>${r.map((x) => `<td>${inline(x)}</td>`).join("")}</tr>`)
          .join("")}</tbody></table>`,
      );
      table = [];
    }
  };
  for (const line of md.split("\n")) {
    const h = /^(#{1,3})\s+(.*)$/.exec(line);
    const ol = /^\d+\.\s+(.*)$/.exec(line);
    const ul = /^[-*]\s+(.*)$/.exec(line);
    if (line.trim().startsWith("|")) {
      if (list) {
        out.push(`</${list}>`);
        list = null;
      }
      if (!/^\|?\s*:?-{3,}/.test(line.trim())) table.push(cells(line));
    } else if (h) {
      close();
      out.push(`<h${h[1]!.length}>${inline(h[2]!)}</h${h[1]!.length}>`);
    } else if (ol || ul) {
      const want = ol ? "ol" : "ul";
      if (list !== want || table.length) {
        close();
        out.push(`<${want}>`);
        list = want;
      }
      out.push(`<li>${inline((ol ?? ul)![1]!)}</li>`);
    } else if (line.trim()) {
      close();
      out.push(`<p>${inline(line)}</p>`);
    } else close();
  }
  close();
  return out.join("\n");
}
export function registerPortal(app: FastifyInstance, deps: PortalDeps): void {
  const { db } = deps;
  const base = deps.publicUrl.replace(/\/$/, "");

  // Portal links carry a secret token: never let it leak to other sites or caches.
  app.addHook("onSend", async (req, reply) => {
    if (!req.url.startsWith("/portal") && req.url !== "/privacy") return;
    reply.header("Cache-Control", "no-store");
    reply.header("Referrer-Policy", "no-referrer");
    reply.header("X-Frame-Options", "DENY");
    reply.header("X-Content-Type-Options", "nosniff");
    reply.header("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; form-action 'self' https://checkout.stripe.com; frame-ancestors 'none'; base-uri 'none'");
  });

  const html = (reply: FastifyReply, status: number, title: string, body: string) => reply.code(status).type("text/html; charset=utf-8").send(page(title, body));
  const projectHome = registerProjectPortal(app, deps);
  const notFound = (reply: FastifyReply) =>
    html(reply, 404, "Link not found", `<h1>This link has expired or isn't valid</h1><p>Reply to your quote email and we'll send you a fresh link.</p>`);

  async function engagementState(engagementId: string) {
    const quotes = await db
      .select()
      .from(schema.quotes)
      .where(and(eq(schema.quotes.engagementId, engagementId), inArray(schema.quotes.status, ["sent", "accepted"])))
      .orderBy(desc(schema.quotes.createdAt));
    const payments = await db.select().from(schema.payments).where(eq(schema.payments.engagementId, engagementId));
    const depositPaid = payments.some((p) => p.kind === "deposit" && p.status === "succeeded");
    const depositPending = payments.some((p) => p.kind === "deposit" && p.status === "pending");
    return { quote: quotes[0], depositPaid, depositPending };
  }

  async function startCheckout(reply: FastifyReply, token: string, quoteId: string) {
    const v = await quoteView(db, quoteId);
    let session: { url: string };
    try {
      session = await deps.payments.createCheckout({
      kind: "deposit",
      quoteId,
      engagementId: v.quote.engagementId,
      amountPence: v.totals.depositPence,
      description: `Deposit: ${v.package?.name ?? "website"} for ${v.account.name}`,
      customerEmail: v.contact?.email ?? undefined,
      successUrl: `${base}/portal/${token}/paid`,
      cancelUrl: `${base}/portal/${token}`,
      });
    } catch (err) {
      if (!(err instanceof MissingIntegrationError)) throw err;
      // No silent fallback: you're told what's missing, the customer is told what happens next.
      await raiseEscalation(db, { kind: "missing_credential", summary: `${err.message}. A customer is waiting to pay a deposit.`, dedupeKey: `credential:${err.variable}` });
      return html(reply, 503, "Payment not available", `<h1>Online payment isn't available right now</h1><p>Your acceptance is saved. We'll email you a payment link within one working day.</p>`);
    }
    return reply.redirect(session.url, 303);
  }

  app.register(async (scope) => {
    await scope.register(formbody);

    scope.get<{ Params: { token: string } }>("/portal/:token", async (req, reply) => {
      const engagementId = await resolvePortalToken(db, req.params.token);
      if (!engagementId) return notFound(reply);
      const project = await projectForEngagement(db, engagementId);
      if (project) return projectHome(reply, req.params.token, engagementId, project);
      const st = await engagementState(engagementId);
      if (!st.quote) return html(reply, 200, "No open quote", `<h1>Nothing to accept right now</h1><p>We'll email you when your quote is ready.</p>`);
      const v = await quoteView(db, st.quote.id);
      const terms = deps.terms();
      const t = esc(req.params.token);
      const summary = `<h1>Your quote for ${esc(v.account.name)}</h1>
<div class="box"><table>${v.lines.map((l) => `<tr><td>${esc(l.description)}</td><td>${gbp(l.unitPricePence * l.quantity)}</td></tr>`).join("")}
<tr class="total"><td>Total</td><td>${gbp(v.totals.oneOffPence)}</td></tr>
<tr><td>Deposit due now (${v.quote.depositBp / 100}%)</td><td>${gbp(v.totals.depositPence)}</td></tr>
<tr><td>Balance, due before your site goes live</td><td>${gbp(v.totals.balancePence)}</td></tr></table>
${Array.isArray(v.package?.inclusions) && v.package.inclusions.length ? `<ul>${(v.package.inclusions as string[]).map((i) => `<li>${esc(i)}</li>`).join("")}</ul>` : ""}</div>`;

      if (st.depositPaid)
        return html(reply, 200, "Deposit received", `${summary}<h2>Deposit received. Thank you.</h2><p>Next, tell us about your business so we can start designing.</p><p><a href="/portal/${t}/details">Tell us about your business</a></p><p><a href="/portal/${t}/photos">Upload photos and your logo</a></p>`);
      if (st.depositPending)
        return html(reply, 200, "Payment being checked", `${summary}<h2>We've received a payment and are checking it</h2><p>We'll be in touch within one working day.</p>`);
      if (st.quote.status === "accepted")
        return html(reply, 200, "Pay your deposit", `${summary}<form method="post" action="/portal/${t}/pay"><input type="hidden" name="quoteId" value="${esc(st.quote.id)}"><button>Pay ${gbp(v.totals.depositPence)} deposit</button></form><p class="note">Payments are taken securely by Stripe.</p>`);
      if (terms.unconfirmed.length)
        return html(reply, 200, "Quote", `${summary}<p class="note">You'll be able to accept this quote online shortly. Reply to our email if you'd like to go ahead now.</p>`);

      return html(
        reply,
        200,
        "Your quote",
        `${summary}<form method="post" action="/portal/${t}/accept">
<input type="hidden" name="quoteId" value="${esc(st.quote.id)}">
<label for="signer">Your full name</label><input type="text" id="signer" name="signerName" required autocomplete="name">
<div class="check"><input type="checkbox" id="agree" name="agree" value="yes" required><label for="agree" style="margin:0;font-weight:400">I accept this quote and Livearte's <a href="/portal/${t}/terms" target="_blank" rel="noopener">terms of business</a> (version ${esc(terms.version)}).</label></div>
<button>Accept and pay ${gbp(v.totals.depositPence)} deposit</button></form><p class="note">Payments are taken securely by Stripe. We never see your card details.</p>`,
      );
    });

    scope.get<{ Params: { token: string } }>("/portal/:token/terms", async (req, reply) => {
      if (!(await resolvePortalToken(db, req.params.token))) return notFound(reply);
      const terms = deps.terms();
      // A draft with gaps is for you and your solicitor, not for customers.
      if (terms.unconfirmed.length) return html(reply, 200, "Terms of business", `<h1>Our terms are being finalised</h1><p>Reply to our email and we'll send them to you.</p>`);
      return html(reply, 200, "Terms of business", `<p class="note">Version ${esc(terms.version)}</p>${renderLegal(terms.markdown)}`);
    });

    scope.post<{ Params: { token: string }; Body: { quoteId?: string; signerName?: string; agree?: string } }>("/portal/:token/accept", async (req, reply) => {
      const engagementId = await resolvePortalToken(db, req.params.token);
      if (!engagementId) return notFound(reply);
      const terms = deps.terms();
      if (terms.unconfirmed.length) return html(reply, 409, "Not available yet", `<h1>Online acceptance isn't open yet</h1><p>Reply to our email and we'll take it from there.</p>`);
      if (req.body?.agree !== "yes" || !req.body.quoteId) return html(reply, 400, "Please confirm", `<h1>Please tick the box to accept the terms</h1><p><a href="/portal/${esc(req.params.token)}">Back to your quote</a></p>`);
      try {
        await acceptQuoteWithTerms(
          db,
          { engagementId, quoteId: req.body.quoteId, signerName: req.body.signerName ?? "", termsVersion: terms.version, ip: req.ip, userAgent: req.headers["user-agent"] },
          "customer:portal",
        );
      } catch (err) {
        if (err instanceof PolicyError) return html(reply, 400, "Can't accept", `<h1>${esc(err.message)}</h1><p><a href="/portal/${esc(req.params.token)}">Back to your quote</a></p>`);
        throw err;
      }
      return startCheckout(reply, req.params.token, req.body.quoteId);
    });

    scope.post<{ Params: { token: string }; Body: { quoteId?: string } }>("/portal/:token/pay", async (req, reply) => {
      const engagementId = await resolvePortalToken(db, req.params.token);
      if (!engagementId) return notFound(reply);
      const st = await engagementState(engagementId);
      if (!st.quote || st.quote.id !== req.body?.quoteId || st.quote.status !== "accepted" || st.depositPaid || st.depositPending)
        return reply.redirect(`/portal/${req.params.token}`, 303);
      return startCheckout(reply, req.params.token, st.quote.id);
    });

    scope.get<{ Params: { token: string } }>("/portal/:token/paid", async (req, reply) => {
      if (!(await resolvePortalToken(db, req.params.token))) return notFound(reply);
      // Stripe's webhook, not this page, is what records the payment.
      return html(reply, 200, "Thank you", `<h1>Thank you</h1><p>Your payment is being confirmed. We'll email you as soon as it clears, with the next step.</p><p><a href="/portal/${esc(req.params.token)}">Back to your quote</a></p>`);
    });
  });

  // Public: linked from the terms, every portal page and the quote email.
  app.get("/privacy", async (_req, reply) => {
    const notice = deps.privacy();
    return html(reply, 200, "Privacy notice", `<p class="note">Version ${esc(notice.version)}</p>${renderLegal(notice.markdown)}`);
  });

  registerDetails(app, deps);

  // Stripe needs the exact raw body to check the signature, so this route gets its own parser.
  app.register(async (scope) => {
    scope.addContentTypeParser("application/json", { parseAs: "buffer" }, (_req, body, done) => done(null, body));
    scope.post("/webhooks/stripe", async (req, reply) => {
      let event: Stripe.Event;
      try {
        event = deps.verifyStripe(req.body as Buffer, req.headers["stripe-signature"] as string | undefined);
      } catch (err) {
        req.log.warn({ err: (err as Error).message }, "rejected Stripe webhook");
        return reply.code(400).send({ error: "invalid signature" });
      }
      // With live keys, a test-mode event is never real money: ignore it entirely.
      const livemode = event.livemode !== false;
      if (!livemode && process.env.STRIPE_SECRET_KEY?.startsWith("sk_live_")) {
        req.log.warn({ type: event.type }, "ignored a test-mode Stripe event while live");
        return { received: true, ignored: "test_mode" };
      }
      const sub = subscriptionEventFrom(event);
      if (sub) {
        const r = await applySubscriptionEvent(db, sub.type === "invoice_paid" || sub.type === "invoice_failed" ? { ...sub, livemode } : sub, "webhook:stripe");
        req.log.info({ type: event.type, outcome: r.outcome }, "stripe subscription event applied");
        return { received: true, ...r };
      }
      const ev = paymentEventFrom(event);
      if (!ev) return { received: true, ignored: event.type };
      // Errors propagate as 500, so Stripe retries; applying an event twice is harmless.
      const result = await applyPaymentEvent(db, { ...ev, livemode }, "webhook:stripe");
      req.log.info({ type: event.type, outcome: result.outcome }, "stripe event applied");
      return { received: true, ...result };
    });
  });
}
