import { pipelineSummary, OPENING_LABELS, type FunnelRow } from "@livearte/core";
import { getDb } from "../../lib/db";
import { ownerActor } from "../../lib/auth";
import { Nav } from "../../components/Nav";
import { pct } from "../../components/format";

export const dynamic = "force-dynamic";

const COLUMNS: [string, string, string[]][] = [
  ["Found", "Being researched", ["discovered"]],
  ["To contact", "Qualified, waiting for a draft or a send slot", ["qualified"]],
  ["Contacted", "First message sent, follow-ups running", ["contacted", "follow_up_1", "follow_up_2"]],
  ["Talking", "Replied; the agent or you are answering", ["replied", "interested"]],
  ["Won", "Became customers", ["converted"]],
  ["Closed", "No reply, not interested, opted out or bounced", ["closed_no_reply", "closed_not_interested", "opted_out", "bounced", "disqualified"]],
];

function FunnelTable({ caption, rows, name }: { caption: string; rows: FunnelRow[]; name: (k: string) => string }) {
  return (
    <table>
      <caption className="visually-hidden">{caption}</caption>
      <thead>
        <tr>
          <th scope="col">{caption}</th>
          <th scope="col">Contacted</th>
          <th scope="col">Replied</th>
          <th scope="col">Interested</th>
          <th scope="col">Customers</th>
          <th scope="col">Reply rate</th>
          <th scope="col">Conversion</th>
        </tr>
      </thead>
      <tbody>
        {rows.length === 0 && (
          <tr>
            <td colSpan={7} className="muted">
              Nothing sent yet.
            </td>
          </tr>
        )}
        {rows.map((r) => (
          <tr key={r.key}>
            <th scope="row">{name(r.key)}</th>
            <td>{r.contacted}</td>
            <td>{r.replied}</td>
            <td>{r.interested}</td>
            <td>{r.converted}</td>
            <td>{pct(r.replyRateBp)}</td>
            <td>{pct(r.conversionBp)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default async function PipelinePage() {
  await ownerActor();
  const p = await pipelineSummary(getDb());
  return (
    <main>
      <Nav current="/pipeline" />
      <p className="eyebrow">Livearte · Pipeline</p>
      <h1>Pipeline</h1>
      <p className="lede">Every business the system has found, by stage. Rates show once at least 10 have been contacted in a group.</p>
      <div className="columns">
        {COLUMNS.map(([title, hint, statuses]) => (
          <section key={title} className="column" aria-label={title}>
            <h3>{title}</h3>
            <span className="count">{statuses.reduce((s, k) => s + (p.counts[k] ?? 0), 0)}</span>
            <p className="muted">{hint}</p>
          </section>
        ))}
      </div>
      <h2 className="section">By sector</h2>
      <FunnelTable caption="Sector" rows={p.bySector} name={(k) => (k === "trades" ? "Trades" : k === "retail" ? "Shops and salons" : k)} />
      <h2 className="section">By what the first message opened with</h2>
      <FunnelTable caption="Opening" rows={p.byOpening} name={(k) => OPENING_LABELS[k] ?? k} />
      <h2 className="section">By channel</h2>
      <FunnelTable caption="Channel" rows={p.byChannel} name={(k) => (k === "email" ? "Email" : "Letter")} />
      <p className="muted">
        Overall: {p.overall.contacted} contacted, reply rate {pct(p.overall.replyRateBp)}, {p.overall.converted} customers.
      </p>
    </main>
  );
}
