import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  outreachOverview,
  outreachReadiness,
  pipelineCounts,
  PolicyError,
  reviewShadowDraft,
  salesPot,
  sendingAllowance,
  setOutreachMode,
  suppress,
  writeOutreachSetting,
  UNNAMED_LISTING,
} from "@livearte/core";
import { getDb } from "../../lib/db";
import { ownerActor } from "../../lib/auth";
import { Nav } from "../../components/Nav";

export const dynamic = "force-dynamic";

const gbp = (p: number) => `£${(p / 100).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const when = (d: Date) => d.toLocaleString("en-GB", { timeZone: "Europe/London", dateStyle: "medium", timeStyle: "short" });
const ACTOR = "owner:dashboard";

/** Your switch. Live sending only starts once the shadow period has shown the drafts are good. */
async function changeMode(formData: FormData) {
  "use server";
  await ownerActor();
  const mode = String(formData.get("mode"));
  if (mode !== "off" && mode !== "shadow" && mode !== "live") return;
  try {
    await setOutreachMode(getDb(), mode, ACTOR);
  } catch (err) {
    if (err instanceof PolicyError) redirect(`/outreach?error=${encodeURIComponent(err.message)}`);
    throw err;
  }
  revalidatePath("/outreach");
}

async function review(formData: FormData) {
  "use server";
  await ownerActor();
  const verdict = formData.get("verdict") === "good" ? "good" : "bad";
  const note = String(formData.get("note") ?? "").trim() || undefined;
  await reviewShadowDraft(getDb(), String(formData.get("id")), verdict, note, ACTOR);
  revalidatePath("/outreach");
}

async function saveSettings(formData: FormData) {
  "use server";
  await ownerActor();
  const db = getDb();
  const ico = String(formData.get("ico") ?? "").trim();
  if (ico && !/^[A-Z]{1,2}\d{6,8}$|^\d{8}$/i.test(ico)) redirect("/outreach?error=That+doesn't+look+like+an+ICO+registration+number+(for+example+ZB123456)");
  await writeOutreachSetting(db, "icoRegistration", ico ? ico.toUpperCase() : null, ACTOR);
  const pounds = Number(formData.get("lettersPounds") ?? 0);
  if (Number.isFinite(pounds) && pounds >= 0 && pounds <= 500) await writeOutreachSetting(db, "lettersMonthlyCapPence", Math.round(pounds * 100), ACTOR);
  const perDay = Number(formData.get("maxEmailsPerDay") ?? 25);
  if (Number.isInteger(perDay) && perDay >= 0 && perDay <= 50) await writeOutreachSetting(db, "maxEmailsPerDay", perDay, ACTOR);
  revalidatePath("/outreach");
}

/** Someone asked you directly (phone, in person) not to be contacted. */
async function manualOptOut(formData: FormData) {
  "use server";
  await ownerActor();
  const value = String(formData.get("value") ?? "").trim();
  if (!value) return;
  const type = value.includes("@") ? "email" : "domain";
  await suppress(getDb(), { type, value, reason: "Asked the owner not to be contacted", source: "owner" }, ACTOR);
  revalidatePath("/outreach");
}

const STAGES: [string, string][] = [
  ["discovered", "Found"],
  ["qualified", "Worth contacting"],
  ["disqualified", "Not a fit"],
  ["contacted", "Contacted"],
  ["follow_up_1", "Followed up once"],
  ["follow_up_2", "Followed up twice"],
  ["replied", "Replied"],
  ["interested", "Interested"],
  ["converted", "Became customers"],
  ["closed_no_reply", "No reply"],
  ["closed_not_interested", "Not interested"],
  ["opted_out", "Opted out"],
  ["bounced", "Bounced"],
];

export default async function OutreachPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  await ownerActor();
  const { error } = await searchParams;
  const db = getDb();
  const [{ settings, shadow, replies }, readiness, counts, pot, allowance] = await Promise.all([
    outreachOverview(db),
    outreachReadiness(db),
    pipelineCounts(db),
    salesPot(db),
    sendingAllowance(db),
  ]);

  return (
    <main>
      <Nav current="/outreach" />
      <header>
        <p className="eyebrow">
          <a href="/">Livearte</a> · Outreach
        </p>
        <h1>Finding customers</h1>
        <p className="lede">
          Every morning the system finds local {settings.sectors.map((s) => s.label).join(" and ")} around {settings.area.label.split(" and ")[0]}, checks
          their websites, and decides who it may contact: email only to registered companies, letters to everyone else. In shadow mode the drafts come
          here for you to judge and nothing is sent.
        </p>
      </header>

      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}

      <section className="card">
        <h2>
          Mode: {settings.mode === "live" ? "live sending" : settings.mode === "shadow" ? "shadow (drafts only, nothing sent)" : "off"}
        </h2>
        <ul>
          {readiness.checks.map((c) => (
            <li key={c.label}>
              <span className={c.ok ? "state up" : "state down"}>{c.ok ? "Done" : "Not yet"}</span> {c.label} ({c.detail})
            </li>
          ))}
        </ul>
        <p className="muted">
          Selling is paid from {gbp(pot.capPence)} set aside from customer payments: {gbp(pot.spentPence)} spent, {gbp(pot.remainingPence)} left.
          {settings.mode === "live" ? ` Can send now: ${allowance.emails} emails today, ${allowance.letters} letters.` : ""}
          {allowance.reason && settings.mode === "live" ? ` ${allowance.reason}.` : ""}
        </p>
        <form action={changeMode} className="buttons">
          {settings.mode !== "live" && (
            <button name="mode" value="live" disabled={!readiness.ready}>
              Start live sending
            </button>
          )}
          {settings.mode !== "shadow" && (
            <button name="mode" value="shadow" className="secondary">
              Back to shadow mode
            </button>
          )}
          {settings.mode !== "off" && (
            <button name="mode" value="off" className="secondary">
              Turn outreach off
            </button>
          )}
        </form>
      </section>

      <h2 className="section">Pipeline</h2>
      <table>
        <tbody>
          {STAGES.map(([key, label]) => (
            <tr key={key}>
              <th scope="row">{label}</th>
              <td>{counts[key] ?? 0}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2 className="section">Drafts to judge</h2>
      <p className="muted">
        Would you send this, word for word? Mark at least {20} and live sending unlocks once 9 in 10 of the latest are good and two weeks have passed.
      </p>
      {shadow.length === 0 && <p className="muted">No drafts yet. Drafting starts once there is money in the selling pot (after the first sale).</p>}
      {shadow.map(({ m, account }) => (
        <section key={m.id} className="card">
          <h3>
            {account.name === UNNAMED_LISTING ? "Business without a website" : account.name}
            {account.domain ? ` (${account.domain})` : ""}: {m.channel === "letter" ? "letter" : m.step === 0 ? "first email" : `follow-up ${m.step}`}
          </h3>
          <p className="muted">
            {when(m.createdAt)} · score {account.leadScore ?? "?"} · {(account.leadReasons as string[] | null)?.join("; ")}
          </p>
          {m.status === "blocked" && <p className="alert">Stopped by the rules: {m.error}</p>}
          {m.subject && (
            <p>
              <strong>Subject:</strong> {m.subject}
            </p>
          )}
          <pre style={{ whiteSpace: "pre-wrap", font: "inherit", background: "#faf8f4", padding: "1rem" }}>{m.body}</pre>
          {m.review ? (
            <p className="muted">
              You marked this {m.review === "good" ? "good to send" : "not good enough"}
              {m.reviewNote ? `: ${m.reviewNote}` : ""}
            </p>
          ) : (
            <form action={review} className="decide">
              <input type="hidden" name="id" value={m.id} />
              <label htmlFor={`note-${m.id}`}>What would you change? (optional)</label>
              <input id={`note-${m.id}`} name="note" type="text" />
              <div className="buttons">
                <button name="verdict" value="good">
                  I&rsquo;d send this
                </button>
                <button name="verdict" value="bad" className="secondary">
                  Not good enough
                </button>
              </div>
            </form>
          )}
        </section>
      ))}

      <h2 className="section">Replies</h2>
      {replies.length === 0 ? (
        <p className="muted">No replies yet.</p>
      ) : (
        <table>
          <tbody>
            {replies.map(({ r, account }) => (
              <tr key={r.id}>
                <td>{when(r.receivedAt)}</td>
                <th scope="row">{account?.name ?? r.fromEmail}</th>
                <td>{r.classification ?? "being read"}</td>
                <td>{r.subject}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <h2 className="section">Your settings</h2>
      <form action={saveSettings} className="decide card">
        <label htmlFor="ico">ICO registration number (needed before live sending; ico.org.uk, £52 a year)</label>
        <input id="ico" name="ico" type="text" defaultValue={settings.icoRegistration ?? ""} />
        <label htmlFor="lettersPounds">Monthly budget for letters to sole traders, in pounds (0 = no letters)</label>
        <input id="lettersPounds" name="lettersPounds" type="text" inputMode="decimal" defaultValue={(settings.lettersMonthlyCapPence / 100).toString()} />
        <label htmlFor="maxEmailsPerDay">Most emails a day once the mailbox is warmed up (the first weeks start at 5)</label>
        <input id="maxEmailsPerDay" name="maxEmailsPerDay" type="text" inputMode="numeric" defaultValue={String(settings.maxEmailsPerDay)} />
        <div className="buttons">
          <button>Save settings</button>
        </div>
      </form>

      <h2 className="section">Someone asked you not to contact them</h2>
      <form action={manualOptOut} className="decide card">
        <label htmlFor="value">Their email address or website (for example smithplumbing.co.uk)</label>
        <input id="value" name="value" type="text" required />
        <div className="buttons">
          <button>Never contact them</button>
        </div>
      </form>
    </main>
  );
}
