import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { agentsSummary, fundingPhase, loadSettings, salesPot, setAgentDailyCap, setAgentEnabled, ukDayStart, ukMonthStart, ValidationError } from "@livearte/core";
import { getDb } from "../../lib/db";
import { ownerActor } from "../../lib/auth";
import { Nav } from "../../components/Nav";
import { gbp, label, when } from "../../components/format";

export const dynamic = "force-dynamic";

const ROLES: Record<string, string> = {
  business_development: "Finds and researches local businesses (plain code; no AI yet)",
  sales: "Writes outreach, sorts replies and answers prospects",
  crm: "Customer follow-up (not built yet)",
  strategist: "Writes each site's brief",
  builder: "Builds the site",
  qa: "Checks every build against the standard",
  delivery: "Answers customers' help requests",
};

async function toggle(formData: FormData) {
  "use server";
  const actor = await ownerActor();
  await setAgentEnabled(getDb(), String(formData.get("agent")), formData.get("enabled") === "true", actor);
  revalidatePath("/agents");
}

async function cap(formData: FormData) {
  "use server";
  const actor = await ownerActor();
  try {
    await setAgentDailyCap(getDb(), String(formData.get("agent")), Math.round(Number(formData.get("pounds")) * 100), actor);
  } catch (err) {
    if (err instanceof ValidationError) redirect(`/agents?error=${encodeURIComponent(err.message)}`);
    throw err;
  }
  revalidatePath("/agents");
}

export default async function AgentsPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  await ownerActor();
  const { error } = await searchParams;
  const db = getDb();
  const now = new Date();
  const [agents, settings, pot, phase] = await Promise.all([agentsSummary(db, ukDayStart(now), ukMonthStart(now), now), loadSettings(db), salesPot(db), fundingPhase(db)]);
  return (
    <main>
      <Nav current="/agents" />
      <p className="eyebrow">Livearte · Agents</p>
      <h1>Agents</h1>
      <p className="lede">
        Customers pay for the AI: project work spends that customer&rsquo;s share, selling spends the selling pot ({gbp(pot.remainingPence)} left), and nothing spends past{" "}
        {gbp(settings.monthlyAiCapPence)} a month. The daily caps below are extra ceilings.
      </p>
      {!phase.liveSince && (
        <p className="notice">
          Test run: Stripe is in test mode, and AI is paid from your test allowance of {gbp(phase.testAllowancePence)} (set in <a href="/settings">Settings</a>). It ends at the
          first live payment.
        </p>
      )}
      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}
      {agents.map((a) => (
        <section key={a.agent} className="card">
          <h2>
            {label(a.agent)} <span className={a.enabled ? "state up" : "state down"}>{a.enabled ? "On" : `Paused${a.pausedReason ? `: ${a.pausedReason}` : ""}`}</span>
          </h2>
          <p className="muted">
            {ROLES[a.agent]} · {a.model}
          </p>
          <p>
            Today: {a.runsToday} runs, {gbp(a.spentTodayPence)} of its {gbp(a.dailyCapPence)} cap · this month {gbp(a.spentMonthPence)} · last run {when(a.lastRunAt)}
            <br />
            Now: {a.running.length ? a.running.map(label).join(", ") : "idle"}
            {a.queued ? `, ${a.queued} waiting` : ""} · last 7 days: {a.succeeded7d} done, {a.failed7d} failed
          </p>
          {a.recentErrors.length > 0 && (
            <details>
              <summary>Recent errors</summary>
              <ul>
                {a.recentErrors.map((e) => (
                  <li key={`${e.type}${String(e.at)}`}>
                    {when(e.at)} {label(e.type)}: {e.error.slice(0, 200)}
                  </li>
                ))}
              </ul>
            </details>
          )}
          <div className="buttons">
            <form action={toggle}>
              <input type="hidden" name="agent" value={a.agent} />
              <input type="hidden" name="enabled" value={a.enabled ? "false" : "true"} />
              <button className={a.enabled ? "secondary" : undefined}>{a.enabled ? "Pause" : "Restart"}</button>
            </form>
            <form action={cap} className="inline">
              <input type="hidden" name="agent" value={a.agent} />
              <label htmlFor={`cap-${a.agent}`}>Daily cap £</label>
              <input id={`cap-${a.agent}`} name="pounds" type="number" min="0" max="100" step="0.5" defaultValue={(a.dailyCapPence / 100).toString()} />
              <button className="secondary">Save cap</button>
            </form>
          </div>
        </section>
      ))}
    </main>
  );
}
