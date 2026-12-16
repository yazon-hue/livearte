/* global addEventListener, cancelAnimationFrame, clearTimeout, devicePixelRatio, document, matchMedia, performance, requestAnimationFrame, setTimeout */
"use strict";
// Livearte landing page: the live preview, the self-playing demo and the gold dust.
// Everything here is decoration: the form works without it.
(() => {
if (!document.getElementById("hero")) return;
const TRADES = {
  plumber:     { label:"Plumber",     a:"#1d4f86", soft:"#e9f0f8", paper:"#fbfaf7", eyebrow:"Plumbing & heating",
                 h:["Plumbing done right,", "first time."], s:"Boilers, leaks, bathrooms and servicing. A clear price before we start, and we tidy up after.",
                 cta:"Get a quote", cta2:"See our work", trust:["Gas Safe reg.","your number"], photo:"Your photo · a finished bathroom", badge:"✓",
                 svcs:[["Boiler servicing","Annual safety checks"],["Leaks & repairs","Quick call-outs"],["Bathrooms","Design and fitting"],["Heating","Radiators and controls"]] },
  electrician: { label:"Electrician", a:"#1f2f3d", soft:"#eef1f3", paper:"#fafaf9", eyebrow:"Electrical contractors",
                 h:["Safe, certified", "electrical work."], s:"Rewires, consumer units, EV chargers and testing for homes and landlords.",
                 cta:"Book a visit", cta2:"Our services", trust:["NICEIC reg.","your number"], photo:"Your photo · a finished install", badge:"⚡",
                 svcs:[["Rewires","Full and partial"],["EV chargers","Home charge points"],["Testing","EICR certificates"],["Lighting","Inside and out"]] },
  builder:     { label:"Builder",     a:"#7a4325", soft:"#f6eee7", paper:"#fcfaf7", eyebrow:"Extensions & renovations",
                 h:["Built properly,", "start to finish."], s:"Extensions, loft conversions and renovations, run by one team from the first drawing to the last coat of paint.",
                 cta:"Talk about your project", cta2:"Past projects", trust:["FMB member","your number"], photo:"Your photo · a finished extension", badge:"⌂",
                 svcs:[["Extensions","Single and double storey"],["Lofts","More room, same footprint"],["Kitchens","Design to fit-out"],["Renovations","Whole-home projects"]] },
  cafe:        { label:"Café",        a:"#2d5b4d", soft:"#edf3ef", paper:"#fbf8f2", eyebrow:"Coffee, breakfast & lunch",
                 h:["Good coffee,", "made slowly."], s:"Breakfast, lunch and cakes baked every morning. Pull up a chair, dogs welcome.",
                 cta:"See the menu", cta2:"Find us", trust:["Food hygiene","your rating"], photo:"Your photo · your counter or food", badge:"☕",
                 svcs:[["Breakfast","Until late morning"],["Lunch","Seasonal specials"],["Cakes","Baked each morning"],["Takeaway","Coffee to go"]] },
  salon:       { label:"Salon",       a:"#7b3553", soft:"#f7ecf1", paper:"#fdf9fa", eyebrow:"Hair & colour studio",
                 h:["Hair that feels", "like you."], s:"Cuts, colour and styling by a team who listen first and pick up the scissors second.",
                 cta:"Book online", cta2:"Meet the team", trust:["Rated on Google","your reviews"], photo:"Your photo · the salon", badge:"✂",
                 svcs:[["Cut & finish","Every length"],["Colour","Balayage to full"],["Bridal","Trials and the day"],["Treatments","Gloss and repair"]] },
  florist:     { label:"Florist",     a:"#4f5d2f", soft:"#f0f2e7", paper:"#fbfaf5", eyebrow:"Florist & flower studio",
                 h:["Flowers for every", "kind of day."], s:"Hand-tied bouquets, weddings and sympathy flowers, arranged by hand and delivered locally.",
                 cta:"Order flowers", cta2:"Weddings", trust:["Delivering to","your area"], photo:"Your photo · your arrangements", badge:"❀",
                 svcs:[["Bouquets","Hand-tied to order"],["Weddings","Consultations"],["Sympathy","Tributes and wreaths"],["Subscriptions","Fresh every week"]] },
};
const FONTS = { l1:["Young Serif","Hanken Grotesk"], l2:["Bricolage Grotesque","Hanken Grotesk"], l3:["DM Serif Display","Hanken Grotesk"] };
const $ = (id) => document.getElementById(id);
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;" }[c]));
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
let paused = false;

// Split the headline into words for the one-off entrance.
(() => { let i = 0; const h = $("h1");
  for (const c of [...h.childNodes]) {
    if (c.nodeType === 3) { const f = document.createDocumentFragment(); c.textContent.split(/(\s+)/).forEach((t) => { if (!t.trim()) { f.append(t); return; } const s = document.createElement("span"); s.className = "w"; s.style.setProperty("--i", i++); s.textContent = t; f.append(s); }); c.replaceWith(f); }
    else if (c.nodeName === "EM") { c.classList.add("w"); c.style.setProperty("--i", i++); }
  } })();

// Trade picker (the server renders the buttons)
const fs = $("trades");

let look = "l1";
const slug = (s) => s.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "").slice(0, 28) || "yourbusiness";
const trade = () => TRADES[document.querySelector('input[name="trade"]:checked').value];
const nameVal = () => $("biz").value.trim() || "Your business";

function siteHTML(t, name, mobile) {
  const h = look === "l3" ? `${esc(t.h[0])} <em>${esc(t.h[1])}</em>` : `${esc(t.h[0])}<br>${esc(t.h[1])}`;
  const ring = `<svg viewBox="0 0 130 130"><defs><path id="c${mobile ? "m" : "d"}" d="M65,65 m-48,0 a48,48 0 1,1 96,0 a48,48 0 1,1 -96,0"/></defs><text font-size="10.5" letter-spacing="2.6" fill="#fff" font-family="Hanken Grotesk"><textPath href="#c${mobile ? "m" : "d"}">${esc(t.cta.toUpperCase())} · ${esc(t.label.toUpperCase())} · ${esc(t.cta.toUpperCase())} · </textPath></text></svg>`;
  return `<div class="s ${look}${mobile ? " m" : ""}" style="--a:${t.a};--soft:${t.soft};--paper:${t.paper}">
    <div class="nav rv" style="--i:0"><span class="brand" data-name>${esc(name)}</span><span class="links"><span>Services</span><span>Our work</span><span>Reviews</span><span>Contact</span></span><span class="call">${mobile ? "Call" : "Call us"}</span></div>
    <div class="hero">
      <div class="copy">
        <p class="eyebrow rv" style="--i:1">${esc(t.eyebrow)} · <span class="chip">your town</span></p>
        <h1 class="rv" style="--i:2">${h}</h1>
        <p class="sub rv" style="--i:3">${esc(t.s)}</p>
        <div class="btns rv" style="--i:4"><span class="b1">${esc(t.cta)}</span><span class="b2">${esc(t.cta2)}</span></div>
        <p class="trust rv" style="--i:5">${esc(t.trust[0])} <span class="chip">${esc(t.trust[1])}</span></p>
      </div>
      <div class="photo rv" style="--i:2"><span>${esc(t.photo)}</span></div>
    </div>
    <div class="badge rv" style="--i:6">${ring}<b>${t.badge}</b></div>
    <div class="svcs">${t.svcs.map(([a, b], i) => `<div class="svc rv" style="--i:${6 + i}"><i>0${i + 1}</i><b>${esc(a)}</b><small>${esc(b)}</small></div>`).join("")}</div>
    <div class="band rv" style="--i:10"><span class="stars">★★★★★</span> Your Google reviews, word for word <span class="chip">your real reviews</span></div>
  </div>`;
}

function fit() {
  for (const [id, w, h] of [["vpD", 1040, 680], ["vpM", 390, 800]]) {
    const vp = $(id), s = vp.firstElementChild; if (!s) continue;
    const k = vp.clientWidth / w; s.style.transform = `scale(${k})`; vp.style.height = `${h * k}px`;
  }
  $("scan").style.setProperty("--h", `${$("vpD").clientHeight + 180}px`);
}

function build(animate) {
  const t = trade(), name = nameVal(), st = $("stage");
  const anim = animate && !paused && !reduce;
  if (anim) st.classList.add("building");
  $("vpD").innerHTML = siteHTML(t, name, false);
  $("vpM").innerHTML = siteHTML(t, name, true);
  $("url").textContent = `${slug(name)}.co.uk`;
  $("tilt").classList.toggle("left", look === "l3");
  $("fontnote").innerHTML = `Set in <b>${FONTS[look][0]}</b> and <b>${FONTS[look][1]}</b>`;
  fit();
  if (anim) {
    const sc = $("scan"); sc.classList.remove("go"); void sc.offsetWidth; sc.classList.add("go");
    void st.offsetWidth; requestAnimationFrame(() => st.classList.remove("building"));
  }
}
function rename() {
  const name = nameVal();
  document.querySelectorAll("[data-name]").forEach((e) => (e.textContent = name));
  $("url").textContent = `${slug(name)}.co.uk`;
}
function setLook(l) {
  look = l;
  document.querySelectorAll(".looks button").forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.look === l)));
}

// ---------- Self-playing demo until the visitor takes over ----------
const DEMO = [["Harbour Plumbing","plumber","l1"],["Sandbanks Coffee House","cafe","l3"],["Volt & Co Electrical","electrician","l2"],["Bloom & Stem","florist","l1"],["Oakridge Builders","builder","l2"],["The Cutting Room","salon","l3"]];
let demoOn = !reduce, demoIx = 0, demoTimer = null;
function stopDemo() { if (!demoOn) return; demoOn = false; clearTimeout(demoTimer); }
function typeName(text, done) {
  const b = $("biz"); let i = 0; b.value = "";
  const step = () => { if (!demoOn || paused) return; b.value = text.slice(0, ++i); rename(); if (i < text.length) demoTimer = setTimeout(step, 55 + Math.random() * 50); else done(); };
  step();
}
function demoNext() {
  if (!demoOn || paused) return;
  const [n, tr, l] = DEMO[demoIx++ % DEMO.length];
  document.querySelector(`input[value="${tr}"]`).checked = true;
  $("biz").value = ""; setLook(l); build(true);
  demoTimer = setTimeout(() => typeName(n, () => { demoTimer = setTimeout(demoNext, 2600); }), 700);
}

$("biz").addEventListener("focus", () => { if (demoOn) { stopDemo(); $("biz").value = ""; rename(); } });
$("biz").addEventListener("input", () => { stopDemo(); rename(); });
fs.addEventListener("change", () => { stopDemo(); build(true); });
document.querySelectorAll(".looks button").forEach((b) => b.addEventListener("click", () => { stopDemo(); setLook(b.dataset.look); build(true); }));
// The form goes to /start as an ordinary GET; this only adds the look they picked.
const LOOK_NAMES = { l1: "editorial", l2: "bold", l3: "warm" };
$("start").addEventListener("submit", () => { stopDemo(); $("lookField").value = LOOK_NAMES[look]; });
addEventListener("resize", fit);

// ---------- Tilt and glow follow the pointer ----------
const hero = $("hero"), tilt = $("tilt");
const rest = () => { tilt.classList.remove("following"); tilt.style.setProperty("--ry", paused || reduce ? "0deg" : "-4deg"); tilt.style.setProperty("--rx", paused || reduce ? "0deg" : "2deg"); };
// The glow sits exactly under the pointer: one update per frame, moved with transform only.
let follow = null, followRaf = 0;
function applyFollow() {
  followRaf = 0; if (!follow) return;
  const { x, y, cx, cy } = follow;
  hero.style.setProperty("--gx", `${x}px`); hero.style.setProperty("--gy", `${y}px`);
  const s = $("stage").getBoundingClientRect();
  const sx = (cx - (s.left + s.width / 2)) / s.width, sy = (cy - (s.top + s.height / 2)) / s.height;
  tilt.style.setProperty("--ry", `${Math.max(-8, Math.min(8, sx * 8)).toFixed(2)}deg`); tilt.style.setProperty("--rx", `${Math.max(-6, Math.min(6, -sy * 6)).toFixed(2)}deg`);
}
hero.addEventListener("pointermove", (e) => {
  if (paused || reduce || e.pointerType !== "mouse") return;
  const r = hero.getBoundingClientRect();
  follow = { x: e.clientX - r.left, y: e.clientY - r.top, cx: e.clientX, cy: e.clientY };
  tilt.classList.add("following");
  if (!followRaf) followRaf = requestAnimationFrame(applyFollow);
});
hero.addEventListener("pointerleave", rest);

// ---------- Gold dust ----------
const cv = $("dust"), cx = cv.getContext("2d");
let W = 0, H = 0, motes = [], mouse = { x: -999, y: -999 }, raf = 0;
function sizeDust() {
  const dpr = Math.min(devicePixelRatio || 1, 2); W = hero.clientWidth; H = hero.clientHeight;
  cv.width = W * dpr; cv.height = H * dpr; cx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const n = Math.round(Math.min(120, (W * H) / 10000));
  motes = Array.from({ length: n }, () => ({ x: Math.random() * W, y: Math.random() * H, r: Math.random() * 1.4 + .3, vy: -(Math.random() * .25 + .05), vx: (Math.random() - .5) * .12, p: Math.random() * 6.28, z: Math.random() }));
  drawDust(performance.now(), true);
}
function drawDust(t, once) {
  cx.clearRect(0, 0, W, H);
  for (const m of motes) {
    if (!once) {
      const dx = m.x - mouse.x, dy = m.y - mouse.y, d2 = dx * dx + dy * dy;
      if (d2 < 16000) { const d = Math.sqrt(d2) + .01, f = (1 - d2 / 16000) * 1.6; m.x += (dx / d) * f; m.y += (dy / d) * f; }
      m.x += m.vx * (1 + m.z); m.y += m.vy * (1 + m.z);
      if (m.y < -10) { m.y = H + 10; m.x = Math.random() * W; } if (m.x < -10) m.x = W + 10; if (m.x > W + 10) m.x = -10;
    }
    const a = (.35 + .65 * (.5 + .5 * Math.sin(t / 900 + m.p))) * (.3 + m.z * .7);
    cx.beginPath(); cx.arc(m.x, m.y, m.r * (1 + m.z), 0, 6.283);
    cx.fillStyle = `rgba(233,207,142,${(a * .85).toFixed(3)})`; cx.shadowColor = "rgba(233,207,142,.9)"; cx.shadowBlur = m.z > .75 ? 10 : 0; cx.fill();
  }
  if (!once && !paused && !reduce && !document.hidden) raf = requestAnimationFrame((tt) => drawDust(tt));
}
hero.addEventListener("pointermove", (e) => { const r = hero.getBoundingClientRect(); mouse = { x: e.clientX - r.left, y: e.clientY - r.top }; });
hero.addEventListener("pointerleave", () => (mouse = { x: -999, y: -999 }));
addEventListener("resize", sizeDust);
document.addEventListener("visibilitychange", () => { cancelAnimationFrame(raf); if (!document.hidden && !paused && !reduce) raf = requestAnimationFrame((t) => drawDust(t)); });

// ---------- Pause control ----------
function setPaused(p) {
  paused = p; document.body.classList.toggle("paused", p);
  $("pause").setAttribute("aria-pressed", String(p));
  $("pause").querySelector("span").textContent = p ? "Play motion" : "Pause motion";
  cancelAnimationFrame(raf); clearTimeout(demoTimer); rest();
  if (!p && !reduce) { raf = requestAnimationFrame((t) => drawDust(t)); if (demoOn) demoTimer = setTimeout(demoNext, 600); }
}
$("pause").addEventListener("click", () => setPaused(!paused));
if (reduce) $("pause").hidden = true;

// Start
build(false);
sizeDust();
rest();
if (!reduce) { raf = requestAnimationFrame((t) => drawDust(t)); demoTimer = setTimeout(demoNext, 1600); }
if (document.fonts) document.fonts.ready.then(fit);
})();
