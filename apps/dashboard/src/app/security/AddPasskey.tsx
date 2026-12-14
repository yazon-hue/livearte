"use client";
import { useState } from "react";
import { startRegistration } from "@simplewebauthn/browser";

export function AddPasskey() {
  const [name, setName] = useState("");
  const [state, setState] = useState<{ busy: boolean; message: string | null; ok: boolean }>({ busy: false, message: null, ok: false });
  async function add() {
    setState({ busy: true, message: null, ok: false });
    try {
      const options = await (await fetch("/api/auth/passkey/register/options", { method: "POST" })).json();
      const response = await startRegistration({ optionsJSON: options });
      const res = await fetch("/api/auth/passkey/register/verify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ response, deviceName: name || navigator.platform }),
      });
      if (!res.ok) throw new Error(((await res.json()) as { error?: string }).error ?? "Couldn't add the passkey");
      setState({ busy: false, message: "Passkey added.", ok: true });
      window.location.reload();
    } catch (err) {
      setState({ busy: false, message: err instanceof Error && err.name !== "NotAllowedError" ? err.message : "Cancelled.", ok: false });
    }
  }
  return (
    <div className="decide">
      <label htmlFor="device">Name for this device (for example &ldquo;iPhone&rdquo;)</label>
      <input id="device" type="text" value={name} onChange={(e) => setName(e.target.value)} />
      <div className="buttons">
        <button onClick={add} disabled={state.busy}>
          {state.busy ? "Waiting for your device…" : "Add passkey"}
        </button>
      </div>
      {state.message && (
        <p className={state.ok ? "notice" : "alert"} role="status">
          {state.message}
        </p>
      )}
    </div>
  );
}
