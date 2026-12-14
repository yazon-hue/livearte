import { projectsOverview } from "@livearte/core";
import { getDb } from "../../lib/db";
import { ownerActor } from "../../lib/auth";
import { Nav } from "../../components/Nav";
import { gbp, label, when } from "../../components/format";

export const dynamic = "force-dynamic";

export default async function ProjectsPage() {
  await ownerActor();
  const projects = await projectsOverview(getDb());
  const open = projects.filter((p) => !["live", "aftercare", "cancelled"].includes(p.status));
  const done = projects.filter((p) => ["live", "aftercare", "cancelled"].includes(p.status));
  const table = (rows: typeof projects) => (
    <table>
      <thead>
        <tr>
          <th scope="col">Customer</th>
          <th scope="col">Stage</th>
          <th scope="col">Since</th>
          <th scope="col">Last QA</th>
          <th scope="col">Paid</th>
          <th scope="col">AI</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((p) => (
          <tr key={p.id}>
            <th scope="row">
              <a href={`/projects/${p.id}`}>{p.account}</a>
            </th>
            <td>
              <span className={p.status === "escalated" ? "state down" : undefined}>{label(p.status)}</span>
            </td>
            <td>{when(p.statusChangedAt)}</td>
            <td>{p.lastQa ? `${p.lastQa.verdict} (${p.lastQa.blockers} blockers)` : "–"}</td>
            <td>{gbp(p.paidPence)}</td>
            <td>{gbp(p.aiPence)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
  return (
    <main>
      <Nav current="/projects" />
      <p className="eyebrow">Livearte · Projects</p>
      <h1>Projects</h1>
      <h2 className="section">In progress ({open.length})</h2>
      {open.length ? table(open) : <p className="muted">No projects in progress.</p>}
      <h2 className="section">Live and closed ({done.length})</h2>
      {done.length ? table(done) : <p className="muted">None yet.</p>}
    </main>
  );
}
