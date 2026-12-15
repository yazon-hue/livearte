/** Server-rendered pages for the customer portal: no script, everything escaped. */
export const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
export const gbp = (pence: number) => `£${(pence / 100).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function page(title: string, body: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>${esc(title)} · Livearte</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,400;0,500;1,400&family=Cormorant+SC:wght@500&family=Jost:wght@300;400;500&display=swap">
<style>
:root{--ink:#0f0e0c;--panel:#171512;--cream:#EDE6D6;--body:#d9d1c0;--gold:#C9A45C;--gold2:#E9CF8E;--muted:#a39c8f;--line:#2f2b25;--field:#4a443a}
*{box-sizing:border-box}body{margin:0;background:var(--ink);color:var(--body);font:300 1.0625rem/1.6 Jost,system-ui,sans-serif}
main{max-width:46rem;margin:0 auto;padding:1.5rem 1.25rem 4rem}
h1,h2,legend{font-variant-numeric:lining-nums}h1,h2{font-family:"Cormorant Garamond",Georgia,serif;font-weight:400;color:var(--cream);letter-spacing:-.01em}
h1{font-size:clamp(2.25rem,5vw,3.25rem);line-height:1.05;margin:.75rem 0 1rem}h2{font-size:1.75rem;line-height:1.2;margin:2.25rem 0 .5rem}
.brand{display:inline-block;font:500 1.2rem "Cormorant SC",serif;letter-spacing:.38em;color:var(--gold);text-decoration:none;margin:0 0 1.5rem}
strong{color:var(--cream);font-weight:500}a{color:var(--gold2)}a:hover{color:var(--gold)}
table{width:100%;border-collapse:collapse;margin:1rem 0}td,th{padding:.6rem .5rem .6rem 0;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}th{font-weight:500;color:var(--cream)}
.box td:last-child{text-align:right;font-variant-numeric:tabular-nums}.total td{font-weight:500;color:var(--cream)}
.note{color:var(--muted);font-size:.9375rem}ul{padding-left:1.25rem}
label{display:block;font-weight:400;color:var(--cream);margin:1.1rem 0 .35rem}
input[type=text],input[type=email],input[type=tel],input[type=url],input[type=date],input[type=number],input[type=file],select,textarea{width:100%;font:400 1rem Jost,system-ui,sans-serif;padding:.8rem .85rem;border:1px solid var(--field);border-radius:2px;background:var(--panel);color:var(--cream);color-scheme:dark}
input::placeholder,textarea::placeholder{color:#6f685c}
textarea{min-height:7rem;resize:vertical}
fieldset{border:1px solid var(--line);border-radius:2px;padding:.75rem 1.5rem 1.5rem;margin:2rem 0;background:rgba(255,255,255,.015)}
legend{font:400 1.6rem "Cormorant Garamond",Georgia,serif;color:var(--cream);padding:0 .6rem}
.intro{color:var(--muted);margin:.25rem 0 .5rem}
.hint{display:block;color:var(--muted);font-size:.875rem;font-weight:300;margin-top:.15rem}
.need{display:inline-block;margin-left:.5rem;padding:.05rem .45rem;border:1px solid var(--gold);color:var(--gold);font:500 .6875rem Jost,sans-serif;letter-spacing:.12em;text-transform:uppercase;vertical-align:.15em}
.row{display:grid;gap:0 1rem;grid-template-columns:repeat(auto-fit,minmax(10rem,1fr));align-items:end}.field{min-width:0}.field input,.field select,.field textarea{width:100%}
.err{border-left:3px solid #c9644f;background:rgba(201,100,79,.1);padding:1rem 1.25rem;margin:1rem 0}
.ok{border-left:3px solid var(--gold);background:rgba(201,164,92,.08);padding:1rem 1.25rem;margin:1rem 0}
:focus-visible{outline:2px solid var(--gold2);outline-offset:2px}
.check{display:flex;gap:.75rem;align-items:flex-start;margin:1rem 0}.check input{width:1.4rem;height:1.4rem;margin-top:.15rem;accent-color:var(--gold)}
button{font:500 .8125rem Jost,sans-serif;letter-spacing:.2em;text-transform:uppercase;min-height:3.25rem;padding:1rem 1.75rem;border:0;border-radius:0;background:var(--gold);color:var(--ink);cursor:pointer}
button:hover{background:var(--gold2)}button.quiet{background:transparent;color:var(--cream);border:1px solid var(--field)}button.quiet:hover{border-color:var(--gold);color:var(--gold)}
.box{border:1px solid var(--line);border-radius:2px;padding:1rem 1.25rem;background:var(--panel)}
footer{border-top:1px solid var(--line);padding-top:1.25rem}
details.more{margin:.75rem 0 0}details.more>summary,details.extras>summary{cursor:pointer;list-style:none;color:var(--gold2)}details.more>summary::-webkit-details-marker,details.extras>summary::-webkit-details-marker{display:none}
details.more>summary{padding:.5rem 0;font-weight:400}details.more>summary::before{content:"+ ";color:var(--gold)}details.more[open]>summary::before{content:"\\2212  "}
details.extras{margin:2.5rem 0 1rem;border-top:1px solid var(--line);padding-top:1.5rem}details.extras>summary{font:400 1.75rem "Cormorant Garamond",Georgia,serif;color:var(--cream)}details.extras>summary::after{content:"  +";color:var(--gold)}details.extras[open]>summary::after{content:"  \\2212"}
legend .num{font:400 .8rem Jost,sans-serif;color:var(--gold);letter-spacing:.1em;margin-right:.6rem;vertical-align:.3em}.company-extra{display:none}fieldset.legal:has(option[value=ltd]:checked,option[value=llp]:checked,option[value=plc]:checked) .company-extra{display:block}
</style></head><body><main><a class="brand" href="/">LIVEARTE</a>${body}<footer class="note" style="margin-top:3rem">Livearte · <a href="/terms">Terms of business</a> · <a href="/privacy">Privacy notice</a></footer></main></body></html>`;
}
