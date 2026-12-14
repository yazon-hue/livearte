"use client";
import { useState } from "react";
import { startAuthentication } from "@simplewebauthn/browser";

export function PasskeySignIn() {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function signIn() {
    setBusy(true);
    setError(null);
    try {
      const options = await (await fetch("/api/auth/passkey/sign-in/options", { method: "POST" })).json();
      const response = await startAuthentication({ optionsJSON: options });
      const res = await fetch("/api/auth/passkey/sign-in/verify", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(response) });
      if (!res.ok) throw new Error(((await res.json()) as { error?: string }).error ?? "Sign-in failed");
      window.location.href = "/";
    } catch (err) {
      setError(err instanceof Error && err.name !== "NotAllowedError" ? err.message : "Sign-in was cancelled or didn't work.");
      setBusy(false);
    }
  }
  return (
    <>
      <button onClick={signIn} disabled={busy}>
        {busy ? "Waiting for your device…" : "Sign in with a passkey"}
      </button>
      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}
    </>
  );
}
