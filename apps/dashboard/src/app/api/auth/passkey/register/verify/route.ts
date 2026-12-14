import { NextResponse } from "next/server";
import { verifyRegistrationResponse, type RegistrationResponseJSON } from "@simplewebauthn/server";
import { isoBase64URL } from "@simplewebauthn/server/helpers";
import { consumeChallenge, savePasskey } from "@livearte/core";
import { getDb } from "../../../../../../lib/db";
import { currentSession, relyingParty, sameOrigin } from "../../../../../../lib/auth";

export async function POST(req: Request) {
  if (!sameOrigin(req) || !(await currentSession())) return NextResponse.json({ error: "Sign in first" }, { status: 401 });
  const db = getDb();
  const { origin, rpID } = relyingParty();
  const body = (await req.json()) as { response: RegistrationResponseJSON; deviceName?: string };
  try {
    const v = await verifyRegistrationResponse({
      response: body.response,
      expectedChallenge: (c) => consumeChallenge(db, "passkey_register", c),
      expectedOrigin: origin,
      expectedRPID: rpID,
      requireUserVerification: true,
    });
    if (!v.verified) return NextResponse.json({ error: "The passkey couldn't be checked" }, { status: 400 });
    const c = v.registrationInfo.credential;
    await savePasskey(db, { id: c.id, publicKey: isoBase64URL.fromBuffer(c.publicKey), counter: c.counter, transports: c.transports ?? [], deviceName: body.deviceName ?? "" });
  } catch {
    return NextResponse.json({ error: "The passkey couldn't be checked" }, { status: 400 });
  }
  return NextResponse.json({ ok: true });
}
