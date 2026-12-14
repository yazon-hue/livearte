import { NextResponse } from "next/server";
import { generateRegistrationOptions } from "@simplewebauthn/server";
import { issueChallenge, listPasskeys } from "@livearte/core";
import { getDb } from "../../../../../../lib/db";
import { currentSession, relyingParty, sameOrigin } from "../../../../../../lib/auth";

/** Add a passkey for this device. Only a signed-in owner can. */
export async function POST(req: Request) {
  if (!sameOrigin(req) || !(await currentSession())) return NextResponse.json({ error: "Sign in first" }, { status: 401 });
  const db = getDb();
  const { rpID } = relyingParty();
  const existing = await listPasskeys(db);
  const options = await generateRegistrationOptions({
    rpName: "Livearte dashboard",
    rpID,
    userName: "owner",
    userDisplayName: "Livearte owner",
    userID: new TextEncoder().encode("livearte-owner"),
    attestationType: "none",
    excludeCredentials: existing.map((c) => ({ id: c.id, transports: c.transports as never })),
    authenticatorSelection: { residentKey: "required", userVerification: "required" },
  });
  await issueChallenge(db, "passkey_register", options.challenge);
  return NextResponse.json(options);
}
