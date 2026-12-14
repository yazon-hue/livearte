import { NextResponse } from "next/server";
import { verifyAuthenticationResponse, type AuthenticationResponseJSON } from "@simplewebauthn/server";
import { isoBase64URL } from "@simplewebauthn/server/helpers";
import { consumeChallenge, createOwnerSession, passkeyById, touchPasskey } from "@livearte/core";
import { getDb } from "../../../../../../lib/db";
import { cookieOptions, relyingParty, sameOrigin, SESSION_COOKIE } from "../../../../../../lib/auth";

export async function POST(req: Request) {
  if (!sameOrigin(req)) return NextResponse.json({ error: "Wrong origin" }, { status: 403 });
  const db = getDb();
  const { origin, rpID } = relyingParty();
  const response = (await req.json()) as AuthenticationResponseJSON;
  const key = typeof response?.id === "string" ? await passkeyById(db, response.id) : null;
  const fail = () => NextResponse.json({ error: "That passkey isn't registered here. Use the email link to add it." }, { status: 401 });
  if (!key) return fail();
  try {
    const v = await verifyAuthenticationResponse({
      response,
      expectedChallenge: (c) => consumeChallenge(db, "passkey_sign_in", c),
      expectedOrigin: origin,
      expectedRPID: rpID,
      requireUserVerification: true,
      credential: { id: key.id, publicKey: isoBase64URL.toBuffer(key.publicKey), counter: key.counter, transports: key.transports as never },
    });
    if (!v.verified) return fail();
    await touchPasskey(db, key.id, v.authenticationInfo.newCounter);
  } catch {
    return fail();
  }
  const session = await createOwnerSession(db, { method: "passkey", userAgent: req.headers.get("user-agent") });
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, session, cookieOptions());
  return res;
}
