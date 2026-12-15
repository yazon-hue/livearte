import { NextResponse } from "next/server";
import { issueEmailLink, PolicyError } from "@livearte/core";
import { gmailSender } from "@livearte/integrations/messaging";
import { MissingIntegrationError } from "@livearte/integrations/messaging";
import { getDb } from "../../../../lib/db";
import { relyingParty } from "../../../../lib/auth";

/**
 * Email a one-use sign-in link to the owner's own address (OWNER_EMAIL), never to an address
 * typed into the form. The answer is the same whether or not it sent, so it reveals nothing.
 */
export async function POST() {
  const to = process.env.OWNER_EMAIL;
  const { origin } = relyingParty();
  const back = (q: string) => NextResponse.redirect(`${origin}/login?${q}`, 303);
  const local = process.env.NODE_ENV !== "production";
  if (!to && !local) return back("error=email");
  try {
    const token = await issueEmailLink(getDb());
    const link = `${origin}/auth/link?token=${token}`;
    // Development only: with no Gmail set up, the link is printed in this server's terminal.
    if (local && (!to || !process.env.GMAIL_USER || !process.env.GMAIL_REFRESH_TOKEN)) {
      console.info(`\nDashboard sign-in link (development only):\n${link}\n`);
      return back("sent=1");
    }
    await gmailSender().send({
      to: to!,
      subject: "Your Livearte dashboard sign-in link",
      text: `Here's your sign-in link for the Livearte dashboard. It works once, for 15 minutes:\n\n${link}\n\nOnce you're in, add a passkey for this device so you won't need a link next time.\n\nIf you didn't ask for this, ignore it: nobody can sign in without opening this email.`,
      idempotencyKey: `auth-link-${token.slice(0, 12)}`,
    });
  } catch (err) {
    if (err instanceof PolicyError) return back("error=limit");
    if (err instanceof MissingIntegrationError) return back("error=email");
    return back("error=email");
  }
  return back("sent=1");
}
