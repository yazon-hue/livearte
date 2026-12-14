import { listHeartbeats } from "@livearte/db";
import { getDb } from "../lib/db";

export const dynamic = "force-dynamic";

const STALE_AFTER_MS = 3 * 60_000;

function ago(date: Date): string {
  const s = Math.round((Date.now() - date.getTime()) / 1000);
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  return `${Math.round(s / 3600)} h ago`;
}

export default async function SystemPage() {
  let rows: Awaited<ReturnType<typeof listHeartbeats>> = [];
  let dbError = false;
  try {
    rows = await listHeartbeats(getDb());
  } catch {
    dbError = true;
  }

  return (
    <main>
      <header>
        <p className="eyebrow">Livearte</p>
        <h1>System status</h1>
        <p className="lede">
          Services report in every minute. Anything silent for more than three minutes is marked down, and Better Stack
          alerts your phone.
        </p>
      </header>

      {dbError ? (
        <p className="alert">The database isn&rsquo;t answering. Check the Postgres service in Railway.</p>
      ) : rows.length === 0 ? (
        <p className="muted">No service has reported yet.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th scope="col">Service</th>
              <th scope="col">State</th>
              <th scope="col">Last seen</th>
              <th scope="col">Running since</th>
              <th scope="col">Version</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const up = Date.now() - r.lastSeenAt.getTime() < STALE_AFTER_MS;
              return (
                <tr key={r.service}>
                  <th scope="row">{r.service}</th>
                  <td>
                    <span className={up ? "state up" : "state down"}>{up ? "Running" : "Silent"}</span>
                  </td>
                  <td>{ago(r.lastSeenAt)}</td>
                  <td>{r.startedAt.toLocaleString("en-GB", { timeZone: "Europe/London" })}</td>
                  <td>
                    <code>{r.version}</code>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      <p>
        <a href="/approvals">Approval Centre and alerts</a> · <a href="/outreach">Outreach</a>
      </p>
      <footer className="muted">Pipeline, projects and agent views arrive with later milestones.</footer>
    </main>
  );
}
