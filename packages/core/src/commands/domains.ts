import { and, eq, like } from "drizzle-orm";
import { z } from "zod";
import { schema, type Db, type Executor } from "@livearte/db";
import { NotFoundError } from "../errors";
import { audit } from "../ops/audit";
import { raiseEscalation } from "../ops/escalations";
import { enqueueOutbox } from "../ops/outbox";
import { loadSettings } from "../ops/settings";
import { normaliseDomain, normalisePhoneUk } from "../policy/normalise";
import { evaluateDomainPurchase, type DomainPurchaseDecision } from "../policy/spend";
import { ValidationError } from "./delivery";

/**
 * The customer's web address (M5). Two ways in:
 * - existing: they own the domain; we add www to their site and email them the one DNS record
 *   to create. We never take over their DNS, so their email can't break.
 * - register: they paid the domain add-on; once the balance clears we buy it at Porkbun in their
 *   name, point www at the site and forward the bare domain to www.
 * Either way the site is served on www (Cloudflare Pages needs the domain's DNS on Cloudflare
 * to serve a bare domain).
 */

const DOMAIN_RE = /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/;
/** How long a customer has to add their DNS record before you're asked to chase. */
export const DNS_WAIT_DAYS = 7;

export function parseDomainName(input: string): string | null {
  const name = normaliseDomain(input);
  return DOMAIN_RE.test(name) && name.length <= 253 ? name : null;
}

export const RegistrantSchema = z.object({
  firstName: z.string().trim().min(1).max(60),
  lastName: z.string().trim().min(1).max(60),
  organization: z.string().trim().max(100).optional(),
  address1: z.string().trim().min(1).max(100),
  city: z.string().trim().min(1).max(60),
  postalCode: z.string().trim().regex(/^[A-Za-z]{1,2}\d[A-Za-z\d]?\s*\d[A-Za-z]{2}$/, "a UK postcode"),
  country: z.literal("GB"),
  phoneE164: z.string(),
  email: z.email(),
});
export type RegistrantInput = z.infer<typeof RegistrantSchema>;

export async function domainForProject(db: Executor, projectId: string) {
  const [d] = await db.select().from(schema.domains).where(eq(schema.domains.projectId, projectId));
  return d;
}

/** What the customer paid for the domain add-on on their accepted quote, in pence (0 if none). */
export async function paidDomainAddonPence(db: Executor, engagementId: string): Promise<number> {
  const [addon] = await db.select().from(schema.priceBook).where(eq(schema.priceBook.code, "domain"));
  if (!addon) return 0;
  const [line] = await db
    .select({ price: schema.quoteLines.unitPricePence })
    .from(schema.quoteLines)
    .innerJoin(schema.quotes, eq(schema.quotes.id, schema.quoteLines.quoteId))
    .where(and(eq(schema.quotes.engagementId, engagementId), eq(schema.quotes.status, "accepted"), like(schema.quoteLines.description, `${addon.name}:%`)));
  return line?.price ?? 0;
}

/** The customer tells us their address (portal form). Can be changed until we act on it. */
export async function requestDomain(
  db: Db,
  projectId: string,
  input: { mode: "existing" | "register"; name: string; registrant?: Record<string, string | undefined> },
  actor: string,
): Promise<{ id: string; name: string }> {
  const name = parseDomainName(input.name);
  if (!name) throw new ValidationError("Check the address", [{ path: "name", message: "That doesn't look like a web address. Try something like smithplumbing.co.uk" }]);
  const [p] = await db.select().from(schema.projects).where(eq(schema.projects.id, projectId));
  if (!p) throw new NotFoundError("project", projectId);
  if (p.status === "cancelled") throw new ValidationError("Project closed", [{ path: "name", message: "This project is closed." }]);

  let registrant: RegistrantInput | null = null;
  if (input.mode === "register") {
    if ((await paidDomainAddonPence(db, p.engagementId)) <= 0)
      throw new ValidationError("Not on your quote", [{ path: "mode", message: "Registering a new domain isn't on your quote. Reply to our email and we'll add it." }]);
    const r = input.registrant ?? {};
    const parsed = RegistrantSchema.safeParse({ ...r, country: "GB", phoneE164: normalisePhoneUk(r.phone ?? "") ?? "" });
    if (!parsed.success || !parsed.data.phoneE164)
      throw new ValidationError(
        "Check the owner's details",
        parsed.success ? [{ path: "registrant.phone", message: "A UK phone number" }] : parsed.error.issues.map((i) => ({ path: `registrant.${i.path.join(".")}`, message: i.message })),
      );
    registrant = parsed.data;
  }

  const existing = await domainForProject(db, projectId);
  if (existing && !["requested", "failed"].includes(existing.status))
    throw new ValidationError("Already in hand", [{ path: "name", message: `We're already setting up ${existing.name}. Reply to our email if it needs to change.` }]);
  const [clash] = await db.select({ projectId: schema.domains.projectId }).from(schema.domains).where(eq(schema.domains.name, name));
  if (clash && clash.projectId !== projectId) throw new ValidationError("In use", [{ path: "name", message: "That address is already linked to another site. Reply to our email if it's yours." }]);

  const values = { name, mode: input.mode, status: "requested", registrant, hostingStatus: null, hostingDetail: null, updatedAt: new Date() };
  const [row] = existing
    ? await db.update(schema.domains).set(values).where(eq(schema.domains.id, existing.id)).returning({ id: schema.domains.id })
    : await db.insert(schema.domains).values({ projectId, ...values }).returning({ id: schema.domains.id });
  await audit(db, { actor, action: "domain.requested", entityType: "project", entityId: projectId, data: { name, mode: input.mode } });
  return { id: row!.id, name };
}

/** May we buy this domain now? The spend policy, fed from the database. */
export async function domainPurchaseDecision(db: Executor, domainId: string, costUsdCents: number | null): Promise<DomainPurchaseDecision> {
  const [d] = await db.select().from(schema.domains).where(eq(schema.domains.id, domainId));
  if (!d) throw new NotFoundError("domain", domainId);
  const [p] = await db.select().from(schema.projects).where(eq(schema.projects.id, d.projectId));
  const payments = await db.select().from(schema.payments).where(eq(schema.payments.engagementId, p!.engagementId));
  const settings = await loadSettings(db);
  return evaluateDomainPurchase({
    paidPence: await paidDomainAddonPence(db, p!.engagementId),
    // The add-on is part of the quote total, so it is paid in full only once the balance has cleared.
    paymentCleared: payments.some((x) => x.kind === "final" && x.status === "succeeded"),
    costUsdCents,
    gbpPerUsd: settings.gbpPerUsd,
    alreadyBought: d.registeredAt !== null,
  });
}

export async function updateDomain(db: Executor, domainId: string, set: Partial<typeof schema.domains.$inferInsert>, actor: string): Promise<void> {
  const [d] = await db.update(schema.domains).set({ ...set, updatedAt: new Date() }).where(eq(schema.domains.id, domainId)).returning();
  if (!d) throw new NotFoundError("domain", domainId);
  if (set.status) await audit(db, { actor, action: `domain.${set.status}`, entityType: "project", entityId: d.projectId, data: { name: d.name, ...(set.hostingDetail ? { detail: set.hostingDetail } : {}) } });
}

export async function domainFailed(db: Executor, domainId: string, reason: string, actor: string): Promise<void> {
  const [d] = await db.select().from(schema.domains).where(eq(schema.domains.id, domainId));
  if (!d) throw new NotFoundError("domain", domainId);
  await updateDomain(db, domainId, { status: "failed", hostingDetail: reason.slice(0, 500) }, actor);
  await raiseEscalation(db, {
    kind: "domain_failed",
    summary: `Couldn't set up ${d.name}: ${reason.slice(0, 300)}. The site stays on its pages.dev address meanwhile.`,
    dedupeKey: `domain_failed:${domainId}`,
    entityType: "project",
    entityId: d.projectId,
  });
}

/**
 * Cloudflare's latest word on the custom domain. Active: the site moves to www.<domain>,
 * monitoring follows it, the customer is told. Still waiting after DNS_WAIT_DAYS: you're asked.
 */
export async function recordDomainHosting(db: Db, domainId: string, cf: { status: string; detail?: string }, actor: string): Promise<"active" | "waiting" | "failed"> {
  const [d] = await db.select().from(schema.domains).where(eq(schema.domains.id, domainId));
  if (!d) throw new NotFoundError("domain", domainId);
  const now = new Date();
  if (cf.status === "active") {
    if (d.status === "active") return "active";
    const url = `https://www.${d.name}`;
    await updateDomain(db, domainId, { status: "active", hostingStatus: cf.status, hostingDetail: cf.detail ?? null, lastCheckedAt: now, activeAt: now }, actor);
    await db.update(schema.projects).set({ liveUrl: url, updatedAt: now }).where(eq(schema.projects.id, d.projectId));
    await db.update(schema.monitors).set({ url, consecutiveFailures: 0, updatedAt: now }).where(eq(schema.monitors.projectId, d.projectId));
    await enqueueOutbox(db, { kind: "email.domain_active", idempotencyKey: `domain-active:${domainId}`, payload: { projectId: d.projectId } });
    return "active";
  }
  if (["blocked", "error", "deactivated"].includes(cf.status)) {
    await updateDomain(db, domainId, { hostingStatus: cf.status, lastCheckedAt: now }, actor);
    await domainFailed(db, domainId, `Cloudflare reports "${cf.status}"${cf.detail ? `: ${cf.detail}` : ""}`, actor);
    return "failed";
  }
  await updateDomain(db, domainId, { status: "awaiting_dns", hostingStatus: cf.status, hostingDetail: cf.detail ?? null, lastCheckedAt: now }, actor);
  // Connecting starts when the site goes live; that's when the customer was sent the DNS record.
  const [p] = await db.select({ wentLiveAt: schema.projects.wentLiveAt }).from(schema.projects).where(eq(schema.projects.id, d.projectId));
  const since = d.registeredAt ?? p?.wentLiveAt ?? now;
  if (now.getTime() - since.getTime() > DNS_WAIT_DAYS * 86_400_000) {
    await raiseEscalation(db, {
      kind: "domain_dns_waiting",
      summary: `${d.name} still isn't pointing at the site after ${DNS_WAIT_DAYS} days. The customer may need a hand adding the DNS record.`,
      dedupeKey: `domain_dns_waiting:${domainId}`,
      entityType: "project",
      entityId: d.projectId,
    });
  }
  return "waiting";
}
