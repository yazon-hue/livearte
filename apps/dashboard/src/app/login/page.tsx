import { redirect } from "next/navigation";
import { currentSession } from "../../lib/auth";
import { PasskeySignIn } from "./PasskeySignIn";

export const dynamic = "force-dynamic";

const MESSAGES: Record<string, string> = {
  link: "That sign-in link has expired or was already used. Ask for a new one.",
  limit: "Too many sign-in emails this hour. Try again later, or use your passkey.",
  email: "The sign-in email couldn't be sent. Check OWNER_EMAIL and the Gmail settings.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string; sent?: string }> }) {
  if (await currentSession().catch(() => null)) redirect("/");
  const { error, sent } = await searchParams;
  return (
    <main className="narrow">
      <p className="eyebrow">Livearte</p>
      <h1>Sign in</h1>
      {error && (
        <p className="alert" role="alert">
          {MESSAGES[error] ?? "Sign-in didn't work. Try again."}
        </p>
      )}
      {sent && <p className="notice" role="status">Check your inbox: a sign-in link is on its way. It works once, for 15 minutes.</p>}
      <section className="card">
        <h2>With your passkey</h2>
        <p className="muted">Face ID, fingerprint or your device PIN.</p>
        <PasskeySignIn />
      </section>
      <section className="card">
        <h2>New device, or lost your passkey?</h2>
        <p className="muted">We&rsquo;ll email a one-use link to the owner&rsquo;s address. Once in, add a passkey for this device.</p>
        <form method="post" action="/api/auth/email-link">
          <button className="secondary">Email me a sign-in link</button>
        </form>
      </section>
    </main>
  );
}
