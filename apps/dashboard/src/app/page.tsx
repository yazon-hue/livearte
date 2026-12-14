import { desc } from "drizzle-orm";
import { schema } from "@livearte/db";
import { moneySummary, salesPot, todaySummary, ukMonthStart } from "@livearte/core";
import { getDb } from "../lib/db";
import { ownerActor } from "../lib/auth";
import { Nav } from "../components/Nav";
import { gbp, label, when } from "../components/format";

export const dynamic = "force-dynamic";

/** The morning view: what happened in the last 24 hours and what needs you, at the top. */
export default async function TodayPage() {
  await ownerActor();
  const db = getDb();
  const now = new Date();
  const [t, month, pot, recent] = await Promise.all([
    todaySummary(db, new Date(now.getTime() - 86_400_000), now),
    moneySummary(db, { from: ukMonthStart(now), to: now }),
    salesPot(db),
    db.select().from(schema.auditLog).orderBy(desc(schema.auditLog.at)).limit(15),
  ]);
  const n = t.needsYou;
  const items: [number, string, string][] = [
    [n.approvals, n.approvals === 1 ? "quote over £1,000 to approve" : "quotes over £1,000 to approve", "/approvals"],
    [n.answersToApprove, n.answersToApprove === 1 ? "answer to a prospect to check" : "answers to prospects to check", "/inbox"],
    [n.draftsToReview, n.draftsToReview === 1 ? "outreach draft to judge" : "outreach drafts to judge", "/outreach"],
    [n.alerts.length, n.alerts.length === 1 ? "open alert" : "open alerts", "/approvals"],
  ];
  const waiting = items.filter(([count]) => count > 0);
  return (
    <main>
      <Nav current="/" />
      <p className="eyebrow">Livearte · Today</p>
      <h1>The last 24 hours</h1>

      <section className={waiting.length ? "needs" : "needs clear"} aria-labelledby="needs-h">
        <h2 id="needs-h">{waiting.length ? "Needs you" : "Nothing needs you"}</h2>
        {waiting.length > 0 && (
          <ul>
            {waiting.map(([count, text, href]) => (
              <li key={text}>
                <a href={href}>
                  {count} {text}
                </a>
              </li>
            ))}
          </ul>
        )}
        {n.alerts.slice(0, 5).map((a) => (
          <p key={a.summary} className="muted">
            {when(a.createdAt)}: {a.summary}
          </p>
        ))}
      </section>

      <div className="stats">
        <div className="stat"><span className="value">{gbp(t.cashInPence)}</span><span className="name">Cash in</span></div>
        <div className="stat"><span className="value">{t.deals}</span><span className="name">New deals{t.deals ? ` (${gbp(t.dealsValuePence)})` : ""}</span></div>
        <div className="stat"><span className="value">{t.sitesLive}</span><span className="name">Sites gone live</span></div>
        <div className="stat"><span className="value">{t.newProspects}</span><span className="name">Businesses found ({t.qualified} worth contacting)</span></div>
        <div className="stat"><span className="value">{t.outreachSent.emails + t.outreachSent.letters}</span><span className="name">Sent ({t.outreachSent.emails} emails, {t.outreachSent.letters} letters)</span></div>
        <div className="stat"><span className="value">{t.replies}</span><span className="name">Replies ({t.interested} interested)</span></div>
        <div className="stat"><span className="value">{t.quotesSent}</span><span className="name">Quotes sent</span></div>
        <div className="stat"><span className="value">{gbp(t.aiSpendPence)}</span><span className="name">AI spend</span></div>
      </div>

      <h2 className="section">This month</h2>
      <p>
        {gbp(month.cashInPence)} in, {gbp(month.costs.aiPence + month.costs.lettersPence + month.costs.runningPence)} costs, <strong>{gbp(month.profitPence)} profit</strong>. Care plans bring in{" "}
        {gbp(month.mrrPence)} a month. The selling pot has {gbp(pot.remainingPence)} left. <a href="/money">Money in detail</a>
      </p>

      <h2 className="section">Latest activity</h2>
      <table>
        <tbody>
          {recent.map((r) => (
            <tr key={r.id}>
              <td>{when(r.at)}</td>
              <td>{r.actor}</td>
              <td>{label(r.action)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}
