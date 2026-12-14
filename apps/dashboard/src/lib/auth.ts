import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { verifyOwnerSession, SESSION_DAYS, type OwnerSession } from "@livearte/core";
import { getDb } from "./db";

/** The signed-in browser's cookie. HttpOnly, so page scripts can't read it. */
export const SESSION_COOKIE = "lv_session";

export const cookieOptions = () => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
  maxAge: SESSION_DAYS * 86_400,
});

export async function currentSession(): Promise<OwnerSession | null> {
  return verifyOwnerSession(getDb(), (await cookies()).get(SESSION_COOKIE)?.value);
}

/**
 * Every page and action that reads or changes anything calls this. The proxy has already checked
 * the session; checking again here means a page can never be reached without one.
 */
export async function ownerActor(): Promise<string> {
  const s = await currentSession();
  if (!s) redirect("/login");
  return "owner:dashboard";
}

/**
 * Where the dashboard lives, for passkeys (they're bound to this domain) and emailed links.
 * Set DASHBOARD_ORIGIN in production; locally it defaults to the dev server.
 */
export function relyingParty(): { origin: string; rpID: string } {
  const origin = (process.env.DASHBOARD_ORIGIN ?? "http://localhost:3001").replace(/\/$/, "");
  return { origin, rpID: new URL(origin).hostname };
}

/** Requests that change sign-in state must come from the dashboard's own pages. */
export function sameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  return origin === relyingParty().origin;
}
