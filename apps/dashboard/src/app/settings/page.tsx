import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import {
  fundingPhase,
  listClaims,
  listPriceBook,
  listRunningCosts,
  listSuppressions,
  loadOutreachSettings,
  loadSettings,
  PolicyError,
  RUNNING_COST_CATEGORIES,
  saveClaim,
  saveRunningCost,
  setTestAllowance,
  updatePriceBookEntry,
  ValidationError,
  writeOutreachSetting,
} from "@livearte/core";
import { getDb } from "../../lib/db";
import { ownerActor } from "../../lib/auth";
import { Nav } from "../../components/Nav";
import { gbp, label, when } from "../../components/format";

export const dynamic = "force-dynamic";

async function guarded(fn: (actor: string) => Promise<void>) {
  const actor = await ownerActor();
  try {
    await fn(actor);
  } catch (err) {
    if (err instanceof ValidationError || err instanceof PolicyError) redirect(`/settings?error=${encodeURIComponent(err.message)}`);
    throw err;
  }
  revalidatePath("/settings");
}

const pounds = (v: FormDataEntryValue | null) => Math.round(Number(String(v ?? "").replace(/[£,\s]/g, "")) * 100);

async function savePrice(formData: FormData) {
  "use server";
  await guarded((actor) =>
    updatePriceBookEntry(
      getDb(),
      String(formData.get("code")),
      { pricePence: pounds(formData.get("price")), depositBp: Math.round(Number(formData.get("deposit")) * 100), active: formData.get("active") === "on" },
      actor,
    ),
  );
}

async function claim(formData: FormData) {
  "use server";
  await guarded((actor) => saveClaim(getDb(), String(formData.get("id")).trim(), { text: String(formData.get("text") ?? ""), active: formData.get("active") === "on" }, actor));
}

async function cost(formData: FormData) {
  "use server";
  await guarded(async (actor) => {
    await saveRunningCost(
      getDb(),
      {
        id: String(formData.get("id") ?? "") || undefined,
        label: String(formData.get("label") ?? ""),
        category: String(formData.get("category")) as (typeof RUNNING_COST_CATEGORIES)[number],
        monthlyPence: pounds(formData.get("monthly")),
        active: formData.get("active") !== null ? formData.get("active") === "on" : true,
      },
      actor,
    );
  });
}

async function allowance(formData: FormData) {
  "use server";
  await guarded((actor) => setTestAllowance(getDb(), pounds(formData.get("pounds")), actor));
}

async function replyMode(formData: FormData) {
  "use server";
  await guarded((actor) => writeOutreachSetting(getDb(), "replyMode", formData.get("mode") === "auto" ? "auto" : "review", actor));
}

async function targets(formData: FormData) {
  "use server";
  await guarded(async (actor) => {
    const db = getDb();
    const s = await loadOutreachSettings(db);
    const km = Number(formData.get("radiusKm"));
    if (!Number.isFinite(km) || km < 5 || km > 80) throw new ValidationError("Radius must be 5–80 km", [{ path: "radiusKm", message: "5–80" }]);
    const sectors = s.sectors.map((sec) => {
      const queries = String(formData.get(`q-${sec.key}`) ?? "")
        .split(/\n|,/)
        .map((q) => q.trim().toLowerCase())
        .filter((q) => q && q.length <= 40)
        .slice(0, 20);
      return { ...sec, queries };
    });
    if (sectors.some((x) => !x.queries.length)) throw new ValidationError("Each sector needs at least one search", [{ path: "sectors", message: "add a search" }]);
    await writeOutreachSetting(db, "area", { ...s.area, radiusKm: km }, actor);
    await writeOutreachSetting(db, "sectors", sectors, actor);
  });
}

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  await ownerActor();
  const { error } = await searchParams;
  const db = getDb();
  const [prices, claims, costs, rules, outreach, suppressed, phase] = await Promise.all([
    listPriceBook(db, { includeInactive: true }),
    listClaims(db),
    listRunningCosts(db),
    loadSettings(db),
    loadOutreachSettings(db),
    listSuppressions(db, 100),
    fundingPhase(db),
  ]);
  return (
    <main>
      <Nav current="/settings" />
      <p className="eyebrow">Livearte · Settings</p>
      <h1>Settings</h1>
      <p className="lede">Only you can change these. Agents read them but can&rsquo;t write them, and every change is kept in the audit log.</p>
      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}

      <h2 className="section">Rules that don&rsquo;t change from here</h2>
      <ul>
        <li>Quotes over {gbp(rules.approvalThresholdPence)} need your approval in the Approval Centre (enforced by the database too).</li>
        <li>All AI stays within {(rules.aiRevenueShareBp / 100).toFixed(0)}% of cleared customer money, and at most {gbp(rules.monthlyAiCapPence)} a month.</li>
        <li>Each project&rsquo;s AI is capped at {(rules.projectAiShareBp / 100).toFixed(0)}% of what that customer paid (up to {gbp(rules.projectAiCeilingPence)}); selling uses {(rules.salesPotShareBp / 100).toFixed(0)}%.</li>
      </ul>

      <h2 className="section">Test run</h2>
      {phase.liveSince ? (
        <p>You&rsquo;re live since {when(phase.liveSince)}: AI is paid only from customer money. Stripe test payments are ignored.</p>
      ) : (
        <form action={allowance} className="card decide">
          <p>
            Before your first real payment, Stripe runs in test mode and no real money comes in. This allowance pays for the AI in the test run. It stops for good at the first
            live payment, and test spend never counts against real customers&rsquo; money.
          </p>
          <label htmlFor="allowance">AI allowance for the test run, £ (at most £15)</label>
          <input id="allowance" name="pounds" type="text" inputMode="decimal" defaultValue={(rules.testAllowancePence / 100).toFixed(2)} />
          <div className="buttons">
            <button>Save</button>
          </div>
        </form>
      )}

      <h2 className="section">Answers to prospects</h2>
      <form action={replyMode} className="card decide">
        <p>
          Now: <strong>{outreach.replyMode === "auto" ? "the agent sends its answers itself, in office hours" : "the agent's answers wait for your OK in the Inbox"}</strong>.
        </p>
        <div className="buttons">
          <button name="mode" value="review" className={outreach.replyMode === "review" ? "secondary" : undefined} disabled={outreach.replyMode === "review"}>
            I check every answer first
          </button>
          <button name="mode" value="auto" className={outreach.replyMode === "auto" ? "secondary" : undefined} disabled={outreach.replyMode === "auto"}>
            Let the agent send answers
          </button>
        </div>
      </form>

      <h2 className="section">Price book</h2>
      <p className="muted">Changes apply to new quotes only; quotes already sent keep their prices.</p>
      {prices.map((p) => (
        <form key={p.code} action={savePrice} className="card inline">
          <input type="hidden" name="code" value={p.code} />
          <strong>{p.name}</strong> <span className="muted">({label(p.kind)})</span>
          <label htmlFor={`price-${p.code}`}>Price £</label>
          <input id={`price-${p.code}`} name="price" type="text" inputMode="decimal" defaultValue={(p.pricePence / 100).toFixed(2)} />
          <label htmlFor={`dep-${p.code}`}>Deposit %</label>
          <input id={`dep-${p.code}`} name="deposit" type="number" min="10" max="100" defaultValue={(p.depositBp / 100).toString()} />
          <label>
            <input name="active" type="checkbox" defaultChecked={p.active} /> On sale
          </label>
          <button className="secondary">Save</button>
        </form>
      ))}

      <h2 className="section">What the agents may say about Livearte</h2>
      <p className="muted">Every claim must be true and checkable. Prices come from the price book automatically.</p>
      {claims.map((c) => (
        <form key={c.id} action={claim} className="card decide">
          <input type="hidden" name="id" value={c.id} />
          <label htmlFor={`claim-${c.id}`}>{c.id}</label>
          <input id={`claim-${c.id}`} name="text" type="text" defaultValue={c.text} />
          <div className="buttons inline">
            <label>
              <input name="active" type="checkbox" defaultChecked={c.active} /> In use
            </label>
            <button className="secondary">Save</button>
          </div>
        </form>
      ))}
      <form action={claim} className="card decide">
        <h3>Add a claim</h3>
        <label htmlFor="new-claim-id">Short name (lower case, e.g. local_support)</label>
        <input id="new-claim-id" name="id" type="text" required />
        <label htmlFor="new-claim-text">The claim, as a plain sentence</label>
        <input id="new-claim-text" name="text" type="text" required />
        <input type="hidden" name="active" value="on" />
        <div className="buttons">
          <button>Add claim</button>
        </div>
      </form>

      <h2 className="section">Running costs</h2>
      <p className="muted">What the system can&rsquo;t see for itself, so profit is real: Railway, Google Workspace, domains, the ICO fee (monthly share).</p>
      {costs.map((c) => (
        <form key={c.id} action={cost} className="card inline">
          <input type="hidden" name="id" value={c.id} />
          <input name="label" type="text" defaultValue={c.label} aria-label="Name" />
          <select name="category" defaultValue={c.category} aria-label="Category">
            {RUNNING_COST_CATEGORIES.map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
          <label htmlFor={`cost-${c.id}`}>£ a month</label>
          <input id={`cost-${c.id}`} name="monthly" type="text" inputMode="decimal" defaultValue={(c.monthlyPence / 100).toFixed(2)} />
          <label>
            <input name="active" type="checkbox" defaultChecked={c.active} /> Paying
          </label>
          <button className="secondary">Save</button>
        </form>
      ))}
      <form action={cost} className="card inline">
        <input name="label" type="text" placeholder="e.g. Railway" aria-label="Name" required />
        <select name="category" aria-label="Category" defaultValue="infrastructure">
          {RUNNING_COST_CATEGORIES.map((k) => (
            <option key={k} value={k}>
              {k}
            </option>
          ))}
        </select>
        <label htmlFor="new-cost">£ a month</label>
        <input id="new-cost" name="monthly" type="text" inputMode="decimal" required />
        <button>Add cost</button>
      </form>

      <h2 className="section">Where and who to look for</h2>
      <form action={targets} className="card decide">
        <label htmlFor="radiusKm">Distance from {outreach.area.label.split(" and ")[0]}, in km (48 km is 30 miles)</label>
        <input id="radiusKm" name="radiusKm" type="number" min="5" max="80" defaultValue={String(outreach.area.radiusKm)} />
        {outreach.sectors.map((s) => (
          <div key={s.key}>
            <label htmlFor={`q-${s.key}`}>Google Maps searches for {s.label}, one per line</label>
            <textarea id={`q-${s.key}`} name={`q-${s.key}`} defaultValue={s.queries.join("\n")} />
          </div>
        ))}
        <div className="buttons">
          <button>Save</button>
        </div>
      </form>
      <p className="muted">
        Outreach mode, the ICO number, the letter budget and the daily email cap are on the <a href="/outreach">Outreach</a> page.
      </p>

      <h2 className="section">Do-not-contact list</h2>
      <p className="muted">People and businesses who opted out, bounced or said no. Nobody on it is ever contacted. Add someone on the Outreach page.</p>
      <table>
        <tbody>
          {suppressed.map((s) => (
            <tr key={s.id}>
              <td>{label(s.type)}</td>
              <th scope="row">{s.value}</th>
              <td>{s.reason}</td>
              <td>{when(s.createdAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}
