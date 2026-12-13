import { asc, eq } from "drizzle-orm";
import { schema, type Executor } from "@livearte/db";
import { issuePortalLink } from "../commands/portal";
import { quoteView } from "../commands/sales";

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
          ``,
          signOff(ctx),
        ].join("\n"),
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
    default:
      throw new Error(`No email template for ${kind}`);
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
