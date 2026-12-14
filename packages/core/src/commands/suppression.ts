import { and, eq, inArray, or } from "drizzle-orm";
import { schema, type Executor } from "@livearte/db";
import { emailDomain, normaliseCompanyNumber, normaliseDomain, normaliseEmail, normalisePhoneUk } from "../policy/normalise";
import { audit } from "../ops/audit";

type SuppressionType = "email" | "domain" | "phone" | "company_number" | "place_id";

function normalise(type: SuppressionType, value: string): string | null {
  switch (type) {
    case "email":
      return normaliseEmail(value);
    case "domain":
      return normaliseDomain(value);
    case "phone":
      return normalisePhoneUk(value);
    case "company_number":
      return normaliseCompanyNumber(value);
    case "place_id":
      return value.trim() || null;
  }
}

/** Honour an opt-out permanently. Idempotent. */
export async function suppress(
  db: Executor,
  entry: { type: SuppressionType; value: string; reason: string; source: string },
  actor: string,
): Promise<void> {
  const value = normalise(entry.type, entry.value);
  if (!value) return;
  await db
    .insert(schema.suppressionList)
    .values({ type: entry.type, value, reason: entry.reason, source: entry.source })
    .onConflictDoNothing();
  await audit(db, { actor, action: "suppression.added", data: { type: entry.type, value, reason: entry.reason } });
}

/**
 * True if any identifier of the recipient is suppressed. An opted-out email also
 * blocks its whole domain only when the domain itself was suppressed.
 */
export async function isSuppressed(
  db: Executor,
  target: { email?: string | null; domain?: string | null; phone?: string | null; companyNumber?: string | null; placeId?: string | null },
): Promise<boolean> {
  const checks: { type: SuppressionType; value: string }[] = [];
  if (target.email) {
    checks.push({ type: "email", value: normaliseEmail(target.email) });
    const d = emailDomain(target.email);
    if (d) checks.push({ type: "domain", value: d });
  }
  if (target.domain) checks.push({ type: "domain", value: normaliseDomain(target.domain) });
  if (target.phone) {
    const p = normalisePhoneUk(target.phone);
    if (p) checks.push({ type: "phone", value: p });
  }
  if (target.companyNumber) checks.push({ type: "company_number", value: normaliseCompanyNumber(target.companyNumber) });
  if (target.placeId?.trim()) checks.push({ type: "place_id", value: target.placeId.trim() });
  if (checks.length === 0) return false;

  const rows = await db
    .select({ id: schema.suppressionList.id })
    .from(schema.suppressionList)
    .where(
      or(
        ...checks.map((c) =>
          and(eq(schema.suppressionList.type, c.type), inArray(schema.suppressionList.value, [c.value])),
        ),
      ),
    )
    .limit(1);
  return rows.length > 0;
}
