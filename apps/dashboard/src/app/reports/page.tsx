import { listReports, unitEconomics, ukMonthStart } from "@livearte/core";
import { getDb } from "../../lib/db";
import { ownerActor } from "../../lib/auth";
import { Nav } from "../../components/Nav";
import { day, gbp, pct } from "../../components/format";

export const dynamic = "force-dynamic";

export default async function ReportsPage() {
  await ownerActor();
  const db = getDb();
  const now = new Date();
  const [weekly, daily, month, quarter] = await Promise.all([
    listReports(db, "weekly", 12),
    listReports(db, "daily", 14),
    unitEconomics(db, { from: ukMonthStart(now), to: now }),
    unitEconomics(db, { from: new Date(now.getTime() - 90 * 86_400_000), to: now }),
  ]);
  const opt = (p: number | null) => (p === null ? "–" : gbp(p));
  return (
    <main>
      <Nav current="/reports" />
      <p className="eyebrow">Livearte · Reports</p>
      <h1>Reports</h1>

      <h2 className="section">Unit economics</h2>
      <table>
        <thead>
          <tr>
            <th scope="col"></th>
            <th scope="col">This month</th>
            <th scope="col">Last 90 days</th>
          </tr>
        </thead>
        <tbody>
          <tr><th scope="row">Spent on selling (AI and letters)</th><td>{gbp(month.sellingCostPence)}</td><td>{gbp(quarter.sellingCostPence)}</td></tr>
          <tr><th scope="row">Qualified leads</th><td>{month.qualifiedLeads}</td><td>{quarter.qualifiedLeads}</td></tr>
          <tr><th scope="row">Cost per lead</th><td>{opt(month.costPerLeadPence)}</td><td>{opt(quarter.costPerLeadPence)}</td></tr>
          <tr><th scope="row">New customers</th><td>{month.newCustomers}</td><td>{quarter.newCustomers}</td></tr>
          <tr><th scope="row">Cost per customer</th><td>{opt(month.costPerCustomerPence)}</td><td>{opt(quarter.costPerCustomerPence)}</td></tr>
          <tr><th scope="row">Average project value</th><td>{opt(month.averageProjectValuePence)}</td><td>{opt(quarter.averageProjectValuePence)}</td></tr>
          <tr><th scope="row">Care plans still active</th><td colSpan={2}>{quarter.carePlans.active} of {quarter.carePlans.started} ({pct(quarter.carePlans.retentionBp)})</td></tr>
        </tbody>
      </table>

      <h2 className="section">Weekly insights</h2>
      {weekly.length === 0 && <p className="muted">The first one arrives on Monday at 07:35.</p>}
      {weekly.map((r) => (
        <details key={r.id} className="card" open={r === weekly[0]}>
          <summary>Week of {day(r.periodStart)}</summary>
          <pre className="body">{r.text}</pre>
        </details>
      ))}

      <h2 className="section">Morning reports</h2>
      {daily.length === 0 && <p className="muted">The first one arrives at 07:30 tomorrow.</p>}
      {daily.map((r) => (
        <details key={r.id} className="card">
          <summary>{day(r.periodStart)}</summary>
          <pre className="body">{r.text}</pre>
        </details>
      ))}
    </main>
  );
}
