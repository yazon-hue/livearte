import { and, asc, eq, sql } from "drizzle-orm";
import { schema, type Db, type Executor } from "@livearte/db";
import { NotFoundError } from "../errors";
import { lineValuePence } from "../policy/value";
import { normalisePhoneUk } from "../policy/normalise";
import { audit } from "../ops/audit";
import { upsertAccount, type AccountInput } from "./accounts";
import { createQuote, getOrCreateEngagement, requestSendQuote, type SendQuoteResult } from "./commercial";
import { ValidationError } from "./delivery";

export type PriceBookEntry = typeof schema.priceBook.$inferSelect;

export type PriceBookKind = "package" | "addon" | "plan";

export async function listPriceBook(db: Executor, opts: { includeInactive?: boolean; kind?: PriceBookKind } = {}): Promise<PriceBookEntry[]> {
  return db
    .select()
    .from(schema.priceBook)
    .where(and(opts.includeInactive ? undefined : eq(schema.priceBook.active, true), opts.kind ? eq(schema.priceBook.kind, opts.kind) : undefined))
    .orderBy(asc(schema.priceBook.sortOrder));
}

/** An active price book entry of the given kind, or a validation error naming the code. */
export async function priceBookEntry(db: Executor, code: string, kind: PriceBookKind): Promise<PriceBookEntry> {
  const [e] = await db.select().from(schema.priceBook).where(eq(schema.priceBook.code, code));
  if (!e || !e.active || e.kind !== kind) throw new ValidationError(`Unknown ${kind}`, [{ path: kind === "package" ? "packageCode" : "code", message: `"${code}" isn't an active ${kind} in the price book` }]);
  return e;
}

/** Total, deposit and balance. The deposit rounds up to the penny, so it's never short. */
export function quoteTotals(lines: { kind: "one_off" | "monthly"; unitPricePence: number; quantity: number; discountBp: number }[], depositBp: number) {
  const oneOff = lines.filter((l) => l.kind === "one_off").reduce((s, l) => s + lineValuePence(l), 0);
  const monthly = lines.filter((l) => l.kind === "monthly").reduce((s, l) => s + lineValuePence(l), 0);
  const depositPence = Math.ceil((oneOff * depositBp) / 10_000);
  return { oneOffPence: oneOff, monthlyPence: monthly, depositPence, balancePence: oneOff - depositPence };
}

export interface ManualLeadInput {
  businessName: string;
  contactName: string;
  email: string;
  phone?: string;
  legalForm?: AccountInput["legalForm"];
  sector?: string;
  postcode?: string;
  website?: string;
  /** What they asked for, in their words (shown to you and, once funded, the CRM agent). */
  notes?: string;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * A customer you found yourself (a referral, an enquiry, someone you know). No AI is used,
 * so this works before the first sale. The same email or business is never added twice.
 */
export async function registerManualLead(db: Executor, input: ManualLeadInput, actor: string): Promise<{ accountId: string; contactId: string; created: boolean }> {
  const email = input.email.trim().toLowerCase();
  const issues: { path: string; message: string }[] = [];
  if (!input.businessName.trim()) issues.push({ path: "businessName", message: "Business name is required" });
  if (!input.contactName.trim()) issues.push({ path: "contactName", message: "Contact name is required" });
  if (!EMAIL.test(email)) issues.push({ path: "email", message: "Email address isn't valid" });
  if (issues.length) throw new ValidationError("The lead is incomplete", issues);

  // An email we already know points at its existing business.
  const [known] = await db.select().from(schema.contacts).where(sql`lower(${schema.contacts.email}) = ${email}`).limit(1);
  let accountId: string;
  let created = false;
  if (known) {
    accountId = known.accountId;
  } else {
    const r = await upsertAccount(
      db,
      { name: input.businessName.trim(), legalForm: input.legalForm, phone: input.phone, domain: input.website, sector: input.sector, postcode: input.postcode },
      actor,
    );
    accountId = r.account.id;
    created = r.created;
  }

  const [existingContact] = await db
    .select()
    .from(schema.contacts)
    .where(and(eq(schema.contacts.accountId, accountId), sql`lower(${schema.contacts.email}) = ${email}`));
  const contactId =
    existingContact?.id ??
    (await db
      .insert(schema.contacts)
      .values({ accountId, name: input.contactName.trim(), email, phoneE164: input.phone ? normalisePhoneUk(input.phone) : null, role: "owner" })
      .returning({ id: schema.contacts.id }))[0]!.id;

  await audit(db, { actor, action: "lead.manual", entityType: "account", entityId: accountId, data: { contactId, notes: input.notes ?? null, created } });
  return { accountId, contactId, created };
}

/**
 * Quote one of the fixed packages, straight from the price book: no AI, no invented prices.
 * The quote then goes through the same gate as every other: within limits it is sent,
 * over £1,000 (or deeper than the discount floor) it waits for your approval.
 */
export async function quotePackage(
  db: Db,
  input: { accountId: string; packageCode: string; notes?: string; /** Add the fixed-price domain add-on (we register a new domain for them). */ withDomain?: boolean },
  actor: string,
): Promise<{ quoteId: string; engagementId: string; totals: ReturnType<typeof quoteTotals> } & SendQuoteResult> {
  const pkg = await priceBookEntry(db, input.packageCode, "package");
  const domain = input.withDomain ? await priceBookEntry(db, "domain", "addon") : undefined;
  const [account] = await db.select().from(schema.accounts).where(eq(schema.accounts.id, input.accountId));
  if (!account) throw new NotFoundError("account", input.accountId);

  const engagementId = await getOrCreateEngagement(db, input.accountId, actor);
  const lines = [
    { description: `${pkg.name}: ${pkg.description}`, kind: "one_off" as const, unitPricePence: pkg.pricePence, quantity: 1, discountBp: 0 },
    ...(domain ? [{ description: `${domain.name}: ${domain.description}`, kind: "one_off" as const, unitPricePence: domain.pricePence, quantity: 1, discountBp: 0 }] : []),
  ];
  const quoteId = await createQuote(db, { engagementId, lines, packageCode: pkg.code, depositBp: pkg.depositBp }, actor);
  const totals = quoteTotals(lines, pkg.depositBp);
  const sent = await requestSendQuote(db, quoteId, actor, {
    customer: account.name,
    package: { code: pkg.code, name: pkg.name, inclusions: pkg.inclusions, maxPages: pkg.maxPages, revisionRounds: pkg.revisionRounds },
    totals,
    withDomain: Boolean(domain),
    notes: input.notes ?? null,
    estimatedAiCostPence: Math.min(5_000, Math.floor(totals.oneOffPence / 10)),
  });
  return { quoteId, engagementId, totals, ...sent };
}

/** Everything a quote email or the portal shows. */
export async function quoteView(db: Executor, quoteId: string) {
  const [q] = await db.select().from(schema.quotes).where(eq(schema.quotes.id, quoteId));
  if (!q) throw new NotFoundError("quote", quoteId);
  const lines = await db.select().from(schema.quoteLines).where(eq(schema.quoteLines.quoteId, quoteId));
  const [e] = await db.select().from(schema.engagements).where(eq(schema.engagements.id, q.engagementId));
  const [account] = await db.select().from(schema.accounts).where(eq(schema.accounts.id, e!.accountId));
  const contacts = await db.select().from(schema.contacts).where(eq(schema.contacts.accountId, e!.accountId));
  const pkg = q.packageCode ? (await db.select().from(schema.priceBook).where(eq(schema.priceBook.code, q.packageCode)))[0] : undefined;
  const totals = quoteTotals(
    lines.map((l) => ({ kind: l.kind as "one_off" | "monthly", unitPricePence: l.unitPricePence, quantity: l.quantity, discountBp: l.discountBp })),
    q.depositBp,
  );
  return { quote: q, lines, account: account!, contact: contacts.find((c) => c.email) ?? contacts[0], package: pkg, totals };
}
