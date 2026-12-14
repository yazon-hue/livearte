import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { listOwnerSessions, listPasskeys, removePasskey, revokeAllOwnerSessions } from "@livearte/core";
import { getDb } from "../../lib/db";
import { ownerActor } from "../../lib/auth";
import { Nav } from "../../components/Nav";
import { when } from "../../components/format";
import { AddPasskey } from "./AddPasskey";

export const dynamic = "force-dynamic";

async function remove(formData: FormData) {
  "use server";
  await ownerActor();
  await removePasskey(getDb(), String(formData.get("id")));
  revalidatePath("/security");
}

async function signOutEverywhere() {
  "use server";
  await ownerActor();
  await revokeAllOwnerSessions(getDb());
  redirect("/login");
}

export default async function SecurityPage({ searchParams }: { searchParams: Promise<{ welcome?: string }> }) {
  await ownerActor();
  const { welcome } = await searchParams;
  const db = getDb();
  const [keys, sessions] = await Promise.all([listPasskeys(db), listOwnerSessions(db)]);
  return (
    <main>
      <Nav current="/security" />
      <p className="eyebrow">Livearte · Sign-in</p>
      <h1>Passkeys and devices</h1>
      {welcome && keys.length === 0 && (
        <p className="notice" role="status">
          You&rsquo;re in. Add a passkey for this device now, so next time you sign in with Face ID or your fingerprint instead of an email.
        </p>
      )}
      <section className="card">
        <h2>Add a passkey for this device</h2>
        <AddPasskey />
      </section>
      <h2 className="section">Your passkeys</h2>
      {keys.length === 0 ? (
        <p className="muted">None yet.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th scope="col">Device</th>
              <th scope="col">Added</th>
              <th scope="col">Last used</th>
              <th scope="col">
                <span className="visually-hidden">Action</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {keys.map((k) => (
              <tr key={k.id}>
                <th scope="row">{k.deviceName}</th>
                <td>{when(k.createdAt)}</td>
                <td>{when(k.lastUsedAt)}</td>
                <td>
                  <form action={remove}>
                    <input type="hidden" name="id" value={k.id} />
                    <button className="secondary">Remove</button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <h2 className="section">Signed-in devices</h2>
      <table>
        <tbody>
          {sessions.map((s) => (
            <tr key={s.id}>
              <th scope="row">{s.userAgent?.slice(0, 80) ?? "Unknown browser"}</th>
              <td>{s.method === "passkey" ? "passkey" : "email link"}</td>
              <td>last seen {when(s.lastSeenAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="buttons">
        <form method="post" action="/api/auth/sign-out">
          <button className="secondary">Sign out</button>
        </form>
        <form action={signOutEverywhere}>
          <button className="secondary">Sign out everywhere (lost phone)</button>
        </form>
      </div>
    </main>
  );
}
