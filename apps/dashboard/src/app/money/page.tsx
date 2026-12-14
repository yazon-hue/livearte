import { latestReconciliation, moneySummary, projectProfit, ukMonthStart } from "@livearte/core";
import { getDb } from "../../lib/db";
import { ownerActor } from "../../lib/auth";
import { Nav } from "../../components/Nav";
import { gbp, label, when } from "../../components/format";

export const dynamic = "force-dynamic";

export default async function MoneyPage() {
  await ownerActor();
  const db = getDb();
  const now = new Date();
  const [month, allTime, projects, rec] = await Promise.all([
    moneySummary(db, { from: ukMonthStart(now), to: now }),
    moneySummary(db, { from: new Date("2026-01-01T00:00:00Z"), to: now }),
    projectProfit(db),
    latestReconciliation(db),
  ]);
  const rows = (m: typeof month): [string, number][] => [
    ["Deposits", m.byKind.deposit],
    ["Balances", m.byKind.final],
    ["Care plans", m.byKind.recurring],
    ["Cash in", m.cashInPence],
    ["AI", -m.costs.aiPence],
    ["Letters", -m.costs.lettersPence],
    ["Running costs", -m.costs.runningPence],
    ["Profit", m.profitPence],
  ];
  return (
    <main>
      <Nav current="/money" />
      <p className="eyebrow">Livearte · Money</p>
      <h1>Money</h1>
      <p className="lede">From payments recorded by Stripe&rsquo;s signed webhooks, AI runs priced at the time, letter costs from Stannp and the running costs you enter in Settings.</p>

      {rec && (
        <p className={rec.status === "ok" ? "notice" : "alert"} role="status">
          {rec.status === "ok"
            ? `Checked against Stripe ${when(rec.createdAt)}: every payment matches (${gbp(rec.stripeTotalPence)} over the 7 days checked).`
            : `Stripe and our records disagreed ${when(rec.createdAt)}: ${(rec.mismatches as { ref: string; problem: string }[]).map((m) => `${m.ref} ${label(m.problem)}`).join("; ")}.`}
        </p>
      )}
      {!rec && <p className="muted">The nightly Stripe check hasn&rsquo;t run yet (03:00, needs STRIPE_SECRET_KEY on the worker).</p>}

      <div className="stats">
        <div className="stat"><span className="value">{gbp(month.cashInPence)}</span><span className="name">In this month</span></div>
        <div className="stat"><span className="value">{gbp(month.profitPence)}</span><span className="name">Profit this month</span></div>
        <div className="stat"><span className="value">{gbp(month.outstandingPence)}</span><span className="name">Balances still to come</span></div>
        <div className="stat"><span className="value">{gbp(month.mrrPence)}</span><span className="name">Care plans a month</span></div>
      </div>
      {month.testPaymentsPence > 0 && (
        <p className="notice">Stripe test payments this month: {gbp(month.testPaymentsPence)}. Not real money, so not counted anywhere on this page.</p>
      )}
      {(month.refundedPence > 0 || month.disputedPence > 0 || month.heldPence > 0) && (
        <p className="alert">
          This month: {gbp(month.refundedPence)} refunded, {gbp(month.disputedPence)} disputed, {gbp(month.heldPence)} held because the amount didn&rsquo;t match.
        </p>
      )}

      <table>
        <thead>
          <tr>
            <th scope="col"></th>
            <th scope="col">This month</th>
            <th scope="col">Since we started</th>
          </tr>
        </thead>
        <tbody>
          {rows(month).map(([name, v], i) => (
            <tr key={name}>
              <th scope="row">{name}</th>
              <td>{gbp(v)}</td>
              <td>{gbp(rows(allTime)[i]![1])}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2 className="section">AI by agent, this month</h2>
      <table>
        <tbody>
          {Object.entries(month.costs.byAgent).length === 0 && (
            <tr>
              <td className="muted">No AI used this month.</td>
            </tr>
          )}
          {Object.entries(month.costs.byAgent).map(([agent, p]) => (
            <tr key={agent}>
              <th scope="row">{label(agent)}</th>
              <td>{gbp(p)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2 className="section">Profit by project</h2>
      {projects.length === 0 ? (
        <p className="muted">No projects yet.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th scope="col">Customer</th>
              <th scope="col">Stage</th>
              <th scope="col">Paid</th>
              <th scope="col">AI</th>
              <th scope="col">Profit</th>
            </tr>
          </thead>
          <tbody>
            {projects.map((p) => (
              <tr key={p.projectId}>
                <th scope="row">
                  <a href={`/projects/${p.projectId}`}>{p.account}</a>
                </th>
                <td>{label(p.status)}</td>
                <td>{gbp(p.paidPence)}</td>
                <td>{gbp(p.aiPence)}</td>
                <td>{gbp(p.profitPence)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </main>
  );
}
