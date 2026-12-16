# Rules

<!-- Generated from qa-rubric.json v1.1.0 by `pnpm skill:rules`. Edit the rubric, not this file. -->

126 rules. **Blocker** rules stop launch on any failure. A page passes with zero blocker failures and at most 5 standard failures.

How each rule is checked:

- **static**: Checked automatically from the built HTML and CSS by @livearte/qa (runs on every build).
- **browser**: Checked in a rendered browser (Playwright, axe-core, Lighthouse) by the QA runner (M3).
- **brief**: Checked against the approved brief: every claim must trace to a brief field.
- **review**: Judged by the QA agent against the rule text; each verdict must quote the evidence.
- **agency**: Compared against every other live Livearte client.
- **process**: A workflow gate: the build cannot start until it is met.

## Copywriting

| ID | Rule | Pass/fail test | Checked by | Severity |
|---|---|---|---|---|
| C1 | Avoid the maintained AI lexicon (elevate, seamless, unlock, empower, thrive, transformative, game-changer, cutting-edge, delve, tapestry, testament, vibrant, nestled, boasts, pivotal, crucial, leverage, holistic, trusted partner, every step of the way, fast-paced world, at the heart of, look no further, don't hesitate to) | Fail page at ≥2 hits; any single hit flags the sentence for rewrite | static | standard |
| C2 | No AI sentence patterns: "not just X, (it's/but) Y", "Whether you're…", two-word question then answer ("The result? …"), adjective triplet headlines, ", ensuring/highlighting/fostering…" tails | Zero regex matches per page | static | standard |
| C3 | Em dashes not used as a stylistic habit | ≤1 em dash per page in body copy | static | standard |
| C4 | Headings in sentence case; no emoji in headings or bullets; no bold-label bullet lists | Zero occurrences | static | standard |
| C5 | Swap test: copy must be specific to this business | Substitute a local competitor's name; fail if ≥80% of sentences remain true | review | standard |
| C6 | Every section contains ≥1 concrete, brief-sourced detail (number, place, named person, product, price, time, process step) | Fail any section with none | review | standard |
| C7 | H1 names the service category and the town or area | Fail if either is missing (unless brief records a locally famous brand) | static | standard |
| C8 | H1 or subhead passes the competitor test | Fail if a same-town rival could use it unchanged | review | standard |
| C9 | No abstract verb-first slogans ("Elevate your…", "Unlock…", "Experience the…", "Transform…") | Zero occurrences in H1/H2 | static | standard |
| C10 | Plain language on landing and service pages | Flesch-Kincaid grade ≤8 (form pages and B2B/professional pages exempt) | static | standard |
| C11 | Every number, year, team size, location, qualification, award, guarantee and result maps to a brief field | Fail any claim with no provenance | brief | **blocker** |
| C12 | No vague attribution ("research shows", "experts agree", "industry reports") | Zero occurrences | static | standard |
| C13 | No chat residue or stray placeholders ([date], [URL], "I hope this helps"); only the explicit `[CLIENT TO SUPPLY]` token is allowed, and it blocks launch | Zero matches on the live build | static | **blocker** |
| C14 | UK spelling and formats: -ise house style, colour/centre/programme, £ with no space, "13 December 2026", 01xxx/07xxx phone format | Zero US spellings or formats | static | standard |
| C15 | Understated tone: no "!" in body copy, no hype superlatives | Zero occurrences | static | standard |
| C16 | Industry fields present. Trades: accreditation + number, areas, response time, guarantee. Restaurants: cuisine, named dishes, hours, booking, allergen statement. Professional services: who they serve, pricing basis, professional body, key deadlines | Fail if any field is missing and not marked N/A in the brief | brief | standard |
| C17 | Voice is built from at least 3 pieces of the owner's own words (writing samples or short answers to the voice questions) or a call transcript, not a tone adjective | Brief contains a voice profile before copy is generated | process | standard |
| C22 | Say each thing once | In the main content: no line of copy (3+ words) appears twice; no price or “N years” figure appears more than twice; at most 3 call buttons (the header and sticky mobile bar are extra). A thin brief means fewer, fuller sections, never the same facts restated | static | standard |

## Typography

| ID | Rule | Pass/fail test | Checked by | Severity |
|---|---|---|---|---|
| T1 | Tier A fonts (Inter, Roboto, Open Sans, Lato, Poppins, Montserrat, Arial/system-ui) never the sole or default family | Computed `font-family` of h1, body and buttons contains no Tier A face as the first family | static | standard |
| T2 | Tier B fonts (Space Grotesk, Geist, Instrument Serif, Fraunces, Plus Jakarta Sans, Playfair Display, DM Sans, Manrope) only with a written brand rationale | Fail any Tier B hit without a rationale in DESIGN.md | static | standard |
| T3 | Every declared font is actually loaded | No family in CSS falls back because it is missing | browser | standard |
| T4 | Body size within Butterick's range | Computed body 16–20px | browser | standard |
| T5 | Line height | Body 1.3–1.6; h1/display 1.0–1.2 (0.95 allowed at 64px and above) | browser | standard |
| T6 | Line length | Paragraph `max-width` 45–75ch; hard fail >90ch | browser | standard |
| T7 | Capitals are tracked and kept short | `letter-spacing` ≥0.05em wherever `text-transform: uppercase`; all-caps runs under one line | static | standard |
| T8 | Strong hierarchy | Desktop h1:body size ratio ≥2.5; at least one weight pair in use differs by ≥300 | browser | standard |
| T9 | Restraint in families and weights | ≤2 families (3 if one is mono or accent); ≤4 weights loaded | static | standard |
| T10 | Scalable type | Font sizes in rem; fluid display uses `clamp()` with rem bounds; layout passes at 200% zoom | static | standard |
| T11 | Typeface congruent with brand | Brief holds 3 personality adjectives; heading face justified against them in one sentence | process | standard |
| T12 | Agency-level uniqueness | No two live clients in the same town and sector share a heading face | agency | standard |

## Colour and branding

| ID | Rule | Pass/fail test | Checked by | Severity |
|---|---|---|---|---|
| K1 | No indigo/violet gradient default | Fail any gradient with both stops at OKLCH hue ~260–310; fail Tailwind `indigo-*`/`violet-*` defaults or an unchanged shadcn palette | static | **blocker** |
| K2 | No gradient-filled headline text | Zero `background-clip: text` gradients on headings | static | standard |
| K3 | No glow orbs, bokeh blobs or reflexive glass | Zero blurred radial "orb" elements; `backdrop-filter: blur` only with a recorded reason and 4.5:1 text contrast throughout | static | standard |
| K4 | Second-order "tasteful" palettes (cream + terracotta, near-black + acid accent, slate, espresso + orange, beige/sand) only if a brand artefact dictates them | Fail without an artefact reference | brief | standard |
| K5 | Palette is 4–6 role-assigned colours, with the primary hue taken from a client artefact (logo, livery, shopfront, uniform, signage) | Artefact recorded in the token file | process | standard |
| K6 | OKLCH scales with role assignment and a tinted neutral ramp | 10–12-step ramps; neutrals carry chroma ~0.005–0.02 of the primary hue | review | standard |
| K7 | One dominant colour with sharp accents | Rendered area: neutrals ~60–80%, accent <10% | browser | standard |
| K8 | No colour-psychology conversion claims in design rationale | Zero "blue = trust so it converts"-type justifications | review | standard |
| K9 | Text contrast | ≥4.5:1; ≥3:1 only at ≥24px or ≥18.66px bold; no rounding; applies to placeholder and muted text that carries information | browser | **blocker** |
| K10 | Non-text contrast | Input borders, focus indicators, state marks and functional icons ≥3:1 | browser | **blocker** |
| K11 | Links distinguishable | Body links ≥3:1 against surrounding text, or underlined | browser | standard |
| K12 | Text over photos | Contrast measured at the worst-case pixel region, or text sits on a scrim | browser | standard |
| K13 | Cross-client distinctiveness | Primary hue ≥30° from every other client in the same sector or area, or clearly different L/C | agency | standard |

## Layout

| ID | Rule | Pass/fail test | Checked by | Severity |
|---|---|---|---|---|
| L1 | No default AI hero | Fail if hero is centred AND has a pill badge above the h1 AND two adjacent equal-weight buttons | static | **blocker** |
| L2 | Limit identical card rows | ≤1 row per page of ≥3 identical sibling cards (icon + h3 + p) | static | standard |
| L3 | Section order derived from customer behaviour, not the template | Fail if order matches hero → features → logos/proof → testimonials → pricing → FAQ → CTA band | review | standard |
| L4 | No irrelevant or fabricated modules | Zero pricing grids, client-logo strips, bento dashboards or statistics the business cannot evidence | static | **blocker** |
| L5 | Spacing on a 4/8 scale | Every margin/padding/gap in {4, 8, 12, 16, 24, 32, 48, 64, 96, 128}px or tokens | static | standard |
| L6 | Section rhythm varies by role | Not every section has identical vertical padding | browser | standard |
| L7 | Deliberate asymmetry | ≥1 of the first three sections uses a non-centred, non-50/50 composition; ≤1 centred-text section outside hero and CTA | review | standard |
| L8 | Radius is a token decision | ≤2 radius values site-wide (plus pill for tags if justified) | static | standard |
| L9 | Not everything in a card | ≤50% of sections wrapped in card containers; shadows only on elevated or interactive elements | review | standard |
| L10 | Trades above the fold | Headline naming trade + area, tap-to-call, primary CTA, one trust signal; ≤5 services listed above the fold | browser | standard |

## Buttons and interaction

| ID | Rule | Pass/fail test | Checked by | Severity |
|---|---|---|---|---|
| B1 | Target size | All interactive targets ≥44×44 CSS px hit area at ≤768px; hard fail <24×24 without the spacing exception | browser | **blocker** |
| B2 | One unique primary style | Exactly one primary button style per view, not reused for other button types, consistent site-wide; secondary is outline/tonal, tertiary is a text link | review | standard |
| B3 | Descriptive, verb-first labels | Banned: Submit, Click here, Go, standalone Learn more/Read more; labels name the outcome ("Get a free quote", "Book a table", "Call 01234 567890") | static | standard |
| B4 | Consistent CTA wording | Primary CTA text identical on every page | static | standard |
| B5 | Hero CTA count | ≤1 primary + 1 secondary; for trades the secondary is the phone call | static | standard |
| B6 | Visible focus | No `outline: none/0` without a `:focus-visible` replacement; indicator ≥2px solid (≥3px inset) with ≥3:1 change contrast | static | **blocker** |
| B7 | Focus not obscured | With a sticky header, `scroll-padding-top` is set; keyboard tab-through never fully hides the focused element | static | **blocker** |
| B8 | Full state set | Every control has distinct hover, focus and active states; submit buttons have loading and disabled states and block double submission | browser | standard |
| B9 | Hover is never required | No content or action reachable only on hover | review | standard |

## Navigation

| ID | Rule | Pass/fail test | Checked by | Severity |
|---|---|---|---|---|
| N1 | Visible desktop navigation | At ≥1024px no hamburger; ≤7 top-level items | browser | standard |
| N2 | Combo navigation on mobile | Primary action (Call/Book/Quote) visible outside the hamburger | browser | standard |
| N3 | Labels with information scent | Concrete nouns from the offer ("Boiler repair", "Menu", "Areas we cover"); zero "Solutions"/"Explore" | static | standard |
| N4 | Sticky header is small and opaque | Opaque background; mobile height ≤72px | browser | standard |
| N5 | Phone in header | Trades: `a[href^="tel:+44"]` with visible number in the header on every page at 375px | static | standard |

## Imagery

| ID | Rule | Pass/fail test | Checked by | Severity |
|---|---|---|---|---|
| I1 | Every image carries information about this business (premises, team, product/food, completed work) | Fail purely decorative people imagery | review | standard |
| I2 | Banned generic imagery | Zero laptop-group, handshake, headset or hard-hats-over-blueprint stock; zero 3D blobs or abstract orbs | review | **blocker** |
| I3 | No AI-generated people for a real business | Zero synthetic people in hero, team or testimonial imagery | review | **blocker** |
| I4 | One consistent treatment for mixed-source images | Single tint, duotone, monochrome or grade applied site-wide | review | standard |
| I5 | Too few photos: photo spaces and a shot list, not a stripped-down design | If <3 usable real photos exist, keep the full layout with labelled photo spaces (I9) and issue the shot list; stock photos only fill spaces at launch, with the customer’s agreement | process | standard |
| I6 | Before/after pairs | Same framing and aspect ratio; slider keyboard-operable with alt text for both states | review | standard |
| I7 | Provenance scan | Flag filenames/metadata containing shutterstock, unsplash, AdobeStock or C2PA AI markers; flag any image reused across sections | static | standard |
| I8 | Alt text | Every `<img>` has `alt`; decorative uses `alt=""`; linked images without text have non-empty alt; no alt equal to filename, "image", "photo", "image of…" | static | **blocker** |
| I9 | Photo spaces say which photo goes there and never go live | Where the customer has supplied too few photos, a preview may hold designed photo spaces (`data-photo-slot`), each labelled with the shot it needs (at least 3 words, e.g. "Your photo · a finished bathroom"). Unlabelled spaces fail. The publish step refuses any site that still has a photo space | static | standard |

## Performance

| ID | Rule | Pass/fail test | Checked by | Severity |
|---|---|---|---|---|
| P1 | LCP image handled correctly | Hero is an `<img>` in server HTML (not CSS background or JS-injected), `fetchpriority="high"`, no `loading="lazy"`; ≤2 `fetchpriority="high"` per page | static | **blocker** |
| P2 | Lazy-load below the fold | Every below-fold image has `loading="lazy"`; carousel slides 2+ have `fetchpriority="low"` | static | standard |
| P3 | Reserve image space | 100% of `<img>` have width/height or a container `aspect-ratio` | static | standard |
| P4 | Modern formats | Photos via `<picture>` with AVIF → WebP → JPEG, width-descriptor `srcset` and `sizes`; logos and icons SVG | static | standard |
| P5 | Core Web Vitals on mobile | LCP ≤2.5s, INP ≤200ms, CLS ≤0.1 (p75 field data; lab as proxy pre-launch) | browser | **blocker** |
| P6 | Maps are lightweight | Map embeds lazy-loaded or behind a facade; Directions is a Google Maps link | static | standard |

## Motion

| ID | Rule | Pass/fail test | Checked by | Severity |
|---|---|---|---|---|
| M1 | Durations | UI transitions 100–400ms; hover/press ≤200ms; nothing ≥500ms except one deliberate hero moment | static | standard |
| M2 | Easing | Ease-out/decelerate for entering, ease-in/accelerate for exiting; no `linear` except progress and spinners | static | standard |
| M3 | No gated content | Body text, headings, prices, phone numbers and CTAs visible at first paint; reveals on supporting media only, fire once | browser | **blocker** |
| M4 | Banned motion fingerprint | Zero: fade-up on every section, staggered reveals on every grid, scroll-animated counters, marquee logo strips, parallax on >1 section or any parallax on mobile, custom cursor, animated blob background, typewriter headline | static | standard |
| M5 | Reduced motion respected | With `prefers-reduced-motion: reduce` emulated, nothing translates, scales, parallaxes or auto-scrolls; JS checks `matchMedia` | static | **blocker** |
| M6 | Pause control | Anything auto-moving for >5s (carousel, video background, marquee) has a visible pause | review | **blocker** |
| M7 | Compositor-only animation | Keyframes and transitions target only `transform` and `opacity`; no global `will-change` | static | standard |
| M8 | Lightweight motion stack | Prefer CSS and View Transitions; any animation JS ≤10kB gzip, loaded after LCP | static | standard |

## Conversion and forms

| ID | Rule | Pass/fail test | Checked by | Severity |
|---|---|---|---|---|
| F1 | Short enquiry forms | ≤6 visible inputs on lead forms (default 3–5) | static | standard |
| F2 | Visible labels | Every input has a `<label>` or `aria-labelledby`; fail placeholder-only labels | static | **blocker** |
| F3 | Mark required and optional | Required marked with asterisk + legend + `required`; optional fields say "(optional)" | static | standard |
| F4 | Inline, specific errors | Validate on blur; error text adjacent and linked via `aria-describedby`; entered data kept; focus moves to first error | browser | standard |
| F5 | Correct input types | `type=tel/email`, `autocomplete=name/tel/email/postal-code` | static | standard |
| F6 | Multi-step only when long | Steps only with 10–15+ fields; progress indicator; data kept on Back | review | standard |
| F7 | Useful success state | Confirms receipt, says what happens next and when, repeats the phone number, fires an analytics event | review | standard |
| F8 | UK GDPR/PECR | Privacy notice link by submit; marketing opt-in separate, unticked and optional; zero `checked` consent boxes | static | **blocker** |
| F9 | No consent checkbox merely to answer an enquiry | No mandatory consent tick on enquiry forms | static | standard |
| F10 | First screen does the job | At 375×667: H1 (service + location), primary CTA and phone number visible | browser | standard |
| F11 | CTA repetition | Primary CTA after each major section and at page end | review | standard |
| F12 | Trackable phone links | `tel:+44…` in E.164 format; click-to-call, WhatsApp and booking clicks fire analytics events | static | standard |
| F13 | WhatsApp is secondary | Never the only contact method; monitored hours shown | review | standard |
| F14 | Missed-call fallback for emergency trades | Callback form or stated reply time next to the phone CTA | review | standard |
| F15 | Restaurant essentials | Book, Menu (HTML, not PDF-only), Hours and Directions one tap from the home page on mobile | review | standard |
| F16 | Mobile sticky action bar | 1–2 actions, ≥44px targets, never covers content or cookie controls; A/B test before treating as fixed | browser | standard |

## Trust, legal and local SEO

| ID | Rule | Pass/fail test | Checked by | Severity |
|---|---|---|---|---|
| R1 | No invented reviews | Testimonials verbatim from a client-supplied source with source and date recorded; zero invented names, towns, star averages or counts; with fewer than 5 supplied reviews the testimonials section is left out, never padded | brief | **blocker** |
| R2 | No misleading review presentation | No 5-star-only filtering; aggregates show source and count ("4.9 on Google from 212 reviews") and are dated or live-linked; link to the full profile | review | **blocker** |
| R3 | No review incentives | No reward tied to reviews; a neutral "leave us a review" link only | review | **blocker** |
| R4 | No self-serving review schema | Zero `aggregateRating`/`review` markup for the business's own testimonials | static | standard |
| R5 | Company disclosures (limited companies) | Every-page footer shows registered name, company number, part of UK registered and registered office (not a PO Box), matching Companies House | static | **blocker** |
| R6 | Accreditation logos | Shown only with verified entitlement plus registration number, linked to the register; evidence stored in brief | brief | **blocker** |
| R7 | Food hygiene rating | Restaurants rated 4–5 show the FHRS badge or link to ratings.food.gov.uk | brief | standard |
| R8 | Consistent NAP and hours | Name, address, phone and hours identical across header, footer, contact page, schema and Google Business Profile | static | standard |
| R9 | LocalBusiness JSON-LD | Most specific subtype (array if several), `telephone` with +44, `geo` ≥5 decimals, `openingHoursSpecification`; `servesCuisine` and `menu` for restaurants | static | standard |
| R10 | Concrete trust details | Real team/premises photo, service area, years trading, insurance level and named guarantee shown where the brief supplies them | brief | standard |

## Process and brand system

| ID | Rule | Pass/fail test | Checked by | Severity |
|---|---|---|---|---|
| D1 | Per-client design contract | DTCG-format token file plus DESIGN.md (4–6 role colours with artefact source, fonts with rationale, layout idea, one signature detail) exists before build | process | standard |
| D2 | Tokens only | Stylelint: zero raw hex colours or px font sizes outside the token file | static | standard |
| D3 | Tell scanner | <6 AI tells per page and zero P0 failures | static | standard |
| D4 | Cross-client diff | Heading font, primary hue, radius and layout signature must not all match any existing client | agency | standard |
| D5 | Structural spec before generation | Section list, data density, asymmetry and responsive rules written before the agent generates layout | process | standard |
| D6 | Brief completeness gate | Owner voice samples, 5+ real reviews, services and price ranges, areas served, accreditation numbers, years trading, team names, hours source and ≥3 real photos (or the I5 fallback) present before build | process | standard |
| D7 | Living blocklists | Lexicon, font and palette blocklists versioned and reviewed each model generation | process | standard |

## Technical

| ID | Rule | Pass/fail test | Checked by | Severity |
|---|---|---|---|---|
| X1 | No console errors or uncaught script errors | Zero console errors and page errors while loading each page at every viewport | browser | **blocker** |
| X2 | No broken internal links, anchors or missing files | Every same-site link returns 2xx/3xx, every #anchor exists, and no page request fails with 4xx/5xx | browser | **blocker** |
| X3 | No serious or critical automated accessibility violations not covered by another rule | axe-core WCAG 2.2 AA run: zero serious or critical violations (colour contrast is reported under K9/K12) | browser | standard |

Sources for every rule are in `qa-rubric.json` and the research report `reports/Professional vs AI website design.md`.
