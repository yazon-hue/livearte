import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, gt, gte, isNull, sql } from "drizzle-orm";
import { schema, type Executor } from "@livearte/db";
import { PolicyError } from "../errors";
import { audit } from "../ops/audit";

/**
 * Owner sign-in (decision 14 Dec 2026): a passkey on each device, with a one-use link emailed to
 * the owner's own address to add a device or recover. Only hashes of secrets are stored, so a
 * database leak gives no working session or link. The passkey checks themselves run in the
 * dashboard (WebAuthn); this module keeps the records.
 */

export const SESSION_DAYS = 30;
export const EMAIL_LINK_MINUTES = 15;
export const CHALLENGE_MINUTES = 5;
export const EMAIL_LINKS_PER_HOUR = 5;

export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const secret = () => randomBytes(32).toString("base64url");
const DAY = 86_400_000;

export type OwnerSession = { id: string; role: "owner"; method: string; createdAt: Date };

async function issueToken(db: Executor, purpose: "email_link" | "passkey_sign_in" | "passkey_register", value: string, minutes: number, now: Date) {
  await db.insert(schema.ownerAuthTokens).values({ purpose, tokenHash: sha256(value), createdAt: now, expiresAt: new Date(now.getTime() + minutes * 60_000) });
}

/** Mark a one-use secret as used. True only the first time, before it expires. */
async function consumeToken(db: Executor, purpose: string, value: string, now: Date): Promise<boolean> {
  const [row] = await db
    .update(schema.ownerAuthTokens)
    .set({ usedAt: now })
    .where(
      and(
        eq(schema.ownerAuthTokens.tokenHash, sha256(value)),
        eq(schema.ownerAuthTokens.purpose, purpose),
        isNull(schema.ownerAuthTokens.usedAt),
        gt(schema.ownerAuthTokens.expiresAt, now),
      ),
    )
    .returning({ id: schema.ownerAuthTokens.id });
  return Boolean(row);
}

/**
 * A sign-in link for the owner's own address (the caller emails it; the address comes from
 * configuration, never from the form). At most five an hour, so the form can't be used to flood
 * the owner's inbox.
 */
export async function issueEmailLink(db: Executor, now = new Date()): Promise<string> {
  const [recent] = await db
    .select({ n: sql<number>`count(*)` })
    .from(schema.ownerAuthTokens)
    .where(and(eq(schema.ownerAuthTokens.purpose, "email_link"), gte(schema.ownerAuthTokens.createdAt, new Date(now.getTime() - 3_600_000))));
  if (Number(recent?.n ?? 0) >= EMAIL_LINKS_PER_HOUR) throw new PolicyError("NOT_ALLOWED", "Too many sign-in emails this hour. Try again later.");
  const token = secret();
  await issueToken(db, "email_link", token, EMAIL_LINK_MINUTES, now);
  await audit(db, { actor: "system:auth", action: "auth.email_link_sent" });
  return token;
}

export async function consumeEmailLink(db: Executor, token: string, now = new Date()): Promise<boolean> {
  const ok = await consumeToken(db, "email_link", token, now);
  await audit(db, { actor: "system:auth", action: ok ? "auth.email_link_used" : "auth.email_link_rejected" });
  return ok;
}

/** A WebAuthn challenge for signing in or adding a passkey. */
export async function issueChallenge(db: Executor, purpose: "passkey_sign_in" | "passkey_register", challenge: string, now = new Date()): Promise<void> {
  await issueToken(db, purpose, challenge, CHALLENGE_MINUTES, now);
}

export async function consumeChallenge(db: Executor, purpose: "passkey_sign_in" | "passkey_register", challenge: string, now = new Date()): Promise<boolean> {
  return consumeToken(db, purpose, challenge, now);
}

/** Start a signed-in session. Returns the cookie value; only its hash is kept. */
export async function createOwnerSession(db: Executor, input: { method: "passkey" | "email_link"; userAgent?: string | null }, now = new Date()): Promise<string> {
  const token = secret();
  const [row] = await db
    .insert(schema.ownerSessions)
    .values({ tokenHash: sha256(token), method: input.method, userAgent: input.userAgent?.slice(0, 300) ?? null, expiresAt: new Date(now.getTime() + SESSION_DAYS * DAY) })
    .returning({ id: schema.ownerSessions.id });
  await audit(db, { actor: "owner", action: "auth.signed_in", data: { sessionId: row!.id, method: input.method } });
  return token;
}

/** The session behind a cookie, or null. Expired and revoked sessions don't count. */
export async function verifyOwnerSession(db: Executor, token: string | undefined | null, now = new Date()): Promise<OwnerSession | null> {
  if (!token || token.length < 20 || token.length > 200) return null;
  const [s] = await db
    .select()
    .from(schema.ownerSessions)
    .where(and(eq(schema.ownerSessions.tokenHash, sha256(token)), isNull(schema.ownerSessions.revokedAt), gt(schema.ownerSessions.expiresAt, now)));
  if (!s) return null;
  if (now.getTime() - s.lastSeenAt.getTime() > 5 * 60_000) await db.update(schema.ownerSessions).set({ lastSeenAt: now }).where(eq(schema.ownerSessions.id, s.id));
  return { id: s.id, role: "owner", method: s.method, createdAt: s.createdAt };
}

export async function revokeOwnerSession(db: Executor, token: string, now = new Date()): Promise<void> {
  await db.update(schema.ownerSessions).set({ revokedAt: now }).where(eq(schema.ownerSessions.tokenHash, sha256(token)));
}

/** Sign out every device (for a lost phone). */
export async function revokeAllOwnerSessions(db: Executor, now = new Date()): Promise<number> {
  const rows = await db.update(schema.ownerSessions).set({ revokedAt: now }).where(isNull(schema.ownerSessions.revokedAt)).returning({ id: schema.ownerSessions.id });
  await audit(db, { actor: "owner", action: "auth.signed_out_everywhere", data: { sessions: rows.length } });
  return rows.length;
}

export async function listOwnerSessions(db: Executor, now = new Date()) {
  return db
    .select()
    .from(schema.ownerSessions)
    .where(and(isNull(schema.ownerSessions.revokedAt), gt(schema.ownerSessions.expiresAt, now)))
    .orderBy(desc(schema.ownerSessions.lastSeenAt));
}

/* ───────────────────────────── Passkeys ───────────────────────────── */

export type OwnerCredential = typeof schema.ownerCredentials.$inferSelect;

export async function listPasskeys(db: Executor): Promise<OwnerCredential[]> {
  return db.select().from(schema.ownerCredentials).orderBy(desc(schema.ownerCredentials.createdAt));
}

export async function passkeyById(db: Executor, id: string): Promise<OwnerCredential | null> {
  const [c] = await db.select().from(schema.ownerCredentials).where(eq(schema.ownerCredentials.id, id));
  return c ?? null;
}

export async function savePasskey(db: Executor, input: { id: string; publicKey: string; counter: number; transports: string[]; deviceName: string }): Promise<void> {
  const deviceName = input.deviceName.trim().slice(0, 60) || "Passkey";
  await db.insert(schema.ownerCredentials).values({ ...input, deviceName });
  await audit(db, { actor: "owner", action: "auth.passkey_added", data: { deviceName } });
}

/** After a successful sign-in: the authenticator's counter only goes up, which spots a cloned key. */
export async function touchPasskey(db: Executor, id: string, counter: number, now = new Date()): Promise<void> {
  await db.update(schema.ownerCredentials).set({ counter, lastUsedAt: now }).where(eq(schema.ownerCredentials.id, id));
}

export async function removePasskey(db: Executor, id: string): Promise<void> {
  const [row] = await db.delete(schema.ownerCredentials).where(eq(schema.ownerCredentials.id, id)).returning({ name: schema.ownerCredentials.deviceName });
  if (row) await audit(db, { actor: "owner", action: "auth.passkey_removed", data: { deviceName: row.name } });
}
