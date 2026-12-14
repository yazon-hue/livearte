export const dynamic = "force-dynamic";

/** The emailed link lands here; the button (a POST) uses it, so mail scanners can't. */
export default async function LinkPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  return (
    <main className="narrow">
      <p className="eyebrow">Livearte</p>
      <h1>Sign in</h1>
      <form method="post" action="/api/auth/link" className="card">
        <input type="hidden" name="token" value={token ?? ""} />
        <p>Continue to the dashboard on this device.</p>
        <button>Sign in</button>
      </form>
    </main>
  );
}
