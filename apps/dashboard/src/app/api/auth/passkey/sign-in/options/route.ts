import { NextResponse } from "next/server";
import { generateAuthenticationOptions } from "@simplewebauthn/server";
import { issueChallenge } from "@livearte/core";
import { getDb } from "../../../../../../lib/db";
import { relyingParty, sameOrigin } from "../../../../../../lib/auth";

export async function POST(req: Request) {
  if (!sameOrigin(req)) return NextResponse.json({ error: "Wrong origin" }, { status: 403 });
  const { rpID } = relyingParty();
  // Discoverable passkeys: the device offers the owner's key, so no username is asked for.
  const options = await generateAuthenticationOptions({ rpID, userVerification: "required" });
  await issueChallenge(getDb(), "passkey_sign_in", options.challenge);
  return NextResponse.json(options);
}
