---
name: livearte-website-builds
description: Livearte's standard for designing, writing and building websites for UK small businesses (trades, restaurants, local and professional services). Use for every client brief, design contract, page build, rebuild or QA pass. It sets the workflow, the hard gates that block launch, and the rules that stop a site looking AI-generated.
---

# Livearte website builds

A Livearte site has to pass one test: someone who knows the business would recognise it, and someone who doesn't would believe it. AI-made sites fail because every decision falls back to the most common choice: the same hero, the same fonts, the same purple, the same "elevate your experience". This skill replaces each default with a decision you can trace to the client.

**The core rule: every word, number, colour, font and image must trace back to something in the brief.** If the brief doesn't have it, don't invent it. Put `[CLIENT TO SUPPLY]` in its place, which blocks launch, and list it in your hand-off.

## Files

| File | What it is | When to read it |
|---|---|---|
| `qa-rubric.json` | All 126 rules, each with its pass/fail test, severity and how it is checked | Before you start; QA marks you against it |
| `references/rules.md` | The same rules as a readable table (generated from the rubric) | When you need a threshold |
| `references/copywriting.md` | How to write the copy, with before/after examples | Before writing any words |
| `references/visual-system.md` | Type, colour, layout, imagery and motion | Before the design contract |
| `references/motion-kit.md` | The signature effects every site gets (hero entrance, photo curtain, light-catch buttons, pointer glow, ambient layer), ready to copy and QA-safe | Before building the hero |
| `references/conversion-and-trust.md` | CTAs, navigation, forms, legal text, reviews, local SEO | Before building pages |
| `references/sectors.md` | What trades, restaurants and professional services must show | With the brief |
| `references/house-benchmark.md` | LP Drainage (lpdrainage.co.uk), a site Livearte built: the minimum finish every site must reach, with its page order, measured design system, why it works and where to beat it | Before the design contract, and again before hand-off |
| `references/trade-design.md` | Measured design values from good trade sites: type sizes, palette structure, hero types, section order, components, word budget | Before the design contract and the build |
| `references/trade-playbook.md` | What the national trade firms do that small sites can copy honestly, what must never be copied, UK legal must-haves, and the tests before hand-off | Before writing copy for any trade |
| `blocklists.json` | Words, fonts, palettes and markers that fail automatically | When the checker flags something |
| `templates/DESIGN.md` | The per-client design contract | Fill it in before building |
| `templates/tokens.json` | The per-client design tokens (W3C DTCG format) | Fill it in with DESIGN.md |
| `templates/structure.md` | The page structure spec | Fill it in before building |

## Workflow

Do the steps in order. Each step needs the one before it.

1. **Check the brief is complete (rule D6).** You need: at least 3 pieces of the owner's own words, as writing samples or answers to the voice questions, or a call transcript (C17); any real reviews, with source and date (with fewer than 5, leave out the testimonials section, R1); services with price ranges; areas served; accreditation numbers; years trading; team names; where the opening hours come from; and at least 3 usable real photos. With fewer than 3 photos, use the type-led fallback (I5) and send the client the shot list in `references/visual-system.md`. If anything else is missing, stop and ask. Don't fill gaps.
2. **Write the design contract (D1).** Copy `templates/DESIGN.md` and `templates/tokens.json` into the project and fill them in:
   - 4 to 6 colours with set roles, where the primary colour comes from a client artefact (K5)
   - fonts justified against three personality adjectives taken from the brief (T11)
   - one layout idea
   - one signature detail
3. **Write the structure spec (D5).** Copy `templates/structure.md` and set out every page's sections, in an order based on how this business's customers decide (L3), not on a template.
4. **Check it against other clients (T12, K13, D4).** No two live clients in the same town and sector may share a heading font. Primary colours must be at least 30° of hue apart. Heading font, primary colour, radius and layout signature must never all match an existing client.
5. **Write the copy** following `references/copywriting.md`, in the owner's voice. Give every claim a brief field (C11). For trades, follow `references/trade-playbook.md`: publish prices with their fees, qualify every response time, link every badge and review score to its source, and never use the banned tactics listed there.
6. **Build** with Astro (static output) and plain CSS:
   - Colours and spacing come only from tokens (D2).
   - No Tailwind default palette, no shadcn defaults, and no animation libraries (M8).
   - Add the signature motion from `references/motion-kit.md`: the hero entrance, the photo curtain and the light-catch buttons on every site, plus the optional pointer glow and ambient layer where the sector suits them. Colour them from the client's tokens.
   - Mark the main call to action with `data-cta="primary"`.
   - **Meet the preview standard.** The home page must look at least as finished as LP Drainage, Livearte's house benchmark (`references/house-benchmark.md`), and the live preview on livearte.co.uk for the same trade, and should beat LP Drainage on the points that file lists. Use the measured values in `references/trade-design.md` (type sizes, palette, hero type, section order, word budget). A thin brief changes what the page *says*, never how finished it *looks*. As a minimum, the home page has:
     - an asymmetric hero: the H1 naming the trade and area, one call to action, the phone number, one trust signal, and a large photo (or photo space) with the photo curtain
     - a services section with each service numbered, named, described in a line from the brief and linked to its page, laid out as a list or an uneven grid, not three identical icon cards
     - at least three photos or photo spaces across the page, each in a fixed aspect ratio
     - one signature detail drawn from the business (a circular text badge with the CTA and trade, a big number such as years trading, the area drawn as a list of towns), set in the display face
     - a "how it works" or "what happens next" strip (see `references/trade-playbook.md`)
     - a proof section: reviews if there are any (R1), otherwise accreditations with their numbers, the guarantee and insurance
     - an area section, an about-the-owner section with a portrait photo space if there's no portrait, and a contact section with the short form and the phone number
     - at least three different section layouts and two background colours from the tokens, so the page has rhythm
     - for trades that take urgent or emergency work, an urgent-job box: a dark card that speaks to someone with the problem now, with the main number large and one practical tip (as LP Drainage's "Got a blocked drain right now?")
     - a promise strip under the hero: up to four promises, each with its condition ("Free quotes · Price agreed before we start")
     - the motion kit's hero entrance, button light-catch and nav underline
   - Leave out a section only when the brief gives nothing true for it, and say so in the hand-off. Missing photos never remove a section; they become photo spaces.
   - **Say each thing once (C22).** Each fact has one home on the page; a thin brief means fewer, fuller sections, never the same lines restated. See `references/copywriting.md`.
7. **Check your own work**, then fix every failure before hand-off:

   ```
   pnpm --filter @livearte/qa check dist --context brief-context.json
   ```

   Then look at the home page at 1440px and 375px next to `references/house-benchmark.md`. If any part looks emptier, flatter or more generic than the matching part of LP Drainage, fix it, and say in the hand-off where the site beats it.

8. **Hand off to QA.** Include:
   - the checker report
   - DESIGN.md
   - the structure spec
   - a list of every `[CLIENT TO SUPPLY]` marker
   - a provenance table that maps each factual claim on the site to its brief field

## Hard gates (blockers)

Any one of these stops launch. They are legal requirements, accessibility floors or obvious AI fingerprints. There is no partial credit.

- **No invented reviews, names, ratings or numbers** (R1, R2, R3, C11). This is a legal rule: the DMCC Act 2024 bans fake reviews, with CMA fines of up to 10% of turnover. Quote reviews word for word, with source and date. Show ratings with their source and count, e.g. "4.9 on Google from 212 reviews".
- **Limited companies show their registered name, company number, where they are registered and the registered office on every page** (R5).
- **Accreditation logos only with a verified registration number, linked to the register** (R6).
- **Forms:**
  - every field has a visible label (F2)
  - a privacy notice link sits by the submit button
  - the marketing opt-in is separate, unticked and optional (F8)
- **Accessibility:**
  - text contrast is at least 4.5:1 (K9), and other visual elements at least 3:1 (K10)
  - touch targets are at least 44×44px on mobile (B1)
  - focus is visible (B6) and never hidden under a sticky header (B7)
  - every image has real alt text (I8)
  - motion respects reduced-motion settings (M5) and has a pause control (M6)
  - nothing important appears only after an animation (M3)
- **Performance:**
  - the hero image is a real `<img>` with `fetchpriority="high"` and never lazy-loaded (P1)
  - mobile Core Web Vitals pass (P5)
- **No AI fingerprints:**
  - no indigo or violet default gradient (K1)
  - no centred hero with a pill badge and two buttons (L1)
  - no pricing grid, logo strip or bento grid the business can't back up (L4)
  - no stock or AI-generated people (I2, I3)
  - no chat leftovers or placeholder text (C13)

A page passes QA with **zero blocker failures and at most 5 standard failures** (D3). In practice, aim for zero.

## How rules are checked

Each rule in `qa-rubric.json` has a `method`:

- **static** (57 rules): `@livearte/qa` reads the built HTML and CSS, and runs on every build.
- **browser** (25): contrast, target sizes, Core Web Vitals, focus and hover states, above-the-fold content, console errors and broken links, measured in Chromium at three screen sizes.
- **brief** (7): provenance checks against the brief.
- **review** (24): the QA agent's judgement. Every verdict must quote the evidence.
- **agency** (3): uniqueness across Livearte's clients.
- **process** (8): workflow gates (this list).

A rule the checker couldn't run, for example because the brief is missing a field, is reported as **skipped**, never as passed.

## When you are unsure

- Between a safe default and a specific choice you can justify, pick the specific one and write the reason in DESIGN.md.
- If you can't justify any choice because the brief is thin, ask rather than guess.
- Never fix a failing rule by hiding content from the checker. QA reads the source and the rendered page.
- If a rule seems wrong for this client, say so in the hand-off with your reasoning. Don't quietly break it.
