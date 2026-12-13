# Website typography, colour and branding: professional vs AI-generated/templated

Research date: 13 Dec 2026. Source dates noted; older-than-2024 sources flagged [OLDER].

## Q1. Which fonts and pairings are overused in AI and template sites, and what do professional sites use instead?

### Takeaway
"Inter for everything" is the most-cited AI-design tell. The big template fonts by measured web share are Roboto, Open Sans, Poppins, Montserrat and Lato. The first wave of "fixes" (Space Grotesk, Geist, Instrument Serif, Fraunces) is now becoming a second-order AI default. Distinctiveness comes from a deliberate, brand-derived choice, often a less common foundry or Fontshare face, not from swapping in the next most popular free font.

### Cited Findings
- **Measured web prevalence (HTTP Archive Web Almanac 2024, share of sites, desktop/mobile):** Roboto 15.2%/2.7% (Android loads it locally, so mobile is undercounted), Open Sans 5.6%/6.8%, Poppins 4.7%/5.8%, Montserrat 3.3%/3.9%, Lato 3.2%/3.8%, Inter 1.0%/1.1%. Inter's rise is called "meteoric" and it is expected to reach the top 10. Lato is declining and has been overtaken by Poppins and Montserrat. — [Web Almanac 2024 Fonts](https://almanac.httparchive.org/en/2024/fonts)
- About 57% of desktop and 48% of mobile sites use Google Fonts. Variable fonts are on about 33–34% of sites, and 92% of them are served by Google Fonts. — [Web Almanac 2024 Fonts](https://almanac.httparchive.org/en/2024/fonts)
- **Anthropic's own guidance (12 Nov 2025):** it attributes generic AI output to "distributional convergence". Its example prompt says "Never use: Inter, Roboto, Open Sans, Lato, default system fonts". It notes that even with those instructions, models still converge on choices like Space Grotesk. Suggested directions: editorial (Playfair Display, Crimson Pro), technical (IBM Plex, Source Sans 3), distinctive (Bricolage Grotesque, Newsreader), and code-aesthetic (JetBrains Mono, Fira Code). — [Anthropic, Improving frontend design through Skills](https://www.claude.com/blog/improving-frontend-design-through-skills)
- **Second-order tells (2026):** the open-source "avoid-ai-design" catalogue (90 tells) flags Inter-for-everything. It also flags a "tasteful free font" set (Space Grotesk, Geist, Instrument Serif, Fraunces) and a font declared in CSS but never loaded. — [avoid-ai-design (GitHub, 2026)](https://github.com/funboy322/avoid-ai-design)
- DIXI (2026) names Inter and Geist as defaults of the AI stack (Tailwind, shadcn/ui and Lucide icons) but gives no measured font prevalence. — [DIXI agency, 2026](https://www.dixi.agency/blog/why-ai-websites-look-the-same)
- 925 Studios (2026) says an unchosen Inter signals "no typography decision" and calls it "the safest possible answer". It names no alternatives. It is an agency blog with a sales motive. — [925 Studios, AI slop tells](https://www.925studios.co/blog/ai-slop-design-tells)
- Several 2025–26 commentators say that banning Inter and purple makes models swap in the next most common font and accent, so the root fix is to make the design decisions explicitly. — [search synthesis incl. prg.sh](https://prg.sh/ramblings/Why-Your-AI-Keeps-Building-the-Same-Purple-Gradient-Website); [Joshua Snoddy](https://www.joshuasnoddy.com/blog/why-ai-websites-look-the-same/)
- **What design-curation sites show:** BGR (2026) reports that Typewolf data covers 3,000+ sites. The top font is Apercu (Colophon, a UK foundry), ahead of Futura and Helvetica Neue. — [BGR 2026](https://bgr.com/2238361/most-popular-web-font-2026/). Typewolf's "underused in 2026" list includes ITC Tiffany, Mrs Eaves, Filosofia, Granville, Plak, Supria Sans, ITC Stepp and Brothers. These are mostly paid or foundry faces. — [Typewolf](https://www.typewolf.com/top-10-favorite-fonts)
- Made Good Designs (2026) calls Editorial New (Pangram Pangram) one of the most-referenced fonts on Typewolf. — [madegooddesigns](https://madegooddesigns.com/popular-fonts/) (aggregator, lower confidence)
- SEO listicles name Inter alternatives such as Geist, Satoshi, Figtree, Manrope, IBM Plex Sans and General Sans. One wrongly lists General Sans as a Google Font; it is distributed via Fontshare. — [search results e.g. fontalternatives.com](https://fontalternatives.com/fonts/inter/) (low quality)

### Inferences
- **Rule (font blocklist, tiered):**
  - Tier A, never as the sole or default family: Inter, Roboto, Open Sans, Lato, Poppins, Montserrat, Arial/system-ui.
  - Tier B, allowed only with a written brand rationale and never two client sites in a row: Space Grotesk, Geist, Instrument Serif, Fraunces, Playfair Display, DM Sans, Manrope.
  - QA check: parse the computed `font-family` of h1, body and buttons, then flag Tier A hits and any Tier B hit without a rationale.
- **Rule (agency-level uniqueness):** keep a register of the font pairs used per client. No two live Livearte clients in the same town and sector should share a heading face.
- Montserrat with Open Sans and Poppins with anything are the measured "template" signature, because they are the most-used Google families after Roboto. They read as WordPress-theme defaults rather than AI-specific tells.
- Free sources with less saturation than the Google top 20 include Fontshare (Indian Type Foundry's free catalogue) and less common Google families. Paid foundry options with UK provenance include Colophon (Apercu), Dalton Maag and Commercial Type. Pricing, licences and the alternatives listed above were not verified in this research.

### Gaps
- No measured dataset of fonts on AI-generated sites, such as Lovable or v0 output. The only measured AI-pattern data (Krebs, cited by DIXI) covers gradients and purple, not fonts.
- Google Fonts Knowledge pages did not render, so its guidance on pairing and choosing is not captured.
- No direct Awwwards, SiteInspire or Godly font-frequency statistics found.

## Q2. Concrete type-scale rules

### Takeaway
Butterick gives the best-sourced concrete numbers: body 15–25px on the web, line spacing 120–145%, 45–90 characters per line, and 5–12% extra tracking on caps. Anthropic's guidance pushes for large contrast in size (about 3x jumps) and weight (100–200 vs 800–900) to avoid the timid hierarchy typical of AI output. Fluid type must use rem bounds to stay WCAG-safe.

### Cited Findings
- **Butterick, Practical Typography (key rules, undated living book, long-standing):** web body 15–25px; line spacing 120–145% of point size; average line length 45–90 characters including spaces; all caps and small caps get 5–12% extra letterspacing; always turn kerning on; use bold and italic sparingly and never together; all caps only for less than one line; centred text sparingly; paragraph indent of 1–4× the point size or 4–10pt paragraph spacing, never both; curly quotes, real ellipsis and proper dashes. — [Butterick summary of key rules](https://practicaltypography.com/summary-of-key-rules.html)
- **Anthropic (Nov 2025):** "High contrast = interesting". Pair display with monospace, or serif with geometric sans. Weight: "use extremes: 100/200 weight vs 800/900, not 400 vs 600". Size jumps of about 3x or more rather than 1.5x. — [Anthropic](https://www.claude.com/blog/improving-frontend-design-through-skills)
- **Fluid type (Smashing, Jan 2022 [OLDER]):** use `clamp(min, preferred, max)` with rem bounds and a rem term in the preferred value, because px "won't scale if a user changes their preferred font size". Pure vw sizing risks failing WCAG 1.4.4 (200% resize), so test at browser zoom. Fluid sizing suits display text but is pointless for body text, where min and max differ by only a few px. Worked example: `clamp(2.25rem, 2vw + 1.5rem, 3.25rem)` for 36–52px across 600–1400px viewports. — [Smashing Magazine](https://www.smashingmagazine.com/2022/01/modern-fluid-typography-css-clamp/)
- The avoid-ai-design catalogue flags uniform patterns such as `rounded-2xl shadow-lg` everywhere, and all-caps or mono "template labels" and `A · B · C` meta strings, as second-order tells. — [avoid-ai-design](https://github.com/funboy322/avoid-ai-design)

### Inferences (proposed testable rules; numbers outside Butterick and Anthropic are standard practice and not sourced here)
- Body text: computed font-size ≥ 16px (1rem) and ≤ 20px on mobile, 17–20px on desktop for content-heavy pages. This sits inside Butterick's 15–25px.
- Body line-height: 1.4–1.6, which is Butterick's 120–145% plus some screen tolerance. Display and h1 line-height: 1.0–1.2. QA flag: h1 line-height > 1.3 or body < 1.3.
- Measure: `max-width` of paragraph containers between 45ch and 75ch. Flag > 90ch, Butterick's upper bound.
- Caps labels: `letter-spacing` ≥ 0.05em whenever `text-transform: uppercase`. Large display text may take slight negative tracking (−0.01 to −0.03em). The negative-tracking range is unsourced.
- Scale: choose one modular ratio per brand. Use 1.2–1.25 for dense service sites and 1.333–1.5 for editorial or restaurant sites. h1:body ratio ≥ 2.5 on desktop to honour Anthropic's "≥3x" contrast spirit. The ratio values are unsourced common practice.
- Families: maximum 2 families, or 3 if one is mono or accent. Maximum 3–4 weights loaded. At least one pair of weights in use should differ by ≥ 300, e.g. 400 and 700+.
- Rem-only font sizes. Flag any `font-size` in px or pure vw.

### Gaps
- Could not retrieve the Google Fonts Knowledge type-scale article (it rendered empty). No sourced modular-ratio table or 2024–26 study on optimal body size was found.
- Evidence on 45–75 vs 45–90 characters: only Butterick (45–90) captured. The classic 45–75 figure (Bringhurst) is not sourced here.

## Q3. Typography and brand perception (serif vs grotesk; trades vs restaurants)

### Takeaway
Experimental evidence shows that typeface congruent with content shapes snap judgments of tone. Serif and sans are perceived differently (serif as more emotional, skilled or knowledgeable; sans as easier). Direct trust differences are small or non-significant. Sector conventions (trades = sturdy grotesk, restaurants = serif or expressive) are practitioner lore, not research findings.

### Cited Findings
- Hazlett et al. (2013) [OLDER] report two studies showing that a typeface congruent with content enhances on-screen communication, and that readers' snap judgments of emotional tone were influenced by typeface personality. — [Hazlett, Larson, Shaikh, Chaparro 2013 (Microsoft Research PDF)](https://microsoft.com/en-us/research/uploads/prod/2021/06/Hazlett-Larson-Shaikh-Chaparo-2013-two-studies-on-how-a-typeface-congruent-with-content-can-enhance-onscreen-communication.pdf)
- On a simulated banking site, serif and sans were the most trusted categories, with no significant difference between them. — [PMC9680897, serif vs sans e-commerce usability](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC9680897/)
- Serif faces elicit more emotion-laden adjectives. In survey work, serif is rated higher for "skillful/knowledgeable" and sans higher for making tasks seem easier. These come from search-summary level; original papers not opened. — [Frontiers in Psychology 2017](https://www.frontiersin.org/journals/psychology/articles/10.3389/fpsyg.2017.01229/full)
- Monotype's claim that humanist sans performs well for trust is a vendor case study, not a controlled experiment. — via search summary ([Creative Bloq](https://www.creativebloq.com/design/fonts-typography/the-psychology-of-fonts-how-fonts-make-you-feel))

### Inferences
- Rule: pick type for the brand's specific personality (from a client brief: e.g. "heritage, precise, warm, bold"), and record the rationale. Don't apply "trade = bold sans" mechanically; a congruence test matters more than category.
- Plausible defaults to vary from: trades get a sturdy grotesk or slab for credibility and legibility, with a humanist sans body. Restaurants and hospitality lean on characterful serifs or display faces for appetite and atmosphere. Professional services use a refined serif or humanist sans. Treat these as starting points to be differentiated, not templates. This is unsourced convention.
- QA: the brief must contain 3 personality adjectives, and the chosen heading face must be justified against them in one sentence.

### Gaps
- No peer-reviewed 2024–26 study found on font perception specifically for trades or restaurant websites. Effect sizes from the brand-personality-of-typeface literature were not verified.

## Q4. Colour patterns that mark a site as AI-made, and how professionals build distinctive palettes

### Takeaway
The signature AI tell is an indigo or purple gradient, tracing to Tailwind's indigo-500 defaults and shadcn palettes. Other tells are gradient headline text, glow orbs, reflexive glassmorphism and muted text failing contrast. "Tasteful" escapes (cream plus terracotta, near-black plus acid green, slate, espresso plus orange, beige) are now second-order tells. Professionals derive 4–6 role-assigned colours from something true about the client and use one dominant colour with sharp accents. OKLCH makes systematic scales predictable.

### Cited Findings
- **Measured (via DIXI, citing Adrian Krebs 2026):**
  - Across about 500 sites: gradient heroes 28%, shadcn/ui signature 23.5%, "VibeCode purple" accent 10.7%.
  - Of 1,590 Show HN launches scored against 16 AI patterns: 22% had 4+ patterns, 32% had 2–3, and 46% had 0–1. Automated scoring has a stated 5–10% false-positive rate.
  - Source: [DIXI agency 2026](https://www.dixi.agency/blog/why-ai-websites-look-the-same)
- **Stack adoption (HTTP Archive, Oct 2026):** shadcn/ui on 123,921 origins, up 192% year on year. Tailwind is on 8.6% of all sites, up from 2.3% in 2024. — [DIXI 2026](https://www.dixi.agency/blog/why-ai-websites-look-the-same)
- **Origin of the purple:** Tailwind UI components used `bg-indigo-500` buttons and `from-indigo-500 to-purple-600` gradients. — [DEV Community, Alan West](https://dev.to/alanwest/why-every-ai-built-website-looks-the-same-blame-tailwinds-indigo-500-3h2p). 925 Studios calls the indigo-to-purple gradient "the single loudest AI tell in 2026" and also flags dark heroes. — [925 Studios](https://www.925studios.co/blog/ai-slop-design-tells)
- **Anthropic:** avoid "clichéd color schemes (particularly purple gradients on white backgrounds)". "Dominant colors with sharp accents outperform timid, evenly-distributed palettes". Commit to one aesthetic and use CSS variables. — [Anthropic](https://www.claude.com/blog/improving-frontend-design-through-skills)
- **avoid-ai-design colour and component tells:**
  - Colour: purple/indigo gradient, gradient-filled headline text, untouched shadcn palettes, "one hue presented as two" or one-note palettes, orbs and bokeh blobs, muted text below WCAG AA.
  - Components: reflexive glass (`backdrop-blur`), icon-in-rounded-square.
  - Second-order: cream plus terracotta, near-black plus one acid-green or vermilion accent, slate, brown/espresso plus orange, beige/sand, "emerald fallback".
  - Its remedy is to write the direction down as 4–6 colours with roles, the typefaces, a layout idea and one signature detail, in a single DESIGN.md across pages. Test question: "would I have made this for any similar page?"
  - Scanner flags a template at ≥ 6 distinct tells per file.
  - Source: [avoid-ai-design](https://github.com/funboy322/avoid-ai-design)
- **OKLCH (Evil Martians, updated Sept 2025):**
  - L is perceptual lightness, so changing only L keeps hue stable, unlike HSL and LCH. That enables formula-generated palettes and relative-colour hover states such as `oklch(from var(--c) calc(l + 0.1) c h)`.
  - Backgrounds with L ≥ 0.87 work with black text, but lightness is not contrast, so check ratios with a contrast algorithm.
  - Supported in all browsers. P3 wide gamut is available. Chroma stays below about 0.37. Chrome and Safari clip out-of-gamut values, which can shift hue.
  - Source: [Evil Martians](https://evilmartians.com/chronicles/oklch-in-css-why-quit-rgb-hsl)
- **Radix 12-step scale roles:** steps 1–2 app backgrounds, 3–5 component backgrounds (normal, hover, pressed), 6–8 borders and focus rings, 9–10 solid fills, 11–12 text. Steps 11 and 12 are guaranteed to reach APCA Lc 60 and Lc 90 on step 2. Some step-9 hues (yellow, amber, lime, mint, sky) need dark text. — [Radix Colors](https://www.radix-ui.com/colors/docs/palette-composition/understanding-the-scale)
- **60-30-10:** an interior-decor heuristic with no documented origin and no empirical evidence. Decor writers themselves describe it as a guideline meant to be broken. No web or UI validation was found. — [Livingetc](https://www.livingetc.com/advice/is-the-60-30-10-rule-outdated); [Homebuilding](https://www.homebuilding.co.uk/home-improvements/60-30-10-rule)

### Inferences (proposed QA rules)
- **Colour blocklist:**
  - Flag any `linear-gradient` whose stops both have hue in roughly OKLCH 260–310 (indigo to violet).
  - Flag `background-clip: text` gradients on headings.
  - Flag `backdrop-filter: blur` unless justified.
  - Flag blurred radial "orb" elements.
  - Flag Tailwind default `indigo-*` or `violet-*` classes, or the shadcn default neutral palette unchanged.
  - Flag dark-mode neon accents (very high chroma on L < 0.2) unless the brief says nightlife or tech.
- **Palette derivation:** the primary hue must come from a client artefact (logo, van livery, shopfront, uniform, signage, local landscape). Record the source in the brand token file. Build the palette from 1 primary plus 1 accent plus a tinted neutral ramp (neutrals carry a small chroma of the primary hue, about 0.005–0.02), with semantic colours for status. Generate 10–12-step OKLCH ramps with Radix-style role assignment. Numbers are inference.
- **Proportion check:** measure rendered-pixel area by colour. Neutrals should dominate (roughly 60–80%), primary roughly 10–30%, and the accent usually under 10%. Treat 60-30-10 as a loose heuristic, not a law.
- **Agency uniqueness check:** compute the OKLCH hue distance between a new client's primary and every existing client's primary in the same sector or area. Require ≥ 30° hue difference or a clearly different L/C. Also avoid the second-order "tasteful" palettes unless the brand artefact genuinely dictates them.

### Gaps
- No peer-reviewed study on users identifying sites as AI-made from colour. Krebs' figures are secondhand via DIXI and auto-scored.
- Material 3 dynamic colour (HCT) docs were not fetched.
- No sourced data on glassmorphism prevalence.

## Q5. Credible evidence on colour psychology vs myth

### Takeaway
Colour-emotion associations are real and largely shared across cultures (r ≈ .88 across 30 nations), with national and linguistic variation. Behavioural effects such as "red increases attraction" and "colour drives 90% of judgments" are weak, inconsistent or garbled. Use colour for brand fit and distinctiveness, not to "trigger" behaviour.

### Cited Findings
- Jonauskaite et al. 2020, *Psychological Science* 31(10): 4,598 participants in 30 nations matched 20 emotions to 12 colour terms. Average pattern similarity was r = .88 (largely universal), but nation predicted associations beyond the universal pattern, and similarity was higher between linguistically and geographically close nations. — [Jonauskaite et al. 2020 PDF](https://biopen.bi.no/bi-xmlui/bitstream/11250/2761614/1/Jonauskaite_etal_2020_PsychScience.pdf)
- Elliot (2015) [OLDER] describes colour psychology as a young literature with weaknesses and urges "patience and prudence" about real-world application. The 2014 Annual Review similarly calls the field nascent and says moderators and generalisability need work before strong recommendations. — [Frontiers 2015](https://www.frontiersin.org/journals/psychology/articles/10.3389/fpsyg.2015.00368/full); [PubMed 23808916](https://pubmed.ncbi.nlm.nih.gov/23808916/)
- Red and attraction: a 2023 meta-analysis reports mixed results and a failed replication, and leans toward a small or possibly zero effect. — [PMC10480976](https://pmc.ncbi.nlm.nih.gov/articles/PMC10480976). BPS's *Psychologist* argues red's effects are inconsistent. — [BPS, Seeing red](https://bps.org.uk/psychologist/seeing-red)
- Labrecque & Milne 2012, *J. Academy of Marketing Science* 40(5) [OLDER]: four studies linking hue, saturation and value to brand personality, and colour to purchase intent. Secondary sources summarise it as blue linked with competence and red with excitement. Full text not verified. — [Springer DOI](https://link.springer.com/doi/10.1007/s11747-010-0245-y)
- **Myth:** "90% of snap judgments are based on colour". Singh 2006 (*Management Decision*) [OLDER] is a literature review. It says 62–90% of an assessment made within 90 seconds is based on colour, and itself calls the colour research contentious. The popular "90%" is a stripped-down version of that range. — [Emerald, Singh 2006](https://www.emeraldinsight.com/doi/abs/10.1108/00251740610673332)

### Inferences
- Rule: agents must not write "colour psychology" justifications like "blue = trust, so it converts" as decisions. Justify colour by brand source, sector differentiation, legibility and contrast. Broad associations (e.g. blue reads as competent and calm; warm saturated hues read as energetic) can inform tone, but not claims of conversion.
- Many local trades already use blue, so choosing blue for "trust" increases sameness. Distinctiveness against local competitors is the more defensible criterion.

### Gaps
- No 2024–26 field experiment found on website colour and conversion for small businesses.

## Q6. WCAG 2.2 contrast requirements

### Takeaway
- Text needs 4.5:1 (AA), or 3:1 for large text (≥ 24px regular or ≥ 18.5px/14pt bold).
- Meaningful UI component boundaries, states, focus indicators and icons need 3:1 against adjacent colours.
- AAA is 7:1.
- Thresholds are strict, with no rounding.

### Cited Findings
- **SC 1.4.3 Contrast (Minimum), AA:** text and images of text need 4.5:1. Large text (≥ 18pt ≈ 24px, or ≥ 14pt ≈ 18.5px bold) needs 3:1. Ratios are not rounded, so 4.499:1 fails. Exceptions: incidental text (inactive UI, pure decoration, invisible, or part of a picture) and logotypes. Brand guidelines do not exempt non-logo text. — [W3C Understanding 1.4.3](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html)
- **SC 1.4.6 Enhanced (AAA):** 7:1. — [W3C Understanding 1.4.3](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html)
- **SC 1.4.11 Non-text Contrast, AA:** 3:1 for visual information needed to identify UI components and states, and for meaningful graphics. This covers input borders (#AAA on white fails), focus indicators, checkbox and radio state marks, and functional icons. Exceptions: disabled components; unmodified browser focus styles; controls identified by text, which need no border, though their focus indicator must still comply; hover and visited changes. — [W3C Understanding 1.4.11](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html)
- **Links (1.4.1 via technique G183):** a link colour with ≥ 3:1 contrast against the surrounding body text is treated as satisfying "Use of Color". Otherwise use an underline or another non-colour cue. — [W3C Understanding 1.4.11](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html)
- Muted grey text failing AA is itself listed as an AI-template tell. — [avoid-ai-design](https://github.com/funboy322/avoid-ai-design)
- Radix guarantees APCA Lc 60 and Lc 90 for text steps. APCA is not the WCAG 2.2 conformance metric. — [Radix](https://www.radix-ui.com/colors/docs/palette-composition/understanding-the-scale)

### Inferences (QA checks)
- Automated check of every text node's computed colour against its effective background: body ≥ 4.5:1; ≥ 3:1 only if font-size ≥ 24px, or ≥ 18.66px and weight ≥ 700.
- Check input borders, focus rings and icon buttons at ≥ 3:1. Links in body copy need ≥ 3:1 against body text, or an underline.
- Text over photos (common in trades and restaurant heroes) must be measured against the worst-case pixel region, or put on a scrim.
- Placeholder and "muted" text also needs 4.5:1 if it conveys information.

### Gaps
- WCAG 2.4.13 Focus Appearance (AAA in 2.2) specifics were not fetched.

## Q7. How agencies keep each client's identity distinct and consistent

### Takeaway
The industry mechanism is brand or design tokens: a single source file of colour, type, spacing and radius decisions per client, consumed by every page and component. The W3C Design Tokens format reached a stable v1 (2025.10) in Oct 2025. For AI agents, a per-client written design contract (a DESIGN.md plus a tokens file) is the recommended way to prevent drift and default convergence.

### Cited Findings
- The W3C Design Tokens Community Group released its first stable specification, Format Module 2025.10, on 28 Oct 2025. Its FAQ describes it as v1 and safe for production. — [W3C DTCG announcement](https://w3.org/community/design-tokens/2025/10/28/design-tokens-specification-reaches-first-stable-version/); [Format Module 2025.10](https://www.w3.org/community/reports/design-tokens/CG-FINAL-format-20251028/); [designtokens.org](https://designtokens.org/)
- avoid-ai-design recommends one DESIGN.md as the contract across pages: 4–6 colours with roles, the typefaces, a layout idea and one signature detail. It lists design-system drift across pages as a tell. — [avoid-ai-design](https://github.com/funboy322/avoid-ai-design)
- Anthropic recommends committing to a cohesive aesthetic and centralising it in CSS variables. — [Anthropic](https://www.claude.com/blog/improving-frontend-design-through-skills)
- Evil Martians recommends centralising colours as custom properties and enforcing them with Stylelint (`color-no-hex`, modern function notation). — [Evil Martians](https://evilmartians.com/chronicles/oklch-in-css-why-quit-rgb-hsl)
- Consumer-trust context (US surveys via DIXI, 2026): 58% trust content less once they suspect AI, and 61.1% link website quality to product quality. Sources are Kinsta and Propeller Insights (n = 1,008). — [DIXI 2026](https://www.dixi.agency/blog/why-ai-websites-look-the-same) (secondhand; US only)

### Inferences
- **Proposed Livearte architecture:**
  - A shared structural base layer of spacing logic, accessibility primitives and component behaviour.
  - A per-client DTCG-format token file holding colour primitives in OKLCH, semantic roles, font families, weights and scale ratio, radius, shadow, and a "signature detail".
  - A per-client DESIGN.md recording rationale: brand source of the colour, three personality adjectives, and why the fonts were chosen.
- **QA gates:**
  - No raw hex or px font sizes outside the token file (Stylelint).
  - Every page uses only tokens.
  - Run the avoid-ai-design-style scanner and require fewer than 6 tells, with zero P0s.
  - Cross-client diff: heading font, primary hue (≥ 30° apart in the same sector or locale), radius value and layout signature must not all match any existing client. Agencies drifting into a house look is the main risk with shared component libraries. This is an inference; no source quantified it.

### Gaps
- No published case studies were found of agencies with multi-client token systems (e.g. white-label theming) describing differentiation metrics. Godly, SiteInspire and Awwwards examples were not sampled systematically in this pass.
