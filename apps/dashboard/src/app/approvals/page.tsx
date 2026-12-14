import { desc, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { schema } from "@livearte/db";
import { allowExtraRound, decideApproval, resolveEscalation } from "@livearte/core";
import { getDb } from "../../lib/db";
import { ownerActor } from "../../lib/auth";
import { Nav } from "../../components/Nav";

export const dynamic = "force-dynamic";

const gbp = (p: number) => `£${(p / 100).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const when = (d: Date) => d.toLocaleString("en-GB", { timeZone: "Europe/London", dateStyle: "medium", timeStyle: "short" });

type Pack = {
  customer?: string;
  package?: { name?: string; inclusions?: string[]; maxPages?: number; revisionRounds?: number | null };
  totals?: { oneOffPence?: number; depositPence?: number; balancePence?: number };
  notes?: string | null;
  estimatedAiCostPence?: number;
};

/** Your decision. Only this page can approve: no agent has a tool that does. */
async function decide(formData: FormData) {
  "use server";
  await ownerActor();
  const id = String(formData.get("id"));
  const approve = formData.get("decision") === "approve";
  const note = String(formData.get("note") ?? "").trim() || undefined;
  await decideApproval(getDb(), id, { approve, note }, "owner:dashboard");
  revalidatePath("/approvals");
}

async function resolve(formData: FormData) {
  "use server";
  await ownerActor();
  await resolveEscalation(getDb(), String(formData.get("dedupeKey")));
  revalidatePath("/approvals");
}

/** Past the revision allowance: build the held request as one extra round (goodwill, or once a variation is paid). */
async function extraRound(formData: FormData) {
  "use server";
  await ownerActor();
  const dedupeKey = String(formData.get("dedupeKey"));
  const revisionId = dedupeKey.replace(/^revision_limit:/, "");
  await allowExtraRound(getDb(), revisionId, "owner:dashboard");
  await resolveEscalation(getDb(), dedupeKey);
  revalidatePath("/approvals");
}

export default async function ApprovalCentre() {
  await ownerActor();
  const db = getDb();
  const pending = await db
    .select({ a: schema.approvalRequests, account: schema.accounts })
    .from(schema.approvalRequests)
    .innerJoin(schema.engagements, eq(schema.engagements.id, schema.approvalRequests.engagementId))
    .innerJoin(schema.accounts, eq(schema.accounts.id, schema.engagements.accountId))
    .where(eq(schema.approvalRequests.status, "pending"))
    .orderBy(schema.approvalRequests.expiresAt);
  const decided = await db
    .select({ a: schema.approvalRequests, account: schema.accounts })
    .from(schema.approvalRequests)
    .innerJoin(schema.engagements, eq(schema.engagements.id, schema.approvalRequests.engagementId))
    .innerJoin(schema.accounts, eq(schema.accounts.id, schema.engagements.accountId))
    .where(inArray(schema.approvalRequests.status, ["approved", "rejected", "expired"]))
    .orderBy(desc(schema.approvalRequests.createdAt))
    .limit(10);
  const open = await db.select().from(schema.escalations).where(eq(schema.escalations.status, "open")).orderBy(desc(schema.escalations.createdAt)).limit(50);

  return (
    <main>
      <Nav current="/approvals" />
      <header>
        <p className="eyebrow">
          <a href="/">Livearte</a> · Approval Centre
        </p>
        <h1>Needs your decision</h1>
        <p className="lede">
          Anything over £1,000, or below the discount floor, waits here. Nothing is sent to the customer until you approve. Undecided requests lapse
          and the customer is told politely; they are never approved by default.
        </p>
      </header>

      {pending.length === 0 ? (
        <p className="muted">Nothing waiting for approval.</p>
      ) : (
        pending.map(({ a, account }) => {
          const pack = a.pack as Pack;
          return (
            <section key={a.id} className="card">
              <h2>
                {account.name}: {gbp(a.requestedValuePence)}
              </h2>
              <p className="muted">
                {a.reason} · Requested by {a.requestedBy} · Lapses {when(a.expiresAt)}
              </p>
              {pack.package?.name && (
                <p>
                  <strong>{pack.package.name}</strong>
                  {pack.package.maxPages ? `, up to ${pack.package.maxPages} pages` : ""}
                  {pack.package.revisionRounds === null ? ", unlimited revisions" : pack.package.revisionRounds ? `, ${pack.package.revisionRounds} revision rounds` : ""}
                </p>
              )}
              {pack.totals && (
                <p>
                  Deposit {gbp(pack.totals.depositPence ?? 0)}, balance {gbp(pack.totals.balancePence ?? 0)}
                  {pack.estimatedAiCostPence !== undefined ? ` · AI cost cap for this job ${gbp(pack.estimatedAiCostPence)}` : ""}
                </p>
              )}
              {pack.notes && <p>Notes: {pack.notes}</p>}
              <form action={decide} className="decide">
                <input type="hidden" name="id" value={a.id} />
                <label htmlFor={`note-${a.id}`}>Note (optional, kept in the audit log)</label>
                <input id={`note-${a.id}`} name="note" type="text" />
                <div className="buttons">
                  <button name="decision" value="approve">
                    Approve and send the quote
                  </button>
                  <button name="decision" value="reject" className="secondary">
                    Decline
                  </button>
                </div>
              </form>
            </section>
          );
        })
      )}

      <h2 className="section">Alerts</h2>
      {open.length === 0 ? (
        <p className="muted">No open alerts.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th scope="col">Raised</th>
              <th scope="col">What happened</th>
              <th scope="col">
                <span className="visually-hidden">Action</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {open.map((e) => (
              <tr key={e.id}>
                <td>{when(e.createdAt)}</td>
                <td>{e.summary}</td>
                <td>
                  {e.kind === "revision_limit" && (
                    <form action={extraRound}>
                      <input type="hidden" name="dedupeKey" value={e.dedupeKey} />
                      <button>Allow one more round</button>
                    </form>
                  )}
                  <form action={resolve}>
                    <input type="hidden" name="dedupeKey" value={e.dedupeKey} />
                    <button className="secondary">Mark resolved</button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {decided.length > 0 && (
        <>
          <h2 className="section">Recent decisions</h2>
          <table>
            <tbody>
              {decided.map(({ a, account }) => (
                <tr key={a.id}>
                  <th scope="row">{account.name}</th>
                  <td>{gbp(a.requestedValuePence)}</td>
                  <td>{a.status}</td>
                  <td>{a.decidedAt ? when(a.decidedAt) : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </main>
  );
}
