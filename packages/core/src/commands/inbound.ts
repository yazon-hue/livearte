import { and, desc, eq, gt, inArray, sql } from "drizzle-orm";
import { schema, type Db } from "@livearte/db";
import { audit } from "../ops/audit";
import { enqueueOutbox } from "../ops/outbox";
import { ValidationError } from "./delivery";
import { getOrCreateEngagement } from "./commercial";
import { quotePackage } from "./sales";

/** The trades the landing page offers. Stored as the account's sector. */
export const WEB_TRADES = {
  plumber: "Plumber",
  electrician: "Electrician",
  builder: "Builder",
  cafe: "Café",
  salon: "Salon",
  florist: "Florist",
  other: "Something else",
} as const;
export type WebTrade = keyof typeof WEB_TRADES;

export const WEB_PACKAGES = ["sketch", "portrait", "masterpiece", "unsure"] as const;
export type WebPackage = (typeof WEB_PACKAGES)[number];

/**
 * New businesses the website can take in a day. Past this the form asks people to email,
 * so a flood of bot or joke sign-ups can't fill the pipeline or send a pile of emails.
 */
export const WEB_STARTS_PER_DAY = 30;

export interface WebStartInput {
  businessName: string;
  contactName: string;
  email: string;
  packageCode: string;
  trade?: string;
  /** The preview look they picked on the landing page (editorial, bold or warm). */
  look?: string;
  message?: string;
}

export type WebStartResult =
  /** The quote email is on its way. */
  | { outcome: "quote_sent" }
  /** Over £1,000: the owner decides; they get a holding email now. */
  | { outcome: "awaiting_approval" }
  /** "Not sure yet": the owner replies personally; they get a holding email now. */
  | { outcome: "needs_reply" }
  /** We already know this email: they're sent a fresh link to what they have, and nothing new is made. */
  | { outcome: "known" }
  /** The daily limit is reached. Nothing was saved. */
  | { outcome: "busy" };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ACTOR = "customer:website";
const day = () => new Date().toISOString().slice(0, 10);
// Control characters are stripped on purpose: names end up in emails and alerts.
// eslint-disable-next-line no-control-regex
const clean = (s: unknown, max: number) => String(s ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);

/** Check the start form. Field paths match the form's input names. */
export function validateWebStart(input: WebStartInput) {
  const v = {
    businessName: clean(input.businessName, 120),
    contactName: clean(input.contactName, 120),
    email: String(input.email ?? "").trim().toLowerCase(),
    packageCode: String(input.packageCode ?? ""),
    trade: (input.trade && input.trade in WEB_TRADES ? input.trade : undefined) as WebTrade | undefined,
    look: ["editorial", "bold", "warm"].includes(String(input.look)) ? String(input.look) : undefined,
    message: String(input.message ?? "").replace(/\r\n/g, "\n").trim(),
  };
  const issues: { path: string; message: string }[] = [];
  if (!v.businessName) issues.push({ path: "business", message: "Tell us your business name" });
  else if (v.businessName.length > 80) issues.push({ path: "business", message: "Keep the business name under 80 characters" });
  if (!v.contactName) issues.push({ path: "name", message: "Tell us your name" });
  else if (v.contactName.length > 80) issues.push({ path: "name", message: "Keep your name under 80 characters" });
  if (!EMAIL.test(v.email) || v.email.length > 254) issues.push({ path: "email", message: "Enter an email address like name@example.co.uk" });
  if (!(WEB_PACKAGES as readonly string[]).includes(v.packageCode)) issues.push({ path: "package", message: "Choose a package, or “Not sure yet”" });
  if (v.message.length > 2000) issues.push({ path: "message", message: "Keep the message under 2,000 characters" });
  if (issues.length) throw new ValidationError("The form needs a few changes", issues);
  return { ...v, packageCode: v.packageCode as WebPackage };
}

/**
 * Someone starts on our own website. Uses the same pipeline as every other lead: the price
 * book, the £1,000 approval gate and the outbox. It never touches an existing business's
 * records: a known email only gets a fresh link to what it already has (at most once a day),
 * and a new sign-up is always a new account, so typing someone else's details can't attach
 * a stranger to a real customer's project.
 */
export async function startFromWebsite(db: Db, input: WebStartInput): Promise<WebStartResult> {
  const v = validateWebStart(input);

  // Someone we already deal with: send a fresh link to what they have, and make nothing new.
  const knownContacts = await db
    .select({ id: schema.contacts.id, accountId: schema.contacts.accountId })
    .from(schema.contacts)
    .where(sql`lower(${schema.contacts.email}) = ${v.email}`);
  if (knownContacts.length) {
    const [eng] = await db
      .select({ id: schema.engagements.id, accountId: schema.engagements.accountId })
      .from(schema.engagements)
      .where(inArray(schema.engagements.accountId, knownContacts.map((c) => c.accountId)))
      .orderBy(desc(schema.engagements.createdAt))
      .limit(1);
    if (eng) {
      const contact = knownContacts.find((c) => c.accountId === eng.accountId)!;
      await enqueueOutbox(db, { kind: "email.portal_link", idempotencyKey: `web-link:${contact.id}:${day()}`, payload: { engagementId: eng.id, contactId: contact.id } });
      await audit(db, { actor: ACTOR, action: "lead.web_known", entityType: "account", entityId: eng.accountId, data: { contactId: contact.id } });
      return { outcome: "known" };
    }
    // A business we've only written to (an outreach prospect) asking for itself is welcome,
    // but its prospect record stays as it is: carry on as a new start below.
  }

  const accountId = await db.transaction(async (tx) => {
    // Serialise the daily count so two sign-ups at once can't both slip past the limit.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('livearte:web-starts'))`);
    const [{ n }] = (await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(schema.accounts)
      .where(and(eq(schema.accounts.source, "website"), gt(schema.accounts.createdAt, sql`now() - interval '1 day'`)))) as [{ n: number }];
    if (n >= WEB_STARTS_PER_DAY) return null;

    const [account] = await tx
      .insert(schema.accounts)
      .values({ name: v.businessName, source: "website", sector: v.trade ?? null })
      .returning({ id: schema.accounts.id });
    await tx.insert(schema.contacts).values({ accountId: account!.id, name: v.contactName, email: v.email, role: "owner" });
    await audit(tx, {
      actor: ACTOR,
      action: "lead.web",
      entityType: "account",
      entityId: account!.id,
      // The free-text message stays out of the audit log, which can never be edited or erased.
      data: { package: v.packageCode, trade: v.trade ?? null, look: v.look ?? null, hasMessage: Boolean(v.message) },
    });
    return account!.id;
  });
  if (!accountId) {
    await enqueueOutbox(db, { kind: "notify.owner", idempotencyKey: `web-busy:${day()}`, payload: { message: `The website's sign-up limit (${WEB_STARTS_PER_DAY} a day) was reached. New visitors are being asked to email you until tomorrow.` } });
    return { outcome: "busy" };
  }

  const pkg = v.packageCode.charAt(0).toUpperCase() + v.packageCode.slice(1);
  const who = `${v.businessName}${v.trade ? ` (${WEB_TRADES[v.trade]})` : ""}`;
  const note = v.message ? ` They wrote: “${v.message.slice(0, 300)}${v.message.length > 300 ? "…" : ""}”` : "";

  if (v.packageCode === "unsure") {
    const engagementId = await getOrCreateEngagement(db, accountId, ACTOR);
    await enqueueOutbox(db, { kind: "email.enquiry_received", idempotencyKey: `web-enquiry:${accountId}`, payload: { engagementId, reason: "unsure" } });
    await enqueueOutbox(db, {
      kind: "notify.owner",
      idempotencyKey: `web-start:${accountId}`,
      payload: { message: `New enquiry from the website: ${who}, not sure which package. Reply to ${v.email} within one working day.${note}` },
    });
    return { outcome: "needs_reply" };
  }

  const q = await quotePackage(db, { accountId, packageCode: v.packageCode, notes: v.message || undefined }, ACTOR);
  if (q.outcome === "awaiting_approval") {
    await enqueueOutbox(db, { kind: "email.enquiry_received", idempotencyKey: `web-enquiry:${accountId}`, payload: { engagementId: q.engagementId, reason: "approval" } });
    // The approval request already alerts the owner; this adds who it is.
    await enqueueOutbox(db, {
      kind: "notify.owner",
      idempotencyKey: `web-start:${accountId}`,
      payload: { message: `New website sign-up: ${who} wants the ${pkg} package. It's over £1,000, so it's waiting in the Approval Centre.${note}` },
    });
    return { outcome: "awaiting_approval" };
  }
  await enqueueOutbox(db, {
    kind: "notify.owner",
    idempotencyKey: `web-start:${accountId}`,
    payload: { message: `New website sign-up: ${who}, ${pkg} package. Their quote has been emailed.${note}` },
  });
  return { outcome: "quote_sent" };
}
