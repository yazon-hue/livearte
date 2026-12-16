# Visual system

Every visual choice needs a reason you can point to: a van, a shopfront, a uniform, a menu, the owner's own adjectives. Write the reason in DESIGN.md. If there is no reason, it's a default, and defaults are what make a site look AI-made.

## Type

- **Choosing fonts (T11).** Take three personality adjectives from the brief (e.g. "sturdy, local, no-nonsense"). Choose a heading face that fits them and justify it in one sentence. Serif or sans makes no measurable difference to trust, so "trades need a bold sans" is folklore. Fit to this business is what counts.
- **Never the main family (T1, Tier A):** Inter, Roboto, Open Sans, Lato, Poppins, Montserrat, Arial, Helvetica, or the system stack. They may appear only as fallbacks after your chosen font.
- **Only with a written reason (T2, Tier B):** Space Grotesk, Geist, Instrument Serif, Fraunces, Plus Jakarta Sans, Playfair Display, DM Sans, Manrope, Outfit, Sora, Satoshi. These are the fonts models switch to once Inter is banned.
- **Restraint (T9):**
  - at most 2 families (3 if one is a mono or accent face)
  - at most 4 weights loaded
  - self-host WOFF2 files with `font-display: swap`
  - every declared font must actually load (T3)
- **Sizes:**
  - Body 16 to 20px (1 to 1.25rem) (T4), with line height 1.3 to 1.6 (T5).
  - Headings: line height 1.0 to 1.2.
  - Paragraphs 45 to 75 characters wide (`max-width: 65ch`) (T6).
- **Hierarchy (T8).** On desktop the H1 is at least 2.5× the body size, and at least one weight pair in use differs by 300 or more. Timid hierarchy is a tell.
- **Capitals (T7).** Any uppercase text needs `letter-spacing` of at least 0.05em and must stay under one line.
- **Units (T10).** Font sizes in rem; fluid display sizes use `clamp()` with rem bounds. The layout must work at 200% zoom.

## Colour

- **Source (K5).** 4 to 6 colours with set roles: primary, accent, ink, surface, line and optionally a state colour. The primary hue comes from a client artefact: logo, van livery, shopfront, uniform, signage or menu. Record which one in the token file.
- **Format (K6).** Define colours in OKLCH. Build 10 to 12-step ramps. Tint the neutrals with a little of the primary hue (chroma about 0.005 to 0.02), not pure grey.
- **Proportion (K7).** One dominant colour with sharp accents: neutrals take about 60 to 80% of the area, the accent under 10%. (The 60-30-10 rule has no evidence behind it.)
- **Banned:**
  - indigo or violet gradients and Tailwind's indigo, violet or purple defaults (K1, blocker)
  - gradient-filled headline text (K2)
  - glow orbs and blurred blobs; glass or backdrop blur without a recorded reason (K3)
  - the "tasteful" escape palettes (cream and terracotta, near-black with an acid accent, espresso and orange, beige and sand) unless a client artefact calls for them (K4)
- **No colour psychology (K8).** Don't justify colours with claims like "blue builds trust". The evidence for behavioural effects is weak, and blue mostly makes a trade site look like its competitors.
- **Contrast floors:**
  - Text at least 4.5:1, or 3:1 at 24px+ (18.66px+ bold). No rounding (K9, blocker).
  - Input borders, focus rings and icons at least 3:1 (K10).
  - Body links underlined or at least 3:1 against the surrounding text (K11).
  - Text over photos measured at the worst spot, or placed on a scrim (K12).

## Layout

The measured values for trade sites (H1 sizes, palette structure, hero types, section order, buttons) are in `trade-design.md`.


- **Hero (L1, blocker).** Never centred with a pill badge above the H1 and two equal buttons side by side.
- **Cards (L2, L9):**
  - at most one row of 3+ identical icon cards per page
  - at most half the sections in card containers
  - shadows only on raised or interactive elements
- **Order (L3).** Base section order on how this sector's customers decide. A burst pipe needs: phone, area, response time, proof. A dinner booking needs: food, hours, booking. Never the SaaS sequence of hero → features → logos → testimonials → pricing → FAQ → CTA.
- **No made-up modules (L4, blocker).** No pricing grids for services priced by quote, no client logo strips the business doesn't have, no bento dashboards and no statistics without evidence.
- **Spacing (L5).** Use the 4/8 scale only: 4, 8, 12, 16, 24, 32, 48, 64, 96 or 128px, written as tokens. Section padding should vary by section role (L6).
- **Asymmetry (L7).** At least one of the first three sections uses a composition that is neither centred nor a 50/50 split. Use asymmetric grids (2fr/1fr, 3+4) on purpose.
- **Radius (L8).** At most 2 corner radius values site-wide, set as tokens (plus a pill for tags, if justified).
- **Trades above the fold (L10).** On mobile the first screen holds: a headline with trade and area, tap-to-call, the primary CTA and one trust signal. List at most 5 services above the fold.

## Imagery

- **Real images (I1).** Every image tells you something about this business: the premises, the team, the food, the finished work.
- **Banned (I2, I3, blockers):**
  - stock clichés: people round a laptop, handshakes, headsets, hard hats over blueprints
  - 3D blobs
  - AI-generated people standing in for a real business
- **Consistency (I4).** When photos come from mixed sources, apply one treatment site-wide (one tint, duotone, monochrome or grade).
- **Too few photos (I5, I9).** Never leave a design empty because photos are missing, and never shrink it to text and colour blocks only. Design the page as if the photos exist, and put a **photo space** wherever a photo belongs:

  ```html
  <figure class="photo-space" data-photo-slot="finished-bathroom" style="aspect-ratio:4/3">
    <figcaption>Your photo · a finished bathroom</figcaption>
  </figure>
  ```

  ```css
  .photo-space { display:grid; place-items:center; margin:0; background: var(--accent-soft); border: 2px dashed color-mix(in srgb, var(--accent) 45%, transparent); border-radius: var(--radius-1); }
  .photo-space figcaption { font-size: .875rem; letter-spacing:.04em; color: var(--ink-muted); background: var(--paper); padding: 4px 10px; border-radius: 4px; }
  ```

  - Every space names the exact shot from the shot list below ("Your photo · Dan at work, face visible"). A space that just says "photo" fails I9.
  - Give each space a fixed `aspect-ratio`, so the real photo drops in without moving the layout.
  - The hero photo space takes the photo curtain from `motion-kit.md`, like a real photo.
  - List every space in the hand-off, with the shot list, so the customer knows what to send.
  - **A photo space never goes live.** The publish step refuses any site that still has one. Before launch each space is filled with the customer's own photo or, only if they agree they have none, a licensed stock photo (rules below).

  The shot list. Take each photo on a phone, in daylight, without flash:
  1. The owner or team at work, face visible, with permission.
  2. The van, shopfront or premises from across the street.
  3. Three finished jobs or dishes, each shot straight on.
  4. Before and after pairs from the same spot (take the "before" before work starts).
  5. One detail shot that shows craft: pipework, plating, stitching.
- **Stock photos (only when the customer has too few of their own).** Allowed only to fill photo spaces at launch, and only when the customer confirms they have no photo for that space.
  - Sources: Unsplash or Pexels only (free commercial use, no credit needed). Keep the download page URL, photographer and date in `CREDITS.md`, never in the file name (I7).
  - Subject: the work, the materials or the place (a radiator valve, copper pipe, a tiled bathroom, a street in their town). Never people standing in for the business or its customers, and never anything on the I2 cliché list.
  - Treatment: the same grade, crop ratios and corners as the rest of the site (I4), so stock and real photos read as one set.
  - Never on the About section or any "this is us" spot: those wait for a real photo.
  - The customer's own photos replace stock as soon as they arrive.
- **Before/after (I6).** Same framing and aspect ratio. A comparison slider must work by keyboard and have alt text for both states.
- **Provenance (I7).** No stock-site or AI-tool names in file names or metadata, and no image reused across sections.
- **Alt text (I8, blocker).** Describe what the image shows and why it matters ("Dan fitting a Worcester Bosch combi in a Headingley kitchen"). Use `alt=""` only for purely decorative images.

## Images and performance

- **Hero image (P1, blocker):** a real `<img>` in the server HTML with `fetchpriority="high"`, never `loading="lazy"`, and never a CSS background.
- **Everything else (P2):** `loading="lazy"`.
- **Space (P3):** every `<img>` has `width` and `height`.
- **Formats (P4):** `<picture>` with AVIF, then WebP, then JPEG, plus width-based `srcset` and `sizes`. Logos and icons as SVG.
- **Maps (P6):** lazy-load the embed or put it behind a click; "Get directions" is a plain Google Maps link.
- **Targets (P5, blocker):** on mobile at the 75th percentile, LCP ≤ 2.5s, INP ≤ 200ms and CLS ≤ 0.1.

## Motion

- **Less is better.** Use one well-planned moment, such as the page load or one hero detail, not motion on every section.
- **Signature kit.** Every site gets the effects in `motion-kit.md`, all concentrated in the hero and the buttons. Copy them from there; they are built to pass the rules below.
- **Durations (M1):** 100 to 400ms, hover and press at most 200ms, and nothing at 500ms or more except one deliberate moment.
- **Easing (M2):** `ease-out` for things entering and `ease-in` for things leaving. Linear only for progress bars and spinners.
- **Never (M4):**
  - fade-up on every section or staggered reveals on every grid
  - counters that count up on scroll
  - marquee logo strips
  - parallax on mobile or on more than one section
  - custom cursors, animated blob backgrounds, typewriter headlines
- **Content (M3, blocker):** headings, body text, prices, phone numbers and CTAs are visible on first paint. Reveals only on supporting images, and only once.
- **Reduced motion (M5, blocker):** wrap motion in `@media (prefers-reduced-motion: no-preference)`, or turn it off under `reduce`.
- **Pause (M6, blocker):** anything that moves on its own for more than 5 seconds needs a visible pause button.
- **Properties (M7):** animate only `transform` and `opacity`; never `transition: all`.
- **Stack (M8):** CSS and View Transitions only, no GSAP, AOS or Lottie. Any animation JS must be under 10kB gzipped and load after the main content.
