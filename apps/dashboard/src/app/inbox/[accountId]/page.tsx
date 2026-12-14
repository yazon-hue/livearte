import { notFound, redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { schema } from "@livearte/db";
import {
  approveReply,
  conversation,
  discardReply,
  handBackThread,
  handOffThread,
  ownerReply,
  PolicyError,
  unansweredInbound,
  ValidationError,
} from "@livearte/core";
import { getDb } from "../../../lib/db";
import { ownerActor } from "../../../lib/auth";
import { Nav } from "../../../components/Nav";
import { label, when } from "../../../components/format";

export const dynamic = "force-dynamic";

async function act(formData: FormData) {
  "use server";
  const actor = await ownerActor();
  const db = getDb();
  const accountId = String(formData.get("accountId"));
  const what = String(formData.get("what"));
  try {
    if (what === "approve") await approveReply(db, String(formData.get("replyId")), { body: String(formData.get("body") ?? "") }, actor);
    else if (what === "discard") await discardReply(db, String(formData.get("replyId")), actor);
    else if (what === "take") await handOffThread(db, accountId, "you took the conversation over", actor);
    else if (what === "give") await handBackThread(db, accountId, actor);
    else if (what === "send") await ownerReply(db, String(formData.get("inboundId")), { body: String(formData.get("body") ?? "") }, actor);
  } catch (err) {
    if (err instanceof PolicyError || err instanceof ValidationError) redirect(`/inbox/${accountId}?error=${encodeURIComponent(err.message)}`);
    throw err;
  }
  revalidatePath(`/inbox/${accountId}`);
}

export default async function ThreadPage({ params, searchParams }: { params: Promise<{ accountId: string }>; searchParams: Promise<{ error?: string }> }) {
  await ownerActor();
  const { accountId } = await params;
  const { error } = await searchParams;
  if (!/^[0-9a-f-]{36}$/.test(accountId)) notFound();
  const db = getDb();
  const [account] = await db.select().from(schema.accounts).where(eq(schema.accounts.id, accountId));
  if (!account) notFound();
  const [items, open] = await Promise.all([conversation(db, accountId), unansweredInbound(db, accountId)]);
  const mine = account.threadOwner === "owner";
  return (
    <main>
      <Nav current="/inbox" />
      <p className="eyebrow">
        <a href="/inbox">Inbox</a> · {account.name}
      </p>
      <h1>{account.name}</h1>
      <p className="lede">
        {account.domain ?? ""} · {label(account.prospectStatus)} · {mine ? "You are answering this conversation." : "The agent is answering this conversation."}
      </p>
      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}
      <form action={act}>
        <input type="hidden" name="accountId" value={accountId} />
        <button name="what" value={mine ? "give" : "take"} className="secondary">
          {mine ? "Let the agent answer again" : "Take this conversation over"}
        </button>
      </form>

      <ol className="thread">
        {items.map((i) => (
          <li key={`${i.kind}${i.id}`} className={i.from === "them" ? "them" : i.kind === "draft" ? "pending" : undefined}>
            <p className="muted">
              {i.from === "them" ? "They wrote" : i.kind === "outreach" ? `Our ${i.status === "letter" ? "letter" : "email"}` : i.author === "owner" ? "You" : "The agent"} · {when(i.at)}
              {i.kind === "draft" && i.status ? ` · ${label(i.status)}` : ""}
              {i.kind === "inbound" && i.status ? ` · ${label(i.status)}` : ""}
            </p>
            {i.subject && <strong>{i.subject}</strong>}
            {i.kind === "draft" && i.status === "draft" ? (
              <form action={act} className="decide">
                <input type="hidden" name="accountId" value={accountId} />
                <input type="hidden" name="replyId" value={i.id} />
                <label htmlFor={`body-${i.id}`}>The agent&rsquo;s answer (edit it if you like)</label>
                <textarea id={`body-${i.id}`} name="body" defaultValue={i.body} />
                <div className="buttons">
                  <button name="what" value="approve">
                    Send this
                  </button>
                  <button name="what" value="discard" className="secondary">
                    Don&rsquo;t send; I&rsquo;ll answer
                  </button>
                </div>
              </form>
            ) : (
              <pre>{i.body}</pre>
            )}
            {i.note && <p className="muted">Note: {i.note}</p>}
          </li>
        ))}
      </ol>

      {mine && open && (
        <form action={act} className="decide card">
          <input type="hidden" name="accountId" value={accountId} />
          <input type="hidden" name="inboundId" value={open.id} />
          <h2>Your answer</h2>
          <p className="muted">Sent from the outreach mailbox in the same email thread, with your signature and the opt-out footer added.</p>
          <label htmlFor="answer">Message</label>
          <textarea id="answer" name="body" required />
          <div className="buttons">
            <button name="what" value="send">
              Send
            </button>
          </div>
        </form>
      )}
    </main>
  );
}
