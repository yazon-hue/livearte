import type { FastifyInstance, FastifyReply } from "fastify";
import formbody from "@fastify/formbody";
import { and, desc, eq } from "drizzle-orm";
import { schema, type Db } from "@livearte/db";
import {
  approveSite,
  carePlanOffer,
  domainForProject,
  latestPassingBuild,
  previewReleaseAt,
  markCareCancelling,
  openTicket,
  paidDomainAddonPence,
  parseDomainName,
  projectForEngagement,
  quoteView,
  raiseEscalation,
  requestDomain,
  requestRevision,
  resolvePortalToken,
  revisionSummary,
  ValidationError,
  MAX_CHANGES_CHARS,
} from "@livearte/core";
import { MissingIntegrationError, type DomainRegistrar, type PaymentGateway, type SubscriptionGateway } from "@livearte/integrations";
import { esc, gbp, page } from "./html";

/**
 * The customer's page once their project has started (M5): review the preview, approve it or
 * ask for changes, pay the balance, set up their web address, start or stop the care plan, and
 * ask for help. Plain server-rendered forms, no script.
 */
export interface ProjectPortalDeps {
  db: Db;
  payments: PaymentGateway;
  subscriptions: SubscriptionGateway;
  registrar: DomainRegistrar;
  publicUrl: string;
}

type Project = typeof schema.projects.$inferSelect;

const STAGE: Record<string, string> = {
  requirements: "We're waiting for your business details",
  awaiting_customer: "We're waiting to hear from you",
  dormant: "Paused",
  brief: "We're planning your design",
  building: "We're building your site",
  preview: "We're building your site",
  qa: "We're checking your site",
  qa_failed: "We're polishing your site",
  qa_passed: "Your site is nearly ready",
  revisions: "We're making your changes",
  client_review: "Your site is ready to review",
  final_payment: "Your site is approved",
  live: "Your site is live",
  aftercare: "Your site is live",
  escalated: "We're looking at something on your project",
  cancelled: "This project is closed",
};

export type ProjectHome = (reply: FastifyReply, token: string, engagementId: string, project: Project) => Promise<unknown>;

/** Registers the project routes and returns the project home page for the main portal page to use. */
export function registerProjectPortal(app: FastifyInstance, deps: ProjectPortalDeps): ProjectHome {
  const { db } = deps;
  const base = deps.publicUrl.replace(/\/$/, "");
  const html = (reply: FastifyReply, status: number, title: string, body: string) => reply.code(status).type("text/html; charset=utf-8").send(page(title, body));
  const back = (t: string) => `<p><a href="/portal/${esc(t)}">Back to your page</a></p>`;
  const notFound = (reply: FastifyReply) => html(reply, 404, "Link not found", `<h1>This link has expired or isn't valid</h1><p>Reply to any of our emails and we'll send you a fresh link.</p>`);
  const problem = (reply: FastifyReply, t: string, err: ValidationError) =>
    html(reply, 400, "Please check", `<div class="err"><strong>${esc(err.message)}</strong><ul>${err.issues.map((i) => `<li>${esc(i.message)}</li>`).join("")}</ul></div>${back(t)}`);

  async function projectFor(token: string) {
    const engagementId = await resolvePortalToken(db, token);
    if (!engagementId) return null;
    const project = await projectForEngagement(db, engagementId);
    return project ? { engagementId, project } : null;
  }

  async function acceptedQuote(engagementId: string) {
    const [q] = await db
      .select()
      .from(schema.quotes)
      .where(and(eq(schema.quotes.engagementId, engagementId), eq(schema.quotes.status, "accepted")))
      .orderBy(desc(schema.quotes.acceptedAt))
      .limit(1);
    return q ? quoteView(db, q.id) : undefined;
  }

  async function missingCredential(err: MissingIntegrationError, waiting: string) {
    await raiseEscalation(db, { kind: "missing_credential", summary: `${err.message}. ${waiting}`, dedupeKey: `credential:${err.variable}` });
  }

  /** The project home: what's happening and what the customer can do now. */
  async function projectHome(reply: FastifyReply, token: string, engagementId: string, project: Project) {
    const t = esc(token);
    const parts: string[] = [`<h1>${esc(STAGE[project.status] ?? "Your website")}</h1>`];
    const payments = await db.select().from(schema.payments).where(eq(schema.payments.engagementId, engagementId));

    if (["requirements", "awaiting_customer", "dormant", "brief", "escalated"].includes(project.status) && !project.wentLiveAt) {
      parts.push(`<p>Everything on your site comes from what you tell us.</p><p><a href="/portal/${t}/details">Your business details</a></p><p><a href="/portal/${t}/photos">Upload photos and your logo</a></p>`);
    }
    if (["building", "preview", "qa", "qa_failed", "qa_passed", "revisions"].includes(project.status)) {
      parts.push(`<p>We'll email you as soon as there's something to look at. You don't need to do anything right now.</p>`);
    }

    const build = project.status === "client_review" ? await latestPassingBuild(db, project.id) : undefined;
    const release = build ? await previewReleaseAt(db, build.id) : undefined;
    const held = !!release && release.getTime() > Date.now();
    if (held) {
      parts[0] = `<h1>Your site is nearly ready</h1>`;
      parts.push(`<p>We're putting the finishing touches to it. We'll email you as soon as it's ready to review. You don't need to do anything right now.</p>`);
    }
    if (project.status === "client_review" && !held) {
      const r = await revisionSummary(db, project.id);
      const rounds = project.wentLiveAt
        ? "These are the changes you asked for. Your live site doesn't change until you approve them."
        : r.allowance === null
          ? "You can ask for as many rounds of changes as you need."
          : r.remaining
            ? `Your package includes ${r.allowance} rounds of changes. You have ${r.remaining} left.`
            : "You've used all the rounds of changes in your package. Further changes need a short extra quote.";
      parts.push(
        `<div class="box"><p><strong>Preview:</strong> <a href="${esc(build?.previewUrl ?? "#")}" rel="noopener" target="_blank">${esc(build?.previewUrl ?? "link coming")}</a></p><p class="note">${esc(rounds)} Check it on your phone as well as a computer.</p></div>`,
        `<h2>Happy with it?</h2><form method="post" action="/portal/${t}/approve"><div class="check"><input type="checkbox" id="ok" name="confirm" value="yes" required><label for="ok" style="margin:0;font-weight:400">I've checked the site and approve it${project.wentLiveAt ? " going live" : ""}.</label></div><button>Approve my site</button></form>`,
        `<h2>Want changes?</h2><form method="post" action="/portal/${t}/changes"><label for="changes">What should we change? <span class="hint">List everything in one go: page, what it says now, what it should say.</span></label><textarea id="changes" name="changes" maxlength="${MAX_CHANGES_CHARS}" required></textarea><p><button>Send my changes</button></p></form>`,
      );
    }

    if (project.status === "final_payment") {
      const v = await acceptedQuote(engagementId);
      const final = payments.filter((p) => p.kind === "final");
      if (final.some((p) => p.status === "succeeded")) parts.push(`<p>Thank you, your balance has cleared. We're publishing your site now and will email you the moment it's live.</p>`);
      else if (final.some((p) => p.status === "pending")) parts.push(`<p>We've received a payment and are checking it. We'll be in touch within one working day.</p>`);
      else if (v)
        parts.push(
          `<p>Thank you for approving your site. The balance of <strong>${gbp(v.totals.balancePence)}</strong> is due, and your site goes live as soon as it clears.</p><form method="post" action="/portal/${t}/balance"><button>Pay ${gbp(v.totals.balancePence)} balance</button></form><p class="note">Payments are taken securely by Stripe. We never see your card details.</p>`,
        );
    }

    if (project.wentLiveAt) {
      parts.push(`<div class="box"><p><strong>Your site:</strong> <a href="${esc(project.liveUrl)}" rel="noopener" target="_blank">${esc(project.liveUrl)}</a></p></div>`);
      const care = await carePlanOffer(db, project.id);
      if (care.current) {
        const until = care.current.currentPeriodEnd ? care.current.currentPeriodEnd.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : null;
        parts.push(
          `<h2>Your care plan</h2><p>${care.current.status === "past_due" ? "Your last payment didn't go through. Stripe will try again; please check your card." : `Active, ${gbp(care.current.pricePence)} a month.`}${care.current.cancelAtPeriodEnd ? ` It ends${until ? ` on ${esc(until)}` : " at the end of this month"}.` : ""}</p>`,
          ...(project.status === "aftercare"
            ? [`<h3>Ask for a change</h3><form method="post" action="/portal/${t}/changes"><label for="changes">What should we change? <span class="hint">Small text, price or photo changes. You'll see a preview before it goes live.</span></label><textarea id="changes" name="changes" maxlength="${MAX_CHANGES_CHARS}" required></textarea><p><button>Send my change</button></p></form>`]
            : []),
          ...(care.current.cancelAtPeriodEnd ? [] : [`<form method="post" action="/portal/${t}/care/cancel"><p><button class="quiet">Cancel my care plan</button></p><p class="note">It stops at the end of the month you've paid for. Your site stays live.</p></form>`]),
        );
      } else if (care.eligible && care.plan) {
        parts.push(
          `<h2>Care plan: ${gbp(care.plan.pricePence)} a month</h2><ul>${((care.plan.inclusions as string[]) ?? []).map((i) => `<li>${esc(i)}</li>`).join("")}</ul><form method="post" action="/portal/${t}/care"><button>Start my care plan</button></form><p class="note">Billed monthly by Stripe. Cancel any time from this page.</p>`,
        );
      }
      parts.push(
        `<h2>Need help?</h2><form method="post" action="/portal/${t}/help"><label for="subject">Subject</label><input type="text" id="subject" name="subject" maxlength="150"><label for="body">How can we help?</label><textarea id="body" name="body" maxlength="4000" required></textarea><p><button>Send</button></p></form>`,
      );
    }

    if (project.status !== "cancelled") {
      const d = await domainForProject(db, project.id);
      if (d) {
        const state: Record<string, string> = {
          requested: project.wentLiveAt ? "We'll set it up shortly." : "We'll set it up when your site goes live.",
          registering: "We're registering it now.",
          registered: "Registered in your name. We're connecting it.",
          connecting: "We're connecting it to your site.",
          awaiting_dns: d.mode === "existing" ? "Waiting for the DNS record we emailed you. We check every few minutes." : "Waiting for the internet to catch up. This can take a few hours.",
          active: "Live.",
          failed: "We hit a problem and we're looking at it. We'll email you.",
        };
        parts.push(`<h2>Your web address</h2><p><strong>www.${esc(d.name)}</strong>: ${esc(state[d.status] ?? d.status)}</p>${["requested", "failed"].includes(d.status) ? `<p><a href="/portal/${t}/domain">Change it</a></p>` : ""}`);
      } else {
        parts.push(`<h2>Your web address</h2><p><a href="/portal/${t}/domain">Tell us your web address</a></p>`);
      }
    }
    return html(reply, 200, "Your website", parts.join("\n"));
  }

  app.register(async (scope) => {
    await scope.register(formbody);

    scope.post<{ Params: { token: string }; Body: { confirm?: string } }>("/portal/:token/approve", async (req, reply) => {
      const f = await projectFor(req.params.token);
      if (!f) return notFound(reply);
      if (req.body?.confirm !== "yes") return html(reply, 400, "Please confirm", `<h1>Please tick the box to approve your site</h1>${back(req.params.token)}`);
      try {
        const r = await approveSite(db, f.project.id, "customer:portal");
        return html(reply, 200, "Approved", r.outcome === "publishing" ? `<h1>Thank you</h1><p>We're publishing your changes now and will email you when they're live.</p>${back(req.params.token)}` : `<h1>Thank you for approving your site</h1><p>Pay the balance and it goes live.</p>${back(req.params.token)}`);
      } catch (err) {
        if (err instanceof ValidationError) return problem(reply, req.params.token, err);
        throw err;
      }
    });

    scope.post<{ Params: { token: string }; Body: { changes?: string } }>("/portal/:token/changes", async (req, reply) => {
      const f = await projectFor(req.params.token);
      if (!f) return notFound(reply);
      try {
        const r = await requestRevision(db, f.project.id, { changes: req.body?.changes ?? "", source: "portal" }, "customer:portal");
        return html(
          reply,
          200,
          "Thank you",
          r.outcome === "building"
            ? `<h1>Thank you, we're on it</h1><p>We'll make your changes, check them, and email you a new preview${r.round ? ` (round ${r.round})` : ""}.</p>${back(req.params.token)}`
            : `<h1>Thank you, we've saved your request</h1><p>It's beyond what's included, so we'll send you a short quote for it within one working day. Nothing changes until you agree.</p>${back(req.params.token)}`,
        );
      } catch (err) {
        if (err instanceof ValidationError) return problem(reply, req.params.token, err);
        throw err;
      }
    });

    scope.post<{ Params: { token: string } }>("/portal/:token/balance", async (req, reply) => {
      const f = await projectFor(req.params.token);
      if (!f) return notFound(reply);
      const payments = await db.select().from(schema.payments).where(eq(schema.payments.engagementId, f.engagementId));
      if (f.project.status !== "final_payment" || payments.some((p) => p.kind === "final" && ["succeeded", "pending"].includes(p.status))) return reply.redirect(`/portal/${req.params.token}`, 303);
      const v = await acceptedQuote(f.engagementId);
      if (!v) return reply.redirect(`/portal/${req.params.token}`, 303);
      try {
        const s = await deps.payments.createCheckout({
          kind: "final",
          quoteId: v.quote.id,
          engagementId: f.engagementId,
          amountPence: v.totals.balancePence,
          description: `Balance: ${v.package?.name ?? "website"} for ${v.account.name}`,
          customerEmail: v.contact?.email ?? undefined,
          successUrl: `${base}/portal/${req.params.token}/paid`,
          cancelUrl: `${base}/portal/${req.params.token}`,
        });
        return reply.redirect(s.url, 303);
      } catch (err) {
        if (!(err instanceof MissingIntegrationError)) throw err;
        await missingCredential(err, "A customer is waiting to pay their balance.");
        return html(reply, 503, "Payment not available", `<h1>Online payment isn't available right now</h1><p>We'll email you a payment link within one working day.</p>`);
      }
    });

    scope.get<{ Params: { token: string } }>("/portal/:token/domain", async (req, reply) => {
      const f = await projectFor(req.params.token);
      if (!f) return notFound(reply);
      const t = esc(req.params.token);
      const canRegister = (await paidDomainAddonPence(db, f.engagementId)) > 0;
      const d = await domainForProject(db, f.project.id);
      const reg = (d?.registrant ?? {}) as Record<string, string>;
      const field = (name: string, label: string, type = "text", auto = "") =>
        `<div class="field"><label for="${name}">${label}</label><input type="${type}" id="${name}" name="registrant.${name}" value="${esc(reg[name] ?? "")}"${auto ? ` autocomplete="${auto}"` : ""}></div>`;
      return html(
        reply,
        200,
        "Your web address",
        `<h1>Your web address</h1><form method="post" action="/portal/${t}/domain">
<label for="name">Web address <span class="hint">For example smithplumbing.co.uk</span></label><input type="text" id="name" name="name" value="${esc(d?.name ?? "")}" required>
<fieldset><legend>Do you already own it?</legend>
<div class="check"><input type="radio" id="m-existing" name="mode" value="existing" ${!canRegister || d?.mode !== "register" ? "checked" : ""}><label for="m-existing" style="margin:0;font-weight:400">Yes, I own it. Email me the one setting to change, and I'll keep my email exactly as it is.</label></div>
${canRegister ? `<div class="check"><input type="radio" id="m-register" name="mode" value="register" ${d?.mode === "register" ? "checked" : ""}><label for="m-register" style="margin:0;font-weight:400">No, please register it for me (it's on my quote). It will be registered in my name.</label></div>` : ""}
</fieldset>
${
  canRegister
    ? `<fieldset><legend>Who it's registered to <span class="hint">Only needed if we're registering it. The legal owner of the domain.</span></legend>
<div class="row">${field("firstName", "First name", "text", "given-name")}${field("lastName", "Last name", "text", "family-name")}</div>
${field("organization", "Business name (optional)", "text", "organization")}${field("address1", "Address", "text", "address-line1")}
<div class="row">${field("city", "Town", "text", "address-level2")}${field("postalCode", "Postcode", "text", "postal-code")}</div>
<div class="row">${field("email", "Email", "email", "email")}${field("phone", "Phone", "tel", "tel")}</div></fieldset>`
    : ""
}
<button>Save</button></form>${back(req.params.token)}`,
      );
    });

    scope.post<{ Params: { token: string }; Body: Record<string, string | undefined> }>("/portal/:token/domain", async (req, reply) => {
      const f = await projectFor(req.params.token);
      if (!f) return notFound(reply);
      const body = req.body ?? {};
      const mode = body.mode === "register" ? "register" : "existing";
      const registrant = Object.fromEntries(Object.entries(body).filter(([k]) => k.startsWith("registrant.")).map(([k, v]) => [k.slice("registrant.".length), v]));
      try {
        const name = parseDomainName(body.name ?? "");
        if (mode === "register" && name) {
          try {
            const q = await deps.registrar.check(name);
            if (!q.available) return problem(reply, req.params.token, new ValidationError("Already taken", [{ path: "name", message: `${name} is already registered by someone else. Try another.` }]));
          } catch (err) {
            // Can't check right now: save it anyway; it's checked again before buying.
            if (err instanceof MissingIntegrationError) await missingCredential(err, "A customer's domain can't be checked or registered.");
            else req.log.warn({ err }, "domain availability check failed");
          }
        }
        const r = await requestDomain(db, f.project.id, { mode, name: body.name ?? "", registrant }, "customer:portal");
        return html(reply, 200, "Saved", `<h1>Thank you</h1><p>We've saved <strong>${esc(r.name)}</strong>. ${f.project.wentLiveAt ? "We'll set it up shortly" : "We'll set it up when your site goes live"} and email you.</p>${back(req.params.token)}`);
      } catch (err) {
        if (err instanceof ValidationError) return problem(reply, req.params.token, err);
        throw err;
      }
    });

    scope.post<{ Params: { token: string } }>("/portal/:token/care", async (req, reply) => {
      const f = await projectFor(req.params.token);
      if (!f) return notFound(reply);
      const care = await carePlanOffer(db, f.project.id);
      if (!care.eligible || !care.plan) return reply.redirect(`/portal/${req.params.token}`, 303);
      const v = await acceptedQuote(f.engagementId);
      try {
        const s = await deps.subscriptions.createSubscriptionCheckout({
          engagementId: f.engagementId,
          projectId: f.project.id,
          planCode: care.plan.code,
          pricePence: care.plan.pricePence,
          description: `${care.plan.name}${v ? ` for ${v.account.name}` : ""}`,
          customerEmail: v?.contact?.email ?? undefined,
          successUrl: `${base}/portal/${req.params.token}/paid`,
          cancelUrl: `${base}/portal/${req.params.token}`,
        });
        return reply.redirect(s.url, 303);
      } catch (err) {
        if (!(err instanceof MissingIntegrationError)) throw err;
        await missingCredential(err, "A customer wants to start a care plan.");
        return html(reply, 503, "Not available", `<h1>Online sign-up isn't available right now</h1><p>We'll email you a link within one working day.</p>`);
      }
    });

    scope.post<{ Params: { token: string } }>("/portal/:token/care/cancel", async (req, reply) => {
      const f = await projectFor(req.params.token);
      if (!f) return notFound(reply);
      try {
        const sub = await markCareCancelling(db, f.project.id, "customer:portal");
        await deps.subscriptions.cancelAtPeriodEnd(sub.providerRef);
      } catch (err) {
        if (err instanceof ValidationError) return problem(reply, req.params.token, err);
        if (err instanceof MissingIntegrationError) {
          await missingCredential(err, "A customer asked to cancel their care plan: cancel it in Stripe by hand.");
          return html(reply, 200, "Cancelled", `<h1>We've got your cancellation</h1><p>We'll confirm by email within one working day. You won't be charged again.</p>${back(req.params.token)}`);
        }
        throw err;
      }
      return html(reply, 200, "Cancelled", `<h1>Your care plan will stop</h1><p>It ends at the end of the month you've paid for, and you won't be charged again. Your site stays live.</p>${back(req.params.token)}`);
    });

    scope.post<{ Params: { token: string }; Body: { subject?: string; body?: string } }>("/portal/:token/help", async (req, reply) => {
      const f = await projectFor(req.params.token);
      if (!f) return notFound(reply);
      try {
        await openTicket(db, f.project.id, { subject: req.body?.subject ?? "", body: req.body?.body ?? "", source: "customer" }, "customer:portal");
      } catch (err) {
        if (err instanceof ValidationError) return problem(reply, req.params.token, err);
        throw err;
      }
      return html(reply, 200, "Thank you", `<h1>Thank you</h1><p>We've got your message and will reply by email, usually within a few hours on working days.</p>${back(req.params.token)}`);
    });
  });

  return projectHome;
}
