import { inboxThreads, loadOutreachSettings } from "@livearte/core";
import { getDb } from "../../lib/db";
import { ownerActor } from "../../lib/auth";
import { Nav } from "../../components/Nav";
import { label, when } from "../../components/format";

export const dynamic = "force-dynamic";

export default async function InboxPage() {
  await ownerActor();
  const db = getDb();
  const [threads, settings] = await Promise.all([inboxThreads(db), loadOutreachSettings(db)]);
  return (
    <main>
      <Nav current="/inbox" />
      <p className="eyebrow">Livearte · Inbox</p>
      <h1>Conversations with prospects</h1>
      <p className="lede">
        The Sales agent answers replies {settings.replyMode === "auto" ? "and sends its answers in office hours" : "and waits for your OK before anything is sent"}. It hands a
        conversation to you when someone asks if they&rsquo;re talking to a person, complains, wants a call or asks something it can&rsquo;t answer from the facts. Switch between checking
        first and automatic in <a href="/settings">Settings</a>.
      </p>
      {threads.length === 0 ? (
        <p className="muted">No replies yet.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th scope="col">Business</th>
              <th scope="col">Stage</th>
              <th scope="col">Answered by</th>
              <th scope="col">Last message</th>
              <th scope="col">Waiting for you</th>
            </tr>
          </thead>
          <tbody>
            {threads.map((t) => (
              <tr key={t.account.id}>
                <th scope="row">
                  <a href={`/inbox/${t.account.id}`}>{t.account.name}</a>
                </th>
                <td>{label(t.account.prospectStatus)}</td>
                <td>{t.account.threadOwner === "owner" ? "You" : "The agent"}</td>
                <td>{when(t.lastAt)}</td>
                <td>{t.draftsWaiting ? <span className="state down">{t.draftsWaiting} to check</span> : t.account.threadOwner === "owner" ? "Your turn" : "–"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </main>
  );
}
