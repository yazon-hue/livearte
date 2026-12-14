import { NextResponse, type NextRequest } from "next/server";
import { verifyOwnerSession } from "@livearte/core";
import { getDb } from "./lib/db";
import { SESSION_COOKIE } from "./lib/auth";

/**
 * The dashboard's front door (M7): every request needs a live owner session, checked against the
 * database. Only the sign-in pages and the health probe are open. Fails closed: if the database
 * can't be reached, nobody gets in.
 */
const OPEN = [/^\/login$/, /^\/auth\/link$/, /^\/api\/auth\/(email-link|link|passkey\/sign-in\/(options|verify))$/, /^\/api\/health$/];

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  if (OPEN.some((re) => re.test(path))) return NextResponse.next();
  let ok: boolean;
  try {
    ok = Boolean(await verifyOwnerSession(getDb(), request.cookies.get(SESSION_COOKIE)?.value));
  } catch {
    ok = false;
  }
  if (ok) return NextResponse.next();
  if (path.startsWith("/api/")) return NextResponse.json({ error: "Sign in first" }, { status: 401 });
  return NextResponse.redirect(new URL("/login", request.url));
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
