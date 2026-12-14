import { NextResponse } from "next/server";
import { consumeEmailLink, createOwnerSession } from "@livearte/core";
import { getDb } from "../../../../lib/db";
import { cookieOptions, relyingParty, SESSION_COOKIE } from "../../../../lib/auth";

/**
 * Use an emailed link. It's a POST from the button on /auth/link, not the link itself, so mail
 * scanners that open links can't use it up.
 */
export async function POST(req: Request) {
  const { origin } = relyingParty();
  const form = await req.formData();
  const token = String(form.get("token") ?? "");
  const db = getDb();
  if (!token || !(await consumeEmailLink(db, token))) return NextResponse.redirect(`${origin}/login?error=link`, 303);
  const session = await createOwnerSession(db, { method: "email_link", userAgent: req.headers.get("user-agent") });
  const res = NextResponse.redirect(`${origin}/security?welcome=1`, 303);
  res.cookies.set(SESSION_COOKIE, session, cookieOptions());
  return res;
}
