/** Server-rendered pages for the customer portal: no script, everything escaped. */
export const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
export const gbp = (pence: number) => `£${(pence / 100).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function page(title: string, body: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>${esc(title)} · Livearte</title>
<style>
:root{--ink:#1d1b18;--muted:#5c574f;--line:#d9d4ca;--accent:#7a5a1e;--bg:#faf8f4}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:1.0625rem/1.55 system-ui,-apple-system,"Segoe UI",sans-serif}
main{max-width:40rem;margin:0 auto;padding:2rem 1.25rem 4rem}h1{font-size:1.75rem;line-height:1.2;margin:.5rem 0 1rem}h2{font-size:1.25rem;margin:2rem 0 .5rem}
.brand{font-weight:600;letter-spacing:.2em;text-transform:uppercase;font-size:.875rem;color:var(--accent)}
table{width:100%;border-collapse:collapse;margin:1rem 0}td,th{padding:.5rem .5rem .5rem 0;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}.box td:last-child{text-align:right;font-variant-numeric:tabular-nums}
.total td{font-weight:600}.note{color:var(--muted);font-size:.9375rem}ul{padding-left:1.25rem}
label{display:block;font-weight:500;margin:1rem 0 .25rem}
input[type=text],input[type=email],input[type=tel],input[type=url],input[type=date],input[type=number],input[type=file],select,textarea{width:100%;font:inherit;padding:.75rem;border:1px solid #8a8378;border-radius:.375rem;background:#fff}
textarea{min-height:7rem}fieldset{border:1px solid var(--line);border-radius:.5rem;padding:.5rem 1.25rem 1.25rem;margin:1.5rem 0;background:#fff}
legend{font-weight:600;padding:0 .5rem}.hint{display:block;color:var(--muted);font-size:.9375rem;font-weight:400}
.row{display:grid;gap:0 1rem;grid-template-columns:repeat(auto-fit,minmax(10rem,1fr))}.err{border-left:4px solid #a3261b;background:#fdf1ef;padding:1rem 1.25rem;margin:1rem 0}
.ok{border-left:4px solid #2f6b3a;background:#eff7f0;padding:1rem 1.25rem;margin:1rem 0}:focus-visible{outline:3px solid #1d4ed8;outline-offset:2px}
.check{display:flex;gap:.75rem;align-items:flex-start;margin:1rem 0}.check input{width:1.5rem;height:1.5rem;margin-top:.1rem}
button{font:inherit;font-weight:600;min-height:3rem;padding:.75rem 1.5rem;border:0;border-radius:.375rem;background:var(--accent);color:#fff;cursor:pointer}
button:hover{background:#5f4617}a{color:var(--accent)}.box{border:1px solid var(--line);border-radius:.5rem;padding:1rem 1.25rem;background:#fff}
</style></head><body><main><p class="brand">Livearte</p>${body}<footer class="note" style="margin-top:3rem">Livearte is the trading name of Vincent Reineke · <a href="/privacy">Privacy notice</a></footer></main></body></html>`;
}
