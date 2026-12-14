import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { revokeOwnerSession } from "@livearte/core";
import { getDb } from "../../../../lib/db";
import { relyingParty, sameOrigin, SESSION_COOKIE } from "../../../../lib/auth";

export async function POST(req: Request) {
  const { origin } = relyingParty();
  if (!sameOrigin(req)) return NextResponse.json({ error: "Wrong origin" }, { status: 403 });
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (token) await revokeOwnerSession(getDb(), token);
  const res = NextResponse.redirect(`${origin}/login`, 303);
  res.cookies.delete(SESSION_COOKIE);
  return res;
}
