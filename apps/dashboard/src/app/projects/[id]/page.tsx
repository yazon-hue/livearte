import { notFound, redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { cancelProject, holdProject, PolicyError, projectDetail, rerunQa, resumeProject, retryTask, TransitionError } from "@livearte/core";
import { getDb } from "../../../lib/db";
import { ownerActor } from "../../../lib/auth";
import { Nav } from "../../../components/Nav";
import { gbp, label, when } from "../../../components/format";

export const dynamic = "force-dynamic";

const RESUME_TO = ["requirements", "brief", "building", "qa", "client_review", "final_payment"] as const;

async function act(formData: FormData) {
  "use server";
  const actor = await ownerActor();
  const db = getDb();
  const id = String(formData.get("id"));
  const what = String(formData.get("what"));
  try {
    if (what === "hold") await holdProject(db, id, actor);
    else if (what === "cancel") await cancelProject(db, id, actor);
    else if (what === "qa") await rerunQa(db, id, actor);
    else if (what === "retry") await retryTask(db, String(formData.get("task")), actor);
    else if (what === "resume") {
      const to = String(formData.get("to")) as (typeof RESUME_TO)[number];
      if (!RESUME_TO.includes(to)) return;
      await resumeProject(db, id, to, actor);
    }
  } catch (err) {
    if (err instanceof PolicyError || err instanceof TransitionError) redirect(`/projects/${id}?error=${encodeURIComponent(err.message)}`);
    throw err;
  }
  revalidatePath(`/projects/${id}`);
}

export default async function ProjectPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  await ownerActor();
  const { id } = await params;
  const { error } = await searchParams;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const d = await projectDetail(getDb(), id);
  if (!d) notFound();
  const p = d.project;
  const preview = d.builds.find((b) => b.previewUrl)?.previewUrl;
  const checklist: [string, boolean][] = [
    ["Deposit paid", d.payments.some((x) => x.kind === "deposit" && x.status === "succeeded")],
    ["Details form completed", Boolean(d.requirements)],
    ["Brief written", Boolean(d.brief)],
    ["Preview built", Boolean(preview)],
    ["Passed QA", d.qa.some((q) => q.verdict === "pass")],
    ["Approved by the customer", ["final_payment", "live", "aftercare"].includes(p.status)],
    ["Balance paid", d.payments.some((x) => x.kind === "final" && x.status === "succeeded")],
    ["Live", Boolean(p.liveUrl)],
  ];
  return (
    <main>
      <Nav current="/projects" />
      <p className="eyebrow">
        <a href="/projects">Projects</a> · {d.account.name}
      </p>
      <h1>{d.account.name}</h1>
      <p className="lede">
        Stage: <strong>{label(p.status)}</strong> since {when(p.statusChangedAt)}. QA loops: {p.qaLoops}. AI spent: {gbp(d.ai.spentPence)} over {d.ai.runs} runs.
        {preview && (
          <>
            {" "}
            <a href={preview}>Preview</a>
          </>
        )}
        {p.liveUrl && (
          <>
            {" "}
            · <a href={p.liveUrl}>Live site</a>
          </>
        )}
      </p>
      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}

      {d.stopped.length > 0 && (
        <section className="card">
          <h2>Stopped work</h2>
          <p className="muted">These tried several times and gave up, usually because a service was down. Once it&rsquo;s back, try again.</p>
          <ul>
            {d.stopped.map((t) => (
              <li key={t.id}>
                <strong>{label(t.type.split(".")[1] ?? t.type)}</strong>, {when(t.updatedAt)}: {t.lastError ?? "no error recorded"}
                <form action={act} className="inline">
                  <input type="hidden" name="id" value={p.id} />
                  <input type="hidden" name="task" value={t.id} />
                  <button name="what" value="retry" className="secondary">
                    Try again
                  </button>
                </form>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="card">
        <h2>Step in</h2>
        <p className="muted">Holding a project takes it out of the agents&rsquo; hands until you send it back to a stage.</p>
        <div className="buttons">
          {p.status !== "escalated" && p.status !== "cancelled" && (
            <form action={act}>
              <input type="hidden" name="id" value={p.id} />
              <button name="what" value="hold">
                Hold for me
              </button>
            </form>
          )}
          {p.status === "escalated" && (
            <form action={act} className="inline">
              <input type="hidden" name="id" value={p.id} />
              <input type="hidden" name="what" value="resume" />
              <label htmlFor="to">Send back to</label>
              <select id="to" name="to">
                {RESUME_TO.map((s) => (
                  <option key={s} value={s}>
                    {label(s)}
                  </option>
                ))}
              </select>
              <button>Resume</button>
            </form>
          )}
          {(p.status === "escalated" || p.status === "qa") && (
            <form action={act}>
              <input type="hidden" name="id" value={p.id} />
              <button name="what" value="qa" className="secondary">
                Re-run QA
              </button>
            </form>
          )}
          {p.status !== "cancelled" && p.status !== "live" && p.status !== "aftercare" && (
            <form action={act}>
              <input type="hidden" name="id" value={p.id} />
              <button name="what" value="cancel" className="secondary">
                Cancel project
              </button>
            </form>
          )}
        </div>
        <p className="muted">Refunds are made in Stripe; the payment record updates from Stripe&rsquo;s webhook.</p>
      </section>

      <h2 className="section">Checklist</h2>
      <ul>
        {checklist.map(([name, ok]) => (
          <li key={name}>
            <span className={ok ? "state up" : "state down"}>{ok ? "Done" : "Not yet"}</span> {name}
          </li>
        ))}
      </ul>

      <h2 className="section">Quotes and payments</h2>
      <table>
        <tbody>
          {d.quotes.map((q) => (
            <tr key={q.id}>
              <th scope="row">Quote {q.packageCode ?? ""}</th>
              <td>{gbp(q.valuePence)}</td>
              <td>{label(q.status)}</td>
              <td>{when(q.acceptedAt ?? q.sentAt ?? q.createdAt)}</td>
            </tr>
          ))}
          {d.payments.map((x) => (
            <tr key={x.id}>
              <th scope="row">{label(x.kind)} payment</th>
              <td>{gbp(x.amountPence)}</td>
              <td>{x.status}</td>
              <td>{when(x.createdAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2 className="section">Builds and QA</h2>
      <table>
        <thead>
          <tr>
            <th scope="col">Attempt</th>
            <th scope="col">Status</th>
            <th scope="col">QA</th>
            <th scope="col">When</th>
          </tr>
        </thead>
        <tbody>
          {d.builds.map((b) => {
            const q = d.qa.find((x) => x.buildId === b.id);
            return (
              <tr key={b.id}>
                <th scope="row">{b.previewUrl ? <a href={b.previewUrl}>#{b.attempt}</a> : `#${b.attempt}`}</th>
                <td>{b.status}{b.error ? `: ${b.error.slice(0, 120)}` : ""}</td>
                <td>{q ? `${q.verdict}, ${q.blockers} blockers, ${q.standardFailures} standard failures` : "–"}</td>
                <td>{when(b.createdAt)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>

      {d.revisions.length > 0 && (
        <>
          <h2 className="section">Change requests</h2>
          <table>
            <tbody>
              {d.revisions.map((r) => (
                <tr key={r.id}>
                  <td>{when(r.createdAt)}</td>
                  <td>{r.kind === "care_change" ? "care plan change" : `round ${r.round ?? "–"}`}</td>
                  <td>{label(r.status)}</td>
                  <td>{r.changes.slice(0, 200)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      {d.tickets.length > 0 && (
        <>
          <h2 className="section">Help requests</h2>
          <table>
            <tbody>
              {d.tickets.map((t) => (
                <tr key={t.id}>
                  <td>{when(t.createdAt)}</td>
                  <th scope="row">{t.subject}</th>
                  <td>{t.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      {d.brief && (
        <details className="card">
          <summary>Brief (version {d.brief.version})</summary>
          <pre className="body">{JSON.stringify(d.brief.data, null, 2)}</pre>
        </details>
      )}

      <h2 className="section">History</h2>
      <table>
        <tbody>
          {d.history.map((h) => (
            <tr key={h.id}>
              <td>{when(h.at)}</td>
              <td>{h.actor}</td>
              <td>{label(h.action)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}
