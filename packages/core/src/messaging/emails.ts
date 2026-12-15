import { and, asc, eq } from "drizzle-orm";
import { schema, type Executor } from "@livearte/db";
import { issuePortalLink } from "../commands/portal";
import { quoteView } from "../commands/sales";
import { latestPassingBuild, revisionSummary } from "../commands/review";

export interface OutgoingEmail {
  to: string;
  subject: string;
  /** Plain text: reads well everywhere and is kinder to spam filters than heavy HTML. */
  text: string;
}

export interface EmailContext {
  /** Public address of the portal, e.g. https://portal.livearte.example */
  portalUrl: string;
  /** The sign-off name and address customers see. */
  businessName: string;
  businessEmail: string;
}

const gbp = (p: number) => `£${(p / 100).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const firstName = (name: string | null | undefined) => (name ?? "").trim().split(/\s+/)[0] || "there";

async function customerContact(db: Executor, engagementId: string) {
  const [e] = await db.select().from(schema.engagements).where(eq(schema.engagements.id, engagementId));
  if (!e) throw new Error(`engagement ${engagementId} not found`);
  const [account] = await db.select().from(schema.accounts).where(eq(schema.accounts.id, e.accountId));
  const contacts = await db.select().from(schema.contacts).where(eq(schema.contacts.accountId, e.accountId)).orderBy(asc(schema.contacts.createdAt));
  const contact = contacts.find((c) => c.email && c.role === "owner") ?? contacts.find((c) => c.email);
  if (!contact?.email) throw new Error(`No email address for ${account?.name ?? e.accountId}`);
  return { account: account!, contact: contact as typeof contact & { email: string } };
}

/** On every email a website form can trigger: anyone can type an address in, so the owner of it can ignore us. */
const NOT_YOU = `If you didn't ask for this, someone may have typed your address by mistake. You can ignore it: nothing happens unless the quote is accepted, and it closes by itself after 30 days.`;

const signOff = (ctx: EmailContext) => `Thanks,\n${ctx.businessName}\n${ctx.businessEmail}`;

/** Build the customer email for an outbox item. Each call issues a fresh private portal link. */
export async function composeCustomerEmail(db: Executor, kind: string, payload: Record<string, unknown>, ctx: EmailContext): Promise<OutgoingEmail> {
  const base = ctx.portalUrl.replace(/\/$/, "");
  switch (kind) {
    case "email.quote": {
      const v = await quoteView(db, String(payload.quoteId));
      const { contact } = await customerContact(db, v.quote.engagementId);
      const link = `${base}/portal/${await issuePortalLink(db, v.quote.engagementId, "system:email")}`;
      const what = v.package?.name ? `${v.package.name} website` : "website";
      const inclusions = Array.isArray(v.package?.inclusions) ? (v.package.inclusions as string[]).map((i) => `  - ${i}`).join("\n") : "";
      return {
        to: contact.email,
        subject: `Your quote for a ${what}: ${gbp(v.totals.oneOffPence)}`,
        text: [
          `Hi ${firstName(contact.name)},`,
          ``,
          `Here's your quote for a ${what} for ${v.account.name}.`,
          ``,
          `Total: ${gbp(v.totals.oneOffPence)}`,
          `Deposit to start: ${gbp(v.totals.depositPence)}`,
          `Balance, due before your site goes live: ${gbp(v.totals.balancePence)}`,
          ...(inclusions ? [``, `What's included:`, inclusions] : []),
          ``,
          `To go ahead, open your quote here, accept it and pay the deposit:`,
          link,
          ``,
          `The link is private to you and works for 30 days. If you have any questions, just reply to this email.`,
          ...(v.account.source === "website" ? [``, NOT_YOU] : []),
          ``,
          signOff(ctx),
        ].join("\n"),
      };
    }
    case "email.portal_link": {
      // A known email started again on our website: a fresh link to what they already have.
      const engagementId = String(payload.engagementId);
      const { account } = await customerContact(db, engagementId);
      const [contact] = await db.select().from(schema.contacts).where(eq(schema.contacts.id, String(payload.contactId)));
      if (!contact?.email || contact.accountId !== account.id) throw new Error(`contact ${String(payload.contactId)} doesn't belong to ${account.name}`);
      const link = `${base}/portal/${await issuePortalLink(db, engagementId, "system:email")}`;
      return {
        to: contact.email,
        subject: `Your Livearte link for ${account.name}`,
        text: [
          `Hi ${firstName(contact.name)},`,
          ``,
          `You asked for a link to your page with us. Here it is:`,
          link,
          ``,
          `It's private to you and works for 30 days. Your quote, payments and project are all there. If you wanted something new, just reply and tell us.`,
          ``,
          NOT_YOU,
          ``,
          signOff(ctx),
        ].join("\n"),
      };
    }
    case "email.enquiry_received": {
      const { account, contact } = await customerContact(db, String(payload.engagementId));
      const why =
        payload.reason === "approval"
          ? `Because it's one of our larger projects, Vincent checks every Masterpiece quote himself before it's sent. You'll have it within one working day.`
          : `You weren't sure which package suits you, which is fine: Vincent will reply personally within one working day to talk it through.`;
      return {
        to: contact.email,
        subject: `Thanks: we've got your request for ${account.name}`,
        text: [`Hi ${firstName(contact.name)},`, ``, `Thanks for starting your website with us.`, ``, why, ``, `Nothing is agreed and you won't pay anything until you've seen your quote and said yes. If you have questions meanwhile, just reply.`, ``, NOT_YOU, ``, signOff(ctx)].join("\n"),
      };
    }
    case "email.deposit_received": {
      const engagementId = String(payload.engagementId);
      const { account, contact } = await customerContact(db, engagementId);
      const link = `${base}/portal/${await issuePortalLink(db, engagementId, "system:email")}`;
      return {
        to: contact.email,
        subject: `Deposit received: next, tell us about ${account.name}`,
        text: [
          `Hi ${firstName(contact.name)},`,
          ``,
          `Thank you, your deposit has cleared and your project has started.`,
          ``,
          `Next, we need to know about your business: your services and prices, your team, real reviews, and some things you've written yourself so the site sounds like you. Photos of your work help a lot too. Everything on your site comes from what you tell us; we never make up facts or reviews.`,
          ``,
          `You can do it all here, and save and come back:`,
          `${link}/details`,
          ``,
          `Upload photos and your logo here:`,
          `${link}/photos`,
          ``,
          signOff(ctx),
        ].join("\n"),
      };
    }
    case "email.reminder": {
      if (payload.stage !== "quote") return composeProjectEmail(db, kind, payload as Record<string, unknown> & { projectId: string }, ctx, base);
      const v = await quoteView(db, String(payload.quoteId));
      const { contact } = await customerContact(db, v.quote.engagementId);
      const link = `${base}/portal/${await issuePortalLink(db, v.quote.engagementId, "system:email")}`;
      const until = new Date(v.quote.sentAt!.getTime() + 30 * 86_400_000).toLocaleDateString("en-GB", { day: "numeric", month: "long" });
      return {
        to: contact.email,
        subject: `Your website quote for ${v.account.name}`,
        text: [
          `Hi ${firstName(contact.name)},`,
          ``,
          `Just checking the quote reached you: ${gbp(v.totals.oneOffPence)} for your ${v.package?.name ? `${v.package.name} ` : ""}website. It's valid until ${until}.`,
          ``,
          `If you'd like to go ahead, you can accept it here:`,
          link,
          ``,
          `If the timing's wrong or you have questions, just reply.`,
          ``,
          signOff(ctx),
        ].join("\n"),
      };
    }
    case "email.approval_lapsed": {
      const { contact } = await customerContact(db, String(payload.engagementId));
      return {
        to: contact.email,
        subject: "About your website quote",
        text: [
          `Hi ${firstName(contact.name)},`,
          ``,
          `Sorry, we weren't able to confirm your quote in time. If you're still interested, reply to this email and we'll pick it up with you.`,
          ``,
          signOff(ctx),
        ].join("\n"),
      };
    }
    default: {
      if (typeof payload.projectId !== "string") throw new Error(`No email template for ${kind}`);
      return composeProjectEmail(db, kind, payload as Record<string, unknown> & { projectId: string }, ctx, base);
    }
  }
}

/** Short text for an owner alert (Telegram). Never includes portal links or customer secrets. */
export function ownerAlertText(payload: Record<string, unknown>): string {
  if (typeof payload.message === "string") return payload.message;
  if (typeof payload.summary === "string") return `Needs you: ${payload.summary}`;
  if (payload.approvalId) {
    const value = typeof payload.valuePence === "number" ? gbp(payload.valuePence) : "a job";
    const reasons = Array.isArray(payload.reasons) ? ` (${payload.reasons.join("; ")})` : "";
    return `Approval needed: ${value}${reasons}. Open the Approval Centre in your dashboard to decide.`;
  }
  if (payload.status && payload.providerRef) return `A payment was ${String(payload.status)}. Check the dashboard.`;
  return "Something needs your attention in the dashboard.";
}

/** Emails about a project after the deposit (M5): review, changes, balance, go-live, domain, care plan, support. */
async function composeProjectEmail(db: Executor, kind: string, payload: Record<string, unknown> & { projectId: string }, ctx: EmailContext, base: string): Promise<OutgoingEmail> {
  const [p] = await db.select().from(schema.projects).where(eq(schema.projects.id, payload.projectId));
  if (!p) throw new Error(`project ${payload.projectId} not found`);
  const { account, contact } = await customerContact(db, p.engagementId);
  const portal = async () => `${base}/portal/${await issuePortalLink(db, p.engagementId, "system:email")}`;
  const hi = `Hi ${firstName(contact.name)},`;
  const mail = (subject: string, lines: string[]): OutgoingEmail => ({ to: contact.email, subject, text: [hi, ``, ...lines, ``, signOff(ctx)].join("\n") });
  const [domain] = await db.select().from(schema.domains).where(eq(schema.domains.projectId, p.id));

  switch (kind) {
    case "email.details_received":
      return mail(`We've started on your website`, [
        `Thank you, we have everything we need for ${account.name} and we've started on your website.`,
        ``,
        payload.firstDraft === "tomorrow"
          ? `Your first draft will be with you tomorrow morning. We'll email you a private link to it as soon as it's ready.`
          : `Your first draft should be ready within a few hours. We'll email you a private link to it as soon as it is.`,
        `It's always with you within 2 working days.`,
        ``,
        `You don't need to do anything in the meantime. If you think of something you forgot to tell us, just reply to this email.`,
      ]);
    case "email.review_ready": {
      const [b] = await db.select().from(schema.builds).where(eq(schema.builds.id, String(payload.buildId)));
      const r = await revisionSummary(db, p.id);
      const rounds = p.wentLiveAt
        ? `These are the changes you asked for. Nothing changes on your live site until you approve them.`
        : r.allowance === null
          ? `You can ask for as many rounds of changes as you need.`
          : `Your package includes ${r.allowance} rounds of changes; you have ${r.remaining} left.`;
      return mail(`Your website is ready to review`, [
        `Your ${p.wentLiveAt ? "updated " : ""}website for ${account.name} is ready for you to look at:`,
        b?.previewUrl ?? "(preview link to follow)",
        ``,
        ...(p.wentLiveAt
          ? [`It has passed our quality checks. Have a look on your phone as well as a computer.`]
          : [
              `We built it from the details you gave us, and before sending it we checked it against our quality checklist:`,
              `- how it looks and works on phones as well as computers`,
              `- how quickly it loads`,
              `- that it's easy to read and use, including with a screen reader`,
              `- that every fact, price and review on it comes from what you told us, with nothing made up`,
              ``,
              `Have a look on your phone as well as a computer.`,
            ]),
        rounds,
        ``,
        `When you're happy, approve it here, or tell us what to change:`,
        await portal(),
      ]);
    }
    case "email.reminder": {
      if (payload.stage === "details")
        return mail(`Your website is waiting for a few details`, [
          `We're ready to start on the website for ${account.name}. We just need your details first: your services and prices, a few reviews and some photos if you have them.`,
          ``,
          `You can fill them in here, and save and come back:`,
          `${await portal()}/details`,
          ``,
          `If it's easier to talk it through, reply with a good time to call.`,
        ]);
      if (payload.stage === "review") {
        const b = await latestPassingBuild(db, p.id);
        const deadline = typeof payload.completesOn === "string" ? new Date(payload.completesOn).toLocaleDateString("en-GB", { day: "numeric", month: "long" }) : null;
        return mail(`Your website preview is waiting for you`, [
          `Your website for ${account.name} is ready to look at:`,
          b?.previewUrl ?? "(the preview link is on your page)",
          ``,
          `Approve it, or tell us what to change, here:`,
          await portal(),
          ...(deadline ? [``, `That was the last round of changes in your package. If we don't hear from you by ${deadline}, we'll take the site as approved, as our terms say, and the balance will be due.`] : []),
        ]);
      }
      const [q] = await db.select().from(schema.quotes).where(and(eq(schema.quotes.engagementId, p.engagementId), eq(schema.quotes.status, "accepted")));
      const balance = q ? (await quoteView(db, q.id)).totals.balancePence : null;
      return mail(`The balance for your website`, [
        `A reminder that ${balance !== null ? `the balance of ${gbp(balance)}` : "the balance"} for your website is due. Your site goes live as soon as it clears.`,
        ``,
        `You can pay securely here:`,
        await portal(),
      ]);
    }
    case "email.changes_over_limit":
      return mail(`About your latest changes`, [
        payload.kind === "care_change"
          ? `Thanks for your request. Your care plan covers a couple of small changes each month, and you've used them for this month.`
          : `Thanks for your notes. You've used all the rounds of changes included in your package.`,
        ``,
        `We've saved your request and will send you a short quote for it within one working day. Nothing changes until you agree.`,
      ]);
    case "email.balance_due": {
      const [q] = await db.select().from(schema.quotes).where(and(eq(schema.quotes.engagementId, p.engagementId), eq(schema.quotes.status, "accepted")));
      const balance = q ? (await quoteView(db, q.id)).totals.balancePence : null;
      return mail(`Thank you for approving your website`, [
        `Great news: you've approved your website for ${account.name}.`,
        ``,
        balance !== null ? `The balance of ${gbp(balance)} is now due. As soon as it clears, your site goes live.` : `The balance is now due. As soon as it clears, your site goes live.`,
        ``,
        `Pay securely here:`,
        await portal(),
      ]);
    }
    case "email.site_live": {
      const [plan] = await db.select().from(schema.priceBook).where(and(eq(schema.priceBook.code, "care"), eq(schema.priceBook.active, true)));
      const domainLine = domain
        ? domain.mode === "register"
          ? `We're registering ${domain.name} in your name now. We'll email you when your site is on it, usually within a day.`
          : `Next we'll connect ${domain.name}. We'll email you the one setting to change at your domain company.`
        : `If you'd like your own web address, reply to this email.`;
      return mail(`Your website is live`, [
        `Your website for ${account.name} is live:`,
        p.liveUrl ?? "",
        ``,
        domainLine,
        ...(plan
          ? [
              ``,
              `To keep it looked after, our care plan is ${gbp(plan.pricePence)} a month and you can cancel any time. It includes:`,
              ...((plan.inclusions as string[]) ?? []).map((i) => `  - ${i}`),
              ``,
              `You can start it here:`,
              await portal(),
            ]
          : []),
      ]);
    }
    case "email.changes_live":
      return mail(`Your changes are live`, [`The changes you approved are now on your website:`, p.liveUrl ?? ""]);
    case "email.domain_dns": {
      if (!domain) throw new Error(`project ${p.id} has no domain`);
      return mail(`One step to put your site on ${domain.name}`, [
        `To put your new website on www.${domain.name}, log in to the company you bought ${domain.name} from and add this record in its DNS settings:`,
        ``,
        `  Type:  CNAME`,
        `  Name:  www`,
        `  Value: ${String(payload.target)}`,
        ``,
        `Leave every other record as it is, especially any for your email.`,
        ``,
        `So that ${domain.name} without the www also works, look for "URL forwarding" or "redirect" in the same place and forward ${domain.name} to https://www.${domain.name}.`,
        ``,
        `We'll check every few minutes and email you as soon as it's working. If you get stuck, reply with the name of your domain company and we'll walk you through it.`,
      ]);
    }
    case "email.domain_active":
      return mail(`Your website is now on www.${domain?.name ?? "your domain"}`, [`Your website is now live at:`, `https://www.${domain?.name ?? ""}`, ``, `It has a security certificate, so it shows the padlock in browsers.`]);
    case "email.care_started":
      return mail(`Your care plan has started`, [
        `Thank you. Your care plan for ${account.name} has started. We'll watch your site around the clock and handle the small changes it includes.`,
        ``,
        `To ask for a change or get help, use your page here:`,
        await portal(),
        ``,
        `You can cancel any time from the same page; it stops at the end of the month you've paid for.`,
      ]);
    case "email.care_ended":
      return mail(`Your care plan has ended`, [`Your care plan has now ended. Your website stays live. If you'd like to restart it, you can do it from your page:`, await portal()]);
    case "email.site_down":
      return mail(`We're looking at your website`, [`Our checks show your website isn't loading at the moment. We've been alerted and are looking into it now. There's nothing you need to do; we'll email you when it's back.`]);
    case "email.site_recovered":
      return mail(`Your website is back`, [`Your website is loading normally again${typeof payload.minutes === "number" && payload.minutes > 0 ? ` (it was unavailable for about ${payload.minutes} minutes)` : ""}. Sorry for the interruption.`]);
    case "email.ticket_reply": {
      const [t] = await db.select().from(schema.supportTickets).where(eq(schema.supportTickets.id, String(payload.ticketId)));
      if (!t?.reply) throw new Error(`ticket ${String(payload.ticketId)} has no reply`);
      return { to: contact.email, subject: `Re: ${t.subject}`, text: t.reply };
    }
    case "email.ticket_received": {
      const [t] = await db.select().from(schema.supportTickets).where(eq(schema.supportTickets.id, String(payload.ticketId)));
      return mail(`Re: ${t?.subject ?? "your request"}`, [`Thanks for getting in touch. We've passed your message to the team and will reply within one working day.`]);
    }
    default:
      throw new Error(`No email template for ${kind}`);
  }
}

