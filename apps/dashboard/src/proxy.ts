import { NextResponse, type NextRequest } from "next/server";
import { checkBasicAuth } from "./lib/basic-auth";

/**
 * Temporary owner-only gate (M0–M6): HTTP Basic auth over HTTPS with a long random
 * password from Railway variables. Replaced by passkey sign-in in M7.
 * Fails closed: with no password configured, nobody gets in.
 */
export function proxy(request: NextRequest) {
  const ok = checkBasicAuth(
    request.headers.get("authorization"),
    process.env.DASHBOARD_USER ?? "owner",
    process.env.DASHBOARD_PASSWORD,
  );
  if (ok) return NextResponse.next();
  return new NextResponse("Authentication required", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="Livearte", charset="UTF-8"' },
  });
}

export const config = {
  // Everything is protected except static assets and the Railway health probe.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|api/health$).*)"],
};
