import { createHash, randomBytes } from "node:crypto";
import { and, asc, count, eq, gt, isNull } from "drizzle-orm";
import { schema, type Db, type Executor } from "@livearte/db";
import { NotFoundError, PolicyError } from "../errors";
import { audit } from "../ops/audit";
import { enqueueOutbox } from "../ops/outbox";
import { raiseEscalation } from "../ops/escalations";
import { acceptQuote, recordPayment } from "./commercial";
import { createProject } from "./projects";
import { enqueuePublish, latestPassingBuild } from "./review";
import { quoteView } from "./sales";
import { latestRequirements, saveRequirements, ValidationError } from "./delivery";
import { describeField, requirementsFromForm, type FormFields } from "../delivery/requirements-form";

const hash = (token: string) => createHash("sha256").update(token).digest("hex");

/** A private link for a customer. Only its hash is stored; the token itself goes in their email. */
export async function issuePortalLink(db: Executor, engagementId: string, actor: string, ttlDays = 30): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await db.insert(schema.portalTokens).values({ engagementId, tokenHash: hash(token), expiresAt: new Date(Date.now() + ttlDays * 86_400_000) });
  await audit(db, { actor, action: "portal.link_issued", entityType: "engagement", entityId: engagementId, data: { ttlDays } });
  return token;
}

/** The engagement a link opens, or null if it's unknown, expired or revoked. */
export async function resolvePortalToken(db: Executor, token: string): Promise<string | null> {
  if (!/^[A-Za-z0-9_-]{40,64}$/.test(token)) return null;
  const [t] = await db
    .select()
    .from(schema.portalTokens)
    .where(and(eq(schema.portalTokens.tokenHash, hash(token)), isNull(schema.portalTokens.revokedAt), gt(schema.portalTokens.expiresAt, new Date())));
  if (!t) return null;
  await db.update(schema.portalTokens).set({ lastUsedAt: new Date() }).where(eq(schema.portalTokens.id, t.id));
  return t.engagementId;
}

export async function revokePortalLinks(db: Executor, engagementId: string, actor: string): Promise<void> {
  await db.update(schema.portalTokens).set({ revokedAt: new Date() }).where(and(eq(schema.portalTokens.engagementId, engagementId), isNull(schema.portalTokens.revokedAt)));
  await audit(db, { actor, action: "portal.links_revoked", entityType: "engagement", entityId: engagementId });
}

/**
 * The customer accepts a sent quote and your terms in the portal. Records who, when, from
 * where and which terms version, then marks the quote accepted. Safe to repeat.
 */
export async function acceptQuoteWithTerms(
  db: Db,
  a: { engagementId: string; quoteId: string; signerName: string; termsVersion: string; ip?: string; userAgent?: string },
  actor: string,
) {
  const view = await quoteView(db, a.quoteId);
  if (view.quote.engagementId !== a.engagementId) throw new NotFoundError("quote", a.quoteId);
  if (!["sent", "accepted"].includes(view.quote.status)) throw new PolicyError("APPROVAL_REQUIRED", `This quote can't be accepted (it is ${view.quote.status})`);
  const signer = a.signerName.trim();
  if (signer.length < 2) throw new PolicyError("APPROVAL_REQUIRED", "Type your full name to accept");

  await db
    .insert(schema.termsAcceptances)
    .values({ quoteId: a.quoteId, termsVersion: a.termsVersion, signerName: signer, ip: a.ip ?? null, userAgent: a.userAgent?.slice(0, 500) ?? null })
    .onConflictDoNothing();
  if (view.quote.status === "sent") await acceptQuote(db, a.quoteId, actor);
  await audit(db, { actor, action: "terms.accepted", entityType: "quote", entityId: a.quoteId, data: { termsVersion: a.termsVersion, signer } });
  return view.totals;
}

type PaymentEvent = (
  | { status: "succeeded" | "failed"; kind: "deposit" | "final"; engagementId: string; quoteId: string; amountPence: number; expectedPence: number; providerRef: string }
  | { status: "refunded" | "disputed"; amountPence: number; providerRef: string }
) & { livemode?: boolean };

/**
 * Apply a verified payment event (from the Stripe webhook). Money is only "cleared" when the
 * amount matches what the quote says is due; anything else is held for you to look at.
 * A cleared deposit opens the project and asks the customer for their requirements.
 */
export async function applyPaymentEvent(db: Db, ev: PaymentEvent, actor: string): Promise<{ outcome: string; projectId?: string }> {
  if (!("quoteId" in ev)) {
    const [p] = await db.select().from(schema.payments).where(eq(schema.payments.providerRef, ev.providerRef));
    if (!p) return { outcome: "unknown_payment" };
    await recordPayment(db, { engagementId: p.engagementId, kind: p.kind as "deposit" | "final", amountPence: p.amountPence, status: ev.status, providerRef: ev.providerRef }, actor);
    await raiseEscalation(db, {
      kind: `payment_${ev.status}`,
      summary: `A payment of £${(p.amountPence / 100).toFixed(2)} was ${ev.status}. Work for this customer needs your decision.`,
      dedupeKey: `payment:${ev.providerRef}:${ev.status}`,
      entityType: "engagement",
      entityId: p.engagementId,
    });
    return { outcome: ev.status };
  }

  const view = await quoteView(db, ev.quoteId);
  if (view.quote.engagementId !== ev.engagementId) return { outcome: "quote_mismatch" };
  const due = ev.kind === "deposit" ? view.totals.depositPence : view.totals.balancePence;

  if (ev.status === "succeeded" && (ev.amountPence !== due || ev.expectedPence !== due)) {
    // Real money, but not what was asked for: hold it as pending so it can't start work.
    await recordPayment(db, { engagementId: ev.engagementId, kind: ev.kind, amountPence: ev.amountPence, status: "pending", providerRef: ev.providerRef, livemode: ev.livemode }, actor);
    await raiseEscalation(db, {
      kind: "payment_amount_mismatch",
      summary: `Received £${(ev.amountPence / 100).toFixed(2)} for a ${ev.kind} of £${(due / 100).toFixed(2)}. Held until you check it.`,
      dedupeKey: `payment:${ev.providerRef}:mismatch`,
      entityType: "engagement",
      entityId: ev.engagementId,
    });
    return { outcome: "held_amount_mismatch" };
  }

  await recordPayment(db, { engagementId: ev.engagementId, kind: ev.kind, amountPence: ev.amountPence, status: ev.status, providerRef: ev.providerRef, livemode: ev.livemode }, actor);
  if (ev.status !== "succeeded") return { outcome: ev.status };
  if (ev.kind === "final") {
    const project = await projectForEngagement(db, ev.engagementId);
    const build = project ? await latestPassingBuild(db, project.id) : undefined;
    if (!project || project.status !== "final_payment" || !build) {
      await raiseEscalation(db, {
        kind: "balance_unexpected",
        summary: `A balance of £${(ev.amountPence / 100).toFixed(2)} arrived, but the site isn't waiting for it (${project?.status ?? "no project"}). Check before publishing.`,
        dedupeKey: `balance:${ev.providerRef}`,
        entityType: "engagement",
        entityId: ev.engagementId,
      });
      return { outcome: "balance_held" };
    }
    await enqueuePublish(db, project.id, build.id);
    await enqueueOutbox(db, {
      kind: "notify.owner",
      idempotencyKey: `balance-notify:${ev.providerRef}`,
      payload: { message: `Balance of £${(ev.amountPence / 100).toFixed(2)} received from ${view.account.name}. Publishing their site.`, engagementId: ev.engagementId, projectId: project.id },
    });
    return { outcome: "balance_cleared", projectId: project.id };
  }

  const projectId = await createProject(db, ev.engagementId, actor);
  await enqueueOutbox(db, { kind: "email.deposit_received", idempotencyKey: `deposit-received:${ev.providerRef}`, payload: { engagementId: ev.engagementId, projectId, quoteId: ev.quoteId } });
  await enqueueOutbox(db, {
    kind: "notify.owner",
    idempotencyKey: `deposit-notify:${ev.providerRef}`,
    payload: { message: `Deposit of £${(ev.amountPence / 100).toFixed(2)} received from ${view.account.name}`, engagementId: ev.engagementId, projectId },
  });
  return { outcome: "deposit_cleared", projectId };
}

export async function projectForEngagement(db: Executor, engagementId: string) {
  const [p] = await db.select().from(schema.projects).where(eq(schema.projects.engagementId, engagementId));
  return p;
}

export async function projectAssets(db: Executor, projectId: string) {
  return db.select().from(schema.assets).where(eq(schema.assets.projectId, projectId)).orderBy(asc(schema.assets.createdAt));
}

/**
 * The customer's requirements form. Saved as a new version whenever it's valid, even if things
 * are still missing, so they can come back and finish. Once nothing is missing the Strategist
 * starts. Only open while the project is waiting for requirements.
 */
export async function submitRequirementsForm(db: Db, projectId: string, fields: FormFields, actor: string) {
  const [p] = await db.select().from(schema.projects).where(eq(schema.projects.id, projectId));
  if (!p) throw new NotFoundError("project", projectId);
  if (p.status !== "requirements") throw new PolicyError("APPROVAL_REQUIRED", "We already have your details. Reply to our email if something has changed.");

  const assets = await projectAssets(db, projectId);
  const raw = requirementsFromForm(fields, assets) as { voice: { callTranscript?: string } };
  // A call transcript is added by Livearte, never typed by the customer: keep it.
  const prev = await latestRequirements(db, projectId);
  if (prev?.data.voice.callTranscript) raw.voice.callTranscript = prev.data.voice.callTranscript;
  try {
    return await saveRequirements(db, projectId, raw, actor);
  } catch (err) {
    if (err instanceof ValidationError) throw new ValidationError(err.message, err.issues.map((i) => ({ ...i, message: `${describeField(i.path ?? "")}: ${i.message}` })));
    throw err;
  }
}

export const MAX_ASSETS_PER_PROJECT = 40;
export const ASSET_KINDS = ["photo", "logo", "brand"] as const;

/** Record a file the customer uploaded (already checked and stored). */
/**
 * Refuse a file before it is stored once the project already holds the most it may. Checking
 * only after storing would leave refused files in storage, which could grow without limit.
 */
export async function assertAssetRoom(db: Executor, projectId: string): Promise<void> {
  const [{ n }] = (await db.select({ n: count() }).from(schema.assets).where(eq(schema.assets.projectId, projectId))) as [{ n: number }];
  if (n >= MAX_ASSETS_PER_PROJECT) throw new PolicyError("APPROVAL_REQUIRED", `That's the limit of ${MAX_ASSETS_PER_PROJECT} files. Email us if you need to send more.`);
}

export async function recordAsset(
  db: Executor,
  a: { projectId: string; kind: (typeof ASSET_KINDS)[number]; storageKey: string; filename: string; mime: string; width?: number; height?: number; description?: string },
  actor: string,
): Promise<string> {
  await assertAssetRoom(db, a.projectId);
  const [row] = await db
    .insert(schema.assets)
    .values({
      projectId: a.projectId,
      kind: a.kind,
      storageKey: a.storageKey,
      filename: a.filename.slice(0, 200),
      mime: a.mime,
      width: a.width ?? null,
      height: a.height ?? null,
      source: "customer upload",
      description: a.description?.trim().slice(0, 300) || null,
    })
    .returning({ id: schema.assets.id });
  await audit(db, { actor, action: "asset.uploaded", entityType: "project", entityId: a.projectId, data: { assetId: row!.id, kind: a.kind, mime: a.mime } });
  return row!.id;
}