/**
 * Business Development, M6. Discovery, research and scoring run as code, not as a model: they
 * cost nothing, and nothing written on a prospect's website can talk them into anything.
 * Google's terms allow storing only a place's id, so every other stored fact comes from the
 * business's own website or Companies House (open data).
 */
import { and, desc, eq, gte, inArray, ne, sql } from "drizzle-orm";
import { schema, type Executor } from "@livearte/db";
import { audit } from "../ops/audit";
import { enqueueTask } from "../ops/tasks";
import { normaliseCompanyNumber, normaliseDomain, normaliseEmail } from "../policy/normalise";
import { auditFindings, outreachEligibility, scoreProspect, type AuditFacts } from "../policy/outreach";
import { upsertAccount } from "./accounts";
import { isSuppressed } from "./suppression";
import { TASK_TYPES } from "./delivery";
import { loadOutreachSettings } from "./outreach-settings";

/** Shown instead of a name we aren't allowed to keep (Google's terms): the name is looked up when needed. */
export const UNNAMED_LISTING = "Business on Google Maps";

/* ───────────────────────────── Paid API calls ───────────────────────────── */

/** Calls to a provider since the start of this UK month. */
export async function apiCallsThisMonth(db: Executor, provider: string, now = new Date()): Promise<number> {
  const since = sql`(date_trunc('month', (${now.toISOString()}::timestamptz) at time zone 'Europe/London') at time zone 'Europe/London')`;
  const [row] = await db
    .select({ n: sql<string>`count(*)` })
    .from(schema.apiCalls)
    .where(and(eq(schema.apiCalls.provider, provider), gte(schema.apiCalls.at, since as never)));
  return Number(row?.n ?? 0);
}

export async function recordApiCall(db: Executor, provider: string, sku: string): Promise<void> {
  await db.insert(schema.apiCalls).values({ provider, sku });
}

/** Google Places calls left this month under the owner's cap (kept inside Google's free allowance). */
export async function placesCallsLeft(db: Executor, now = new Date()): Promise<number> {
  const s = await loadOutreachSettings(db);
  return Math.max(0, s.placesMonthlyCap - (await apiCallsThisMonth(db, "google_places", now)));
}

/* ───────────────────────────── Discovery ───────────────────────────── */

export interface DiscoveredPlace {
  placeId: string;
  /** Their website as Google lists it; we keep only the domain, to recognise them again. */
  website: string | null;
  sector: string;
}

/**
 * Record a business found on Google Maps, once. The same business found again (by place id or
 * website domain) is not added twice, and anyone who has opted out is never added back.
 */
export async function recordDiscoveredPlace(
  db: Executor,
  p: DiscoveredPlace,
  actor = "agent:business_development",
): Promise<{ outcome: "new" | "known" | "suppressed"; accountId?: string }> {
  const domain = p.website ? normaliseDomain(p.website) || null : null;
  if (await isSuppressed(db, { domain })) return { outcome: "suppressed" };
  const [optedOut] = await db
    .select({ id: schema.suppressionList.id })
    .from(schema.suppressionList)
    .where(and(eq(schema.suppressionList.type, "place_id"), eq(schema.suppressionList.value, p.placeId)))
    .limit(1);
  if (optedOut) return { outcome: "suppressed" };

  const { account, created } = await upsertAccount(db, { name: UNNAMED_LISTING, placeId: p.placeId, domain, sector: p.sector }, actor);
  if (!created) return { outcome: "known", accountId: account.id };
  await db.update(schema.accounts).set({ source: "places" }).where(eq(schema.accounts.id, account.id));
  await enqueueTask(db, {
    type: TASK_TYPES.researchProspect,
    agent: "business_development",
    entityType: "account",
    entityId: account.id,
    idempotencyKey: `research:${account.id}`,
  });
  return { outcome: "new", accountId: account.id };
}

/* ───────────────────────────── Research ───────────────────────────── */

export interface CompanyFacts {
  number: string;
  name: string;
  /** Companies House company type, e.g. ltd, llp, plc, private-limited-guarant-nsc. */
  type: string;
  status: string;
  town: string | null;
  postcode: string | null;
}

/** Companies House type → our legal form. Only ltd, llp and plc count as corporate subscribers. */
export function legalFormFromCompanyType(type: string): "ltd" | "llp" | "plc" | "partnership" | "other" {
  if (type === "ltd" || type.startsWith("private-limited")) return "ltd";
  if (type === "llp") return "llp";
  if (type === "plc") return "plc";
  if (type.includes("partnership")) return "partnership";
  return "other";
}

export interface ResearchResult {
  audit: AuditFacts & {
    emails: string[];
    companyNumber: string | null;
    /** The name the business uses on its own site (its title or site name). */
    siteName: string | null;
    httpStatus?: number | null;
    error?: string | null;
  };
  company: CompanyFacts | null;
}

/**
 * Save what research found and decide: qualified (worth contacting, and lawful to) or
 * disqualified, with reasons. The decision is code, the same every time for the same facts.
 */
export async function recordResearch(
  db: Executor,
  accountId: string,
  r: ResearchResult,
  now = new Date(),
): Promise<{ status: "qualified" | "disqualified"; channel: string; score: number | null; reasons: string[] }> {
  const [acc] = await db.select().from(schema.accounts).where(eq(schema.accounts.id, accountId)).for("update");
  if (!acc) throw new Error(`No account ${accountId}`);
  const settings = await loadOutreachSettings(db);
  const findings = auditFindings(r.audit, now);
  const { score, reasons } = scoreProspect(r.audit, now);

  await db.insert(schema.siteAudits).values({
    accountId,
    status: r.audit.status,
    url: r.audit.url ?? null,
    httpStatus: r.audit.httpStatus ?? null,
    https: r.audit.https ?? null,
    mobileViewport: r.audit.mobileViewport ?? null,
    performance: r.audit.performance ?? null,
    lcpMs: r.audit.lcpMs ?? null,
    copyrightYear: r.audit.copyrightYear ?? null,
    hasContactForm: r.audit.hasContactForm ?? null,
    emails: r.audit.emails,
    companyNumber: r.audit.companyNumber,
    findings,
    error: r.audit.error ?? null,
  });

  const emails = [...new Set(r.audit.emails.map(normaliseEmail))].slice(0, 5);
  for (const email of emails) {
    await db.insert(schema.contacts).values({ accountId, email, role: "published on their website" }).onConflictDoNothing();
  }

  // The company the website names, confirmed by Companies House. A number already held by another
  // prospect means the same business listed twice: keep one.
  let duplicateOf: string | null = null;
  const patch: Partial<typeof schema.accounts.$inferInsert> = { researchedAt: now, updatedAt: now };
  if (r.company) {
    const number = normaliseCompanyNumber(r.company.number);
    const [other] = await db
      .select({ id: schema.accounts.id })
      .from(schema.accounts)
      .where(and(eq(schema.accounts.companyNumber, number), ne(schema.accounts.id, accountId)))
      .limit(1);
    if (other) duplicateOf = other.id;
    else {
      Object.assign(patch, {
        companyNumber: number,
        legalForm: legalFormFromCompanyType(r.company.type),
        companyStatus: r.company.status,
        name: r.company.name,
        town: r.company.town,
        postcode: r.company.postcode,
      });
    }
  }
  if (!patch.name && r.audit.siteName && acc.name === UNNAMED_LISTING) patch.name = r.audit.siteName.slice(0, 120);
  if (r.audit.url && !acc.domain) {
    const d = normaliseDomain(r.audit.url);
    const [taken] = await db.select({ id: schema.accounts.id }).from(schema.accounts).where(and(eq(schema.accounts.domain, d), ne(schema.accounts.id, accountId)));
    if (taken) duplicateOf ??= taken.id;
    else patch.domain = d;
  }

  const merged = { ...acc, ...patch };
  const suppressed = await isSuppressed(db, {
    email: null,
    domain: merged.domain,
    companyNumber: merged.companyNumber,
  });
  const placeSuppressed = merged.placeId
    ? (await db
        .select({ id: schema.suppressionList.id })
        .from(schema.suppressionList)
        .where(and(eq(schema.suppressionList.type, "place_id"), eq(schema.suppressionList.value, merged.placeId)))
        .limit(1)).length > 0
    : false;
  const suppressedEmails = new Set<string>();
  for (const e of emails) if (await isSuppressed(db, { email: e })) suppressedEmails.add(e);

  const elig = outreachEligibility({
    kind: merged.kind,
    legalForm: merged.legalForm,
    companyStatus: merged.companyStatus,
    websiteDomain: r.audit.status === "ok" || r.audit.status === "unreachable" ? merged.domain : null,
    emails: emails.filter((e) => !suppressedEmails.has(e)),
    suppressed: suppressed || placeSuppressed,
    postalRoute: Boolean(merged.placeId),
  });

  const why = [...reasons, elig.reason];
  let status: "qualified" | "disqualified" = "disqualified";
  if (duplicateOf) why.push("Same business as another prospect");
  else if (score !== null && elig.channel === "email" && score >= settings.minScoreEmail) status = "qualified";
  else if (score !== null && elig.channel === "letter" && score >= settings.minScoreLetter) status = "qualified";
  else if (score !== null && elig.channel !== "none") why.push(`Score ${score} is below the ${elig.channel} threshold`);

  await db
    .update(schema.accounts)
    .set({ ...patch, leadScore: score, leadChannel: elig.channel, leadReasons: why, prospectStatus: status, statusChangedAt: now })
    .where(eq(schema.accounts.id, accountId));
  await audit(db, {
    actor: "agent:business_development",
    action: "prospect.researched",
    entityType: "account",
    entityId: accountId,
    data: { status, channel: elig.channel, score, reasons: why },
  });
  return { status, channel: elig.channel, score, reasons: why };
}

/** Prospects found but not yet researched (a research task may have died). */
export async function unresearchedProspects(db: Executor, limit: number): Promise<string[]> {
  const rows = await db
    .select({ id: schema.accounts.id })
    .from(schema.accounts)
    .where(and(eq(schema.accounts.kind, "prospect"), eq(schema.accounts.prospectStatus, "discovered")))
    .orderBy(schema.accounts.createdAt)
    .limit(limit);
  return rows.map((r) => r.id);
}

export async function latestAudit(db: Executor, accountId: string) {
  const [a] = await db.select().from(schema.siteAudits).where(eq(schema.siteAudits.accountId, accountId)).orderBy(desc(schema.siteAudits.createdAt)).limit(1);
  return a ?? null;
}

/** Counts by stage, for the pipeline page. */
export async function pipelineCounts(db: Executor): Promise<Record<string, number>> {
  const rows = await db
    .select({ status: schema.accounts.prospectStatus, n: sql<string>`count(*)` })
    .from(schema.accounts)
    .where(inArray(schema.accounts.kind, ["prospect", "customer"]))
    .groupBy(schema.accounts.prospectStatus);
  return Object.fromEntries(rows.map((r) => [r.status, Number(r.n)]));
}
