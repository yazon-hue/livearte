# Signature motion kit

Every Livearte site gets the same feeling of craft as the live preview on livearte.co.uk:

- a hero that assembles itself
- a photo revealed like a curtain
- buttons that catch the light
- details that answer the pointer

This file gives the versions of those effects that pass QA. Copy them; don't improvise new ones. If you change an effect, it must still pass M1 to M8.

## The rules these effects are built around

| Rule | What it means here |
|---|---|
| M1 | Every transition and animation is 400ms or less. The photo curtain is the page's **one** longer moment. Infinite loops are exempt from this rule but need M6. |
| M2 | Use `ease-out` or `var(--ease)` for anything entering. `linear` only on something whose name contains `spin`. |
| M3 (blocker) | Text, prices, phone numbers and CTAs are **never** at opacity 0, not even for a frame. Text moves only with `transform`. Only images fade or reveal. |
| M4 | The stagger happens once, inside the hero. Sections further down never fade up. No marquee, typewriter, blob, orb or float keyframes, and no `cursor: none`. |
| M5 (blocker) | All of it sits inside `@media (prefers-reduced-motion: no-preference)`, and the script checks `matchMedia`. |
| M6 (blocker) | Anything that moves by itself for more than 5 seconds (ambient particles, a spinning badge) gets a visible **Pause motion** button. |
| M7 | Keyframes and transitions use only `transform` and `opacity`. Move a glow with `translate`, never with `left` or `top`. |
| M8 | Plain CSS plus the small script below. It is under 2kB gzipped and is a `defer` script at the end of `<body>`. No libraries. |

Colour every effect from the client's tokens (`--accent` and `--accent-soft`), never Livearte gold. Each client's site must look like theirs (T12).

## 1. Hero entrance (every site)

The words of the H1 rise into place one after another. They are visible all the time and only their position animates. The eyebrow, intro, buttons and trust line follow on the same stagger.

```html
<h1 class="hero-title"><span class="w" style="--i:0">Plumbing</span> <span class="w" style="--i:1">done</span> <span class="w" style="--i:2">right,</span> <em class="w" style="--i:3">first time.</em></h1>
<p class="eyebrow rise" style="--i:4">…</p>
```

```css
:root { --ease: cubic-bezier(.2,.7,.2,1); }
@media (prefers-reduced-motion: no-preference) {
  .hero-title .w, .hero .rise { display:inline-block; animation: rise .4s var(--ease) both; animation-delay: calc(var(--i) * 60ms + 80ms); }
  .hero .rise { display:block; }
  @keyframes rise { from { transform: translateY(.45em); } to { transform: none; } }
}
@media (prefers-reduced-motion: reduce) { .hero-title .w, .hero .rise { animation: none; } }
```

- Put the spans in the HTML at build time. Don't split the words with JavaScript.
- Keep the stagger to 10 steps or fewer, inside the hero only.

## 2. Photo curtain (every site with a hero photo): the one long moment

A panel in the brand colour lifts off the hero photo. This is the single animation that may run longer than 400ms.

```css
.hero-photo { position:relative; overflow:hidden; }
.hero-photo::after { content:""; position:absolute; inset:0; background: var(--accent); transform-origin: top; transform: scaleY(0); }
@media (prefers-reduced-motion: no-preference) {
  .hero-photo::after { animation: curtain .9s var(--ease) .25s both; }
  @keyframes curtain { from { transform: scaleY(1); } to { transform: scaleY(0); } }
}
```

On a type-led site with no photo (I5), use the curtain on the hero's accent panel or illustration instead. Never use it on text.

## 3. Buttons that catch the light (every site)

```css
.btn { position:relative; overflow:hidden; transition: transform .15s ease-out, background-color .15s ease-out; }
.btn::after { content:""; position:absolute; inset:0; background: linear-gradient(110deg, transparent 30%, rgb(255 255 255 / .45) 50%, transparent 70%); transform: translateX(-120%); pointer-events:none; }
.btn:active { transform: translateY(1px); }
@media (prefers-reduced-motion: no-preference) {
  .btn::after { transition: transform .35s ease-out; }
  .btn:hover::after, .btn:focus-visible::after { transform: translateX(120%); }
}
.btn svg { transition: transform .15s ease-out; }
.btn:hover svg { transform: translateX(3px); }
```

Links in the navigation draw an underline from the left:

```css
.nav a { position:relative; }
.nav a::after { content:""; position:absolute; left:0; right:0; bottom:-4px; height:2px; background: var(--accent); transform: scaleX(0); transform-origin:left; transition: transform .2s ease-out; }
.nav a:hover::after, .nav a:focus-visible::after, .nav a[aria-current="page"]::after { transform: scaleX(1); }
```

## 4. Pointer glow and tilt (optional, desktop with a mouse only)

A soft glow in the accent colour follows the pointer across the hero, and the hero photo tilts a few degrees towards it. It does nothing on touch screens, under reduced motion, or when paused.

```html
<section class="hero" data-glow> <div class="glow" aria-hidden="true"></div> … <div class="hero-photo tilt">…</div></section>
```

```css
.hero { position:relative; overflow:hidden; isolation:isolate; }
.glow { position:absolute; z-index:-1; left:0; top:0; width:70vmax; height:70vmax; margin:-35vmax 0 0 -35vmax; pointer-events:none;
        background: radial-gradient(closest-side, color-mix(in srgb, var(--accent) 18%, transparent), transparent);
        transform: translate(var(--gx, 70vw), var(--gy, 30vh)); transition: transform .3s ease-out; }
.tilt { transform: perspective(1000px) rotateX(var(--rx, 0deg)) rotateY(var(--ry, 0deg)); transition: transform .3s ease-out; }
@media (prefers-reduced-motion: reduce) { .glow, .tilt { transform:none; transition:none; } }
```

## 5. Ambient layer (optional, at most one per site, needs the pause button)

Choose one only when it suits the brand. Leave it out when it doesn't.

| Sector feel | Ambient layer |
|---|---|
| Salons, florists, cafés, restaurants, premium services | Drifting motes in the accent colour (below) |
| Builders, landscapers | Optional. Often better without |
| Plumbers, electricians, locksmiths, roofers, emergency trades | Don't use one. These customers want the phone number |
| Accountants, solicitors, clinics | A slow spin on a circular text badge at most |

**Drifting motes** are a `<canvas aria-hidden="true">` behind the hero copy:

- at most 60 motes, sized at 0.3 to 1.7px, at no more than 0.5 opacity, in `--accent-soft`
- they drift upwards and move aside from the pointer
- they stop when the tab is hidden, when the pause button is pressed, and under reduced motion

**Circular text badge:** the ring's text is the CTA and the trade, set along an SVG `textPath`. Use the class name `badge-spin` (M2 allows `linear` only on spinners):

```css
@media (prefers-reduced-motion: no-preference) { .badge-spin { animation: spin 18s linear infinite; } @keyframes spin { to { transform: rotate(360deg); } } }
.motion-paused .badge-spin { animation-play-state: paused; }
```

**Pause button (M6):** add it whenever an ambient layer or a spinning badge is on the page. It must be visible, at least 44×44px, labelled "Pause motion", and switch to "Play motion" when pressed. Hide it under reduced motion, because nothing is moving then.

```html
<button class="motion-toggle" type="button" aria-pressed="false" data-motion-toggle>Pause motion</button>
```

## The script (one file, `defer`, under 2kB gzipped)

```html
<script src="/motion.js" defer></script>
```

```js
"use strict";
(() => {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const fine = matchMedia("(pointer: fine)").matches;
  let paused = false, raf = 0;
  const toggle = document.querySelector("[data-motion-toggle]");
  if (toggle) {
    if (reduce) toggle.hidden = true;
    toggle.addEventListener("click", () => {
      paused = !paused;
      document.documentElement.classList.toggle("motion-paused", paused);
      toggle.setAttribute("aria-pressed", String(paused));
      toggle.textContent = paused ? "Play motion" : "Pause motion";
      cancelAnimationFrame(raf); if (!paused) start();
    });
  }
  if (reduce) return;

  // Pointer glow and tilt
  const hero = document.querySelector("[data-glow]");
  if (hero && fine) {
    const tilt = hero.querySelector(".tilt");
    hero.addEventListener("pointermove", (e) => {
      if (paused || e.pointerType !== "mouse") return;
      const r = hero.getBoundingClientRect();
      hero.style.setProperty("--gx", `${e.clientX - r.left}px`); hero.style.setProperty("--gy", `${e.clientY - r.top}px`);
      if (tilt) { const x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5;
        tilt.style.setProperty("--ry", `${(x * 6).toFixed(2)}deg`); tilt.style.setProperty("--rx", `${(-y * 4).toFixed(2)}deg`); }
    });
    hero.addEventListener("pointerleave", () => { if (tilt) { tilt.style.setProperty("--rx", "0deg"); tilt.style.setProperty("--ry", "0deg"); } });
  }

  // Drifting motes
  const cv = document.querySelector("canvas[data-motes]");
  const cx = cv && cv.getContext("2d");
  let W = 0, H = 0, motes = [], px = -999, py = -999;
  const colour = cv ? getComputedStyle(cv).color : "";
  function size() {
    const d = Math.min(devicePixelRatio || 1, 2), box = cv.parentElement;
    W = box.clientWidth; H = box.clientHeight; cv.width = W * d; cv.height = H * d; cx.setTransform(d, 0, 0, d, 0, 0);
    motes = Array.from({ length: Math.round(Math.min(60, (W * H) / 16000)) }, () => ({ x: Math.random() * W, y: Math.random() * H, r: Math.random() * 1.4 + .3, v: Math.random() * .25 + .05, p: Math.random() * 6.3 }));
  }
  function draw(t) {
    cx.clearRect(0, 0, W, H); cx.fillStyle = colour;
    for (const m of motes) {
      const dx = m.x - px, dy = m.y - py, d2 = dx * dx + dy * dy;
      if (d2 < 12000) { const k = (1 - d2 / 12000) * 1.2 / (Math.sqrt(d2) + .01); m.x += dx * k; m.y += dy * k; }
      m.y -= m.v; if (m.y < -6) { m.y = H + 6; m.x = Math.random() * W; }
      cx.globalAlpha = .15 + .35 * (.5 + .5 * Math.sin(t / 900 + m.p));
      cx.beginPath(); cx.arc(m.x, m.y, m.r, 0, 6.283); cx.fill();
    }
    if (!paused && !document.hidden) raf = requestAnimationFrame(draw);
  }
  function start() { if (cx) raf = requestAnimationFrame(draw); }
  if (cx) {
    size(); addEventListener("resize", size);
    cv.parentElement.addEventListener("pointermove", (e) => { const r = cv.getBoundingClientRect(); px = e.clientX - r.left; py = e.clientY - r.top; });
    cv.parentElement.addEventListener("pointerleave", () => { px = py = -999; });
    document.addEventListener("visibilitychange", () => { cancelAnimationFrame(raf); if (!document.hidden && !paused) start(); });
    start();
  }
})();
```

```css
canvas[data-motes] { position:absolute; inset:0; z-index:-1; width:100%; height:100%; pointer-events:none; color: var(--accent-soft); }
```

## Check before hand-off

- Run the QA check. M1, M2, M4, M5 and M7 must not appear in the failures.
- Load the page with reduced motion emulated. Nothing should move, and the pause button should be hidden.
- Make sure every heading, price, phone number and CTA is readable in the first frame. Only the photo is ever covered.
- Look at it on a phone. There's no glow or tilt there, and any ambient layer runs at half the number of motes or is left off.
