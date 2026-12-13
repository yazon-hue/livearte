import { eq, or } from "drizzle-orm";
import { schema, type Executor } from "@livearte/db";
import { assertTransition, type ProspectStatus } from "../machines";
import { NotFoundError } from "../errors";
import { normaliseCompanyNumber, normaliseDomain, normalisePhoneUk } from "../policy/normalise";
import { audit } from "../ops/audit";

export interface AccountInput {
  name: string;
  legalForm?: "ltd" | "llp" | "plc" | "sole_trader" | "partnership" | "other" | "unknown";
  companyNumber?: string | null;
  domain?: string | null;
  placeId?: string | null;
  phone?: string | null;
  postcode?: string | null;
  sector?: string | null;
}

export type Account = typeof schema.accounts.$inferSelect;

/**
 * Find-or-create a business, deduplicating on company number, website domain,
 * Google place id and phone. The same business found twice is one account, so it
 * can never be contacted twice as two "different" prospects.
 */
export async function upsertAccount(db: Executor, input: AccountInput, actor: string): Promise<{ account: Account; created: boolean }> {
  const keys = {
    companyNumber: input.companyNumber ? normaliseCompanyNumber(input.companyNumber) : null,
    domain: input.domain ? normaliseDomain(input.domain) || null : null,
    placeId: input.placeId?.trim() || null,
    phoneE164: input.phone ? normalisePhoneUk(input.phone) : null,
  };

  const matchers = [
    keys.companyNumber && eq(schema.accounts.companyNumber, keys.companyNumber),
    keys.domain && eq(schema.accounts.domain, keys.domain),
    keys.placeId && eq(schema.accounts.placeId, keys.placeId),
    keys.phoneE164 && eq(schema.accounts.phoneE164, keys.phoneE164),
  ].filter(Boolean) as ReturnType<typeof eq>[];

  if (matchers.length) {
    const [existing] = await db.select().from(schema.accounts).where(or(...matchers)).limit(1);
    if (existing) {
      // Fill gaps only; never overwrite what we already know.
      const patch: Partial<Account> = {};
      if (!existing.companyNumber && keys.companyNumber) patch.companyNumber = keys.companyNumber;
      if (!existing.domain && keys.domain) patch.domain = keys.domain;
      if (!existing.placeId && keys.placeId) patch.placeId = keys.placeId;
      if (!existing.phoneE164 && keys.phoneE164) patch.phoneE164 = keys.phoneE164;
      if (existing.legalForm === "unknown" && input.legalForm && input.legalForm !== "unknown") patch.legalForm = input.legalForm;
      if (Object.keys(patch).length) {
        const [updated] = await db
          .update(schema.accounts)
          .set({ ...patch, updatedAt: new Date() })
          .where(eq(schema.accounts.id, existing.id))
          .returning();
        return { account: updated!, created: false };
      }
      return { account: existing, created: false };
    }
  }

  const [account] = await db
    .insert(schema.accounts)
    .values({
      name: input.name.trim(),
      legalForm: input.legalForm ?? "unknown",
      ...keys,
      postcode: input.postcode ?? null,
      sector: input.sector ?? null,
    })
    .returning();
  await audit(db, { actor, action: "account.created", entityType: "account", entityId: account!.id, data: { name: account!.name } });
  return { account: account!, created: true };
}

export async function setProspectStatus(db: Executor, accountId: string, to: ProspectStatus, actor: string): Promise<void> {
  const [acc] = await db.select().from(schema.accounts).where(eq(schema.accounts.id, accountId)).for("update");
  if (!acc) throw new NotFoundError("account", accountId);
  assertTransition("prospect", acc.prospectStatus, to);
  await db
    .update(schema.accounts)
    .set({
      prospectStatus: to,
      statusChangedAt: new Date(),
      updatedAt: new Date(),
      ...(to === "converted" ? { kind: "customer" } : {}),
    })
    .where(eq(schema.accounts.id, accountId));
  await audit(db, { actor, action: "prospect.status", entityType: "account", entityId: accountId, data: { from: acc.prospectStatus, to } });
}
