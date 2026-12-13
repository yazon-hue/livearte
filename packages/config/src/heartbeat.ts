/**
 * Ping an external heartbeat monitor (Better Stack). If pings stop, the monitor
 * alerts the owner: this is how a dead service is noticed while nobody is watching.
 * Returns false (never throws) so a monitoring outage cannot crash a service.
 */
export async function pingHeartbeat(url: string | undefined, fetchImpl: typeof fetch = fetch): Promise<boolean> {
  if (!url) return false;
  try {
    const res = await fetchImpl(url, { method: "GET", signal: AbortSignal.timeout(10_000) });
    return res.ok;
  } catch {
    return false;
  }
}
