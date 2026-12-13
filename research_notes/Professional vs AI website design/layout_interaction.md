# Layout, Visual Hierarchy, Buttons, Navigation and Interaction: Professional Agency Work vs Predictable AI-Generated Layouts

Research date: 2026-12-13. Scope: notes for turning into testable layout/interaction rules and QA checks for AI agents building sites for Livearte (UK agency; clients are trades, restaurants, local services, SMEs).
Source-quality note: Most "AI sameness" critiques are opinion or vendor blog posts (often from agencies or tools selling an alternative), not systematic studies. The standards bodies (W3C, Apple, NN/g, Baymard) are the hard sources. Older sources are flagged [OLDER].

---

## 1. What is the "default AI website" structure? (2024–2026 critiques)

### Takeaway
Critics converge on one recognisable skeleton: centred hero (often Inter font, pill badge above headline, two side-by-side buttons, purple/indigo gradient or glow), a three-identical-card feature row with centred icons, logo/social-proof strip, testimonials, pricing grid, FAQ, CTA band, footer, all in uniformly rounded cards (`rounded-2xl`, `shadow-lg`, `p-6`). Anthropic itself names the cause "distributional convergence". Changing colour or font alone does not remove the tell because the *structure* is the signature.

### Cited Findings
- Anthropic (12 Nov 2025): without guidance a landing page will "almost always conform to Inter fonts, purple gradients on white backgrounds, and minimal animations"; this makes AI interfaces "immediately recognizable—and dismissible". Cause: models "predict tokens based on statistical patterns in training data" and "safe design choices" dominate web training data ("distributional convergence"). — [Anthropic/Claude blog, Improving frontend design through Skills](https://claude.com/blog/improving-frontend-design-through-skills)
- Anthropic's anti-slop guidance: avoid "predictable layouts and component patterns" and "cookie-cutter design that lacks context-specific character"; avoid Inter, Roboto, Open Sans, Lato, system fonts; use extreme weight contrast ("100/200 weight vs 800/900, not 400 vs 600"); "Dominant colors with sharp accents outperform timid, evenly-distributed palettes"; motion: "one well-orchestrated page load with staggered reveals" rather than scattered micro-interactions. Also warns Claude re-converges on new defaults (e.g. Space Grotesk). — [Claude blog](https://claude.com/blog/improving-frontend-design-through-skills)
- A secondary report says Anthropic rewrote the frontend-design skill in 2026 to limit boldness to one area rather than pushing on every axis; NOT verified against Anthropic's repo. — [DEV, kenimo49](https://dev.to/kenimo49/anthropic-rewrote-frontend-design-skill-3-ai-design-cliches-named-with-hex-codes-22m4)
- Catalogue of "vibe-coded" tells: purple-to-blue gradients (hero or glows behind cards); centred hero in Inter with small pill badge above headline; three identical cards in a row each with a centred icon; same section order every time (hero, features, social proof, pricing, FAQ, footer); heavily rounded corners, identical drop shadows, frosted-glass panels; emoji as icons; all-caps section labels; copy like "Empower/Unlock/Transform"; class fingerprints `indigo-600`, `slate-900`, `rounded-2xl`/`rounded-3xl`, `shadow-lg` with `p-6`. Warns "avoid purple" just shifts the model to another cluster (cream, serif, terracotta). Undated, written in 2026. — [CodeMySpec](https://codemyspec.com/blog/vibe-coded-websites-look-the-same.md)
- Structural tells (Maxim Gerasimov, DEV): centred display headline over subhead, sometimes a pill/version badge; two side-by-side buttons; three-card feature strip with uniform padding and heights; bento grids filled with fake dashboards, latency charts, status pills; social-proof strips, feature matrices, pricing blocks added even where irrelevant; hero gradients, radial glows, hairline borders, uniform `rounded-lg`; Inter / Plus Jakarta Sans / Geist Mono; indigo/emerald palettes. Causes: starter repos/tutorials repeat skeletons; clones of Stripe/Vercel/Linear; Tailwind + shadcn/ui/Radix defaults fix padding, radii and grid symmetry before content exists; preference tuning rewards "safe boxes" that don't clip; early choices (centred hero, 3-card row) make similar later sections likelier; skin-only changes leave skeleton intact. Fixes: constraint-first structural spec (exact sections, data density, asymmetry, responsive rules) before generating; override component defaults; remove fabricated metrics/widgets; test long strings/narrow viewports. — [DEV Community, Gerasimov](https://dev.to/maxgeris/why-ai-generated-sites-look-alike-and-which-design-patterns-libraries-and-examples-shape-their-3cej)
- "Ten different color palettes, font pairings, and hero gradients can still hide the exact same skeleton: a centered display headline over a subhead, two side-by-side buttons, a three-card feature strip." (paraphrased in search summary of DEV/GDG piece) — [DEV Community, GDG](https://dev.to/gdg/why-ai-websites-all-look-the-same-and-how-to-build-something-different-1gan)
- Small-business variant of the AI look (agency perspective, page modified Dec 2026): oversized hero image with gradient overlay; three-column "Why Choose Us" with rounded icons; testimonial slider; default-blue CTA button; three line icons in a row (shield, clock, checkmark); stock photos (smiling teams, handshakes, hard hats over blueprints); vague copy; headlines saying what the business does rather than why choose it. Recommendations: lead with a differentiator; real photos of team/work/location; "name-swap test" (if a competitor's name fits your About page, rewrite); order sections and place contact details by how customers actually behave, not by template. — [ACS Creative](https://www.acscreative.com/insights/ai-generated-websites-all-look-the-same/)
- InterfaceKit: missing product decisions get replaced by familiar layout/styling/content defaults; cautions that a familiar design does not prove AI made it, human templates also repeat. — [InterfaceKit blog](https://blog.interfacekit.io/why-ai-generated-websites-all-look-the-same)
- Anti-slop UI skill lists indigo-to-purple or blue-to-cyan gradient backgrounds as the top tell and flags overuse of large border radius on cards, buttons and inputs. — [sharedcontext.ai anti-slop-ui](https://sharedcontext.ai/skills/external/awaken7050dev/anti-slop-ui)
- Other named tells: blurred purple radial glow behind hero; glassmorphism-bordered bento grids ("The AI frontend look is the new Bootstrap 2012"). — [JavaScript in Plain English (Medium, member-only)](https://javascript.plainenglish.io/the-ai-frontend-look-is-the-new-bootstrap-2012-why-every-vibe-coded-ui-looks-identical-82ae056918dd); Product Hunt commenters call purple gradient + pill badges + emoji "a kind of uniform" / "the vibe coder aesthetic" — [Product Hunt, Opale UI](https://www.producthunt.com/p/opale-ui)
- Counterpoint: HN commenters compare the look to 2010s startup/SaaS templates, i.e. it is an inherited human trend, not uniquely AI. — [HN thread](https://hn.svelte.dev/item/45622944)

### Inferences
- The "default AI website" is primarily a *structural* fingerprint (section order + symmetric centred composition + identical card repetition), secondarily a *surface* fingerprint (gradient, Inter, radius/shadow tokens). QA must check both; colour/font swaps alone are insufficient.
- Candidate automated "slop detectors" (testable): (a) hero text-align centre AND pill/badge element above h1 AND exactly two adjacent buttons; (b) any row of 3 sibling cards with identical dimensions, each containing icon + h3 + p; (c) section order matches hero→features→logos/social proof→testimonials→pricing→FAQ→CTA band; (d) >60% of sections wrapped in elements with same radius ≥16px and same box-shadow; (e) linear/radial gradient in hero using indigo/violet/purple hues; (f) font-family Inter/Geist/Plus Jakarta as sole family; (g) emoji used as icons; (h) presence of pricing grid/logo strip/fabricated stats on a business that doesn't sell plans or has no such clients. Thresholds are proposals, not sourced standards.
- For trades/restaurants the relevant "AI default" is the ACS list (gradient-over-stock hero, "Why Choose Us" 3 icons, slider testimonials, generic stock), more than the SaaS bento/pricing variant. A SaaS pricing grid on a plumber's site is a strong slop signal.

### Gaps
- No quantitative study found measuring prevalence of these patterns in AI-generated vs human sites.
- YC "Design experts review vibe-coded websites" video summary was unavailable (Recapio closed Dec 2026); not used.

---

## 2. Grids, asymmetry, white space, section rhythm, spacing scales, image placement

### Takeaway
Professionals establish a consistent grid and spacing scale (8px base with 4px half-step is the dominant convention) and then deliberately break or vary it (spans, compound grids, asymmetric splits) for emphasis. Sameness comes from the default 12-column symmetric split being used everywhere, not from grids per se. Evidence base here is thinner and mostly older or vendor-written.

### Cited Findings
- 8pt system: size and space elements in multiples of 8px with 4px as half-step for small pieces (icons, small text). — [LS Graphics, Why 8pt Grid](https://www.ls.graphics/blog/why-8pt-grid-the-math-behind-clean-ui); [UX Planet](https://uxplanet.org/everything-you-should-know-about-8-point-grid-system-in-ux-design-b69cb945b18d)
- Atlassian's design system builds spacing on an 8px base unit with a limited set of tokens for consistency. — [Atlassian Design, Spacing](https://atlassian.design/foundations/spacing)
- Grid mastery precedes creative breaks: establish visual rhythm, then interrupt it for effect; join column areas to create larger display spaces. [OLDER, 2008] — [Smashing Magazine](https://www.smashingmagazine.com/2008/03/grid-based-design-six-creative-column-techniques/)
- Andy Clarke's "Inspired Design Decisions" draws editorial print ideas into web layouts, e.g. adding one extra narrow column to a conventional grid. [OLDER, 2019] — [Smashing Magazine, Avaunt Magazine](https://smashingmagazine.com/2019/06/inspired-design-decisions-avaunt-magazine)
- Critique that every web layout reaches for an identical 12-column symmetrical grid; CSS Grid makes 11 columns as easy as 12. [undated] — [Creative Bloq, 6 web layout myths busted](https://www.creativebloq.com/features/6-web-layout-myths-busted)
- Compound grids (3+4, 4+5) as alternatives to 12 columns, producing less predictable column rhythms. [OLDER] — [Stuff & Nonsense, 3+4 compound grid](https://stuffandnonsense.co.uk/blog/how-a-3-4-compound-grid-can-improve-on-12-columns/); [4+5 compound grid](https://stuffandnonsense.co.uk/blog/using-a-4-5-compound-grid/)
- A parent grid can hold a consistent framework while selected items span multiple tracks to break the repeated pattern without abandoning it. — [Elegant Themes](https://www.elegantthemes.com/blog/divi-resources/how-to-design-cool-asymmetrical-layouts-with-the-new-grid-editor)
- Gerasimov's fix list explicitly calls for specifying "asymmetry" and overriding uniform card padding/radii/grid symmetry. — [DEV Community](https://dev.to/maxgeris/why-ai-generated-sites-look-alike-and-which-design-patterns-libraries-and-examples-shape-their-3cej)

### Inferences
- Testable spacing rule: all margin/padding/gap values in the CSS should come from a token scale on a 4/8 base (e.g. 4, 8, 12, 16, 24, 32, 48, 64, 96, 128). QA: grep computed spacing values; flag any not in scale.
- Rhythm rule (proposal): section vertical padding should vary by role (e.g. tight for proof strips, generous for key story sections), not a single uniform `py-24` on every section; uniform section padding is part of the "template" feel.
- Asymmetry rule (proposal): at least one of the first three sections should use a non-50/50, non-centred composition (e.g. 7/5 or 8/4 split, offset image, text left-aligned with image bleeding to edge). Max one centred-text section per page outside hero/CTA.
- Card repetition rule (proposal): no more than one row of ≥3 identical cards per page; vary card sizes or switch to list/table/photo-led layout for others.

### Gaps
- Could not retrieve Refactoring UI's own text (spacing scale, "start with too much white space" etc.); not cited. Recommend sourcing from the book directly.
- No 2024–2026 Smashing article on editorial grids found; sources above are older.
- No sourced numbers for section spacing ratios or image placement (e.g. F/Z patterns) were gathered in this pass.

---

## 3. What award-winning and strong small-business sites do differently

### Takeaway
Direct evidence from Awwwards/SiteInspire/Godly/Land-book analysis was NOT obtained in this pass. The sourced differences for small businesses are content- and behaviour-led: real photography, differentiated headlines, section order matched to customer behaviour, contact/call prominence, and fewer items above the fold.

### Cited Findings
- Strong small-business sites: lead with a differentiator competitors can't claim; real photos of team/work/location; local first-hand copy; consistent brand colours/type instead of template defaults; name-swap test; order sections and place contact details according to customer behaviour. — [ACS Creative](https://www.acscreative.com/insights/ai-generated-websites-all-look-the-same/)
- Home-services sites commonly list 10–12 services above the fold (a mistake); above-the-fold essentials are a clear headline, service area, obvious CTA, trust badges and reviews (Mandelyn Miller, Hook Agency, Mar 2026). — [Hook Agency](https://hookagency.com/blog/home-services-mobile-ux-mistakes/)
- Same source cites 53% of mobile users abandoning pages slower than 3s and oversized hero images/bloated page builders as common causes (secondary statistic; original not verified). — [Hook Agency](https://hookagency.com/blog/home-services-mobile-ux-mistakes/)
- Gerasimov: anchor layouts to real artefacts (the actual product, real outputs); drop fabricated metrics. — [DEV Community](https://dev.to/maxgeris/why-ai-generated-sites-look-alike-and-which-design-patterns-libraries-and-examples-shape-their-3cej)

### Inferences
- For Livearte clients, the "real artefact" equivalent is: photos of actual jobs (before/after), the actual menu, the actual service area map, real review text with names/locations, accreditation logos (Gas Safe, NICEIC, TrustMark, Food Hygiene Rating). Rule: hero must contain either a real photo of the business's work/premises/food or a real proof element; no stock-photo hero.
- Above-the-fold QA for trades: headline naming trade + area, phone (tap-to-call), primary CTA, one trust signal; ≤5 services listed above the fold.

### Gaps
- No structured analysis of Awwwards/SiteInspire/Godly/Land-book winners' page structure was gathered; any claims about them would be unsourced. Recommend a follow-up crawl/visual audit.

---

## 4. Buttons: sizing, padding, touch targets, hierarchy, placement, CTAs per view

### Takeaway
Hard floors: WCAG 2.2 AA 24×24 CSS px (with spacing exception); WCAG AAA/recommended 44×44; Apple 44×44pt; Material 48×48dp; NN/g ~1cm×1cm; Baymard 7mm×7mm. A defensible agency rule: all interactive targets ≥44×44 CSS px on mobile (hit area, not necessarily visual), never below 24×24. One visually unique primary button style per view, used consistently.

### Cited Findings
- WCAG 2.2 SC 2.5.8 Target Size (Minimum), AA: targets at least 24×24 CSS px. Undersized targets pass if a 24px-diameter circle centred on each target doesn't intersect another target or another undersized target's circle (e.g. 20×20 buttons with 4px gap pass; with no gap fail). Exceptions: spacing, equivalent control, inline (in sentences), user-agent controls, essential. SC 2.5.5 Target Size (Enhanced) uses 44×44 CSS px; W3C encourages aiming for it on important controls. — [W3C Understanding 2.5.8](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html)
- Apple HIG: buttons need a hit region of at least 44×44pt (60×60pt on visionOS). — [Apple HIG Buttons](https://developer.apple.com/tutorials/data/design/human-interface-guidelines/buttons.md); "Create controls that measure at least 44 points x 44 points" — [Apple Design Tips](https://developer.apple.com/design/tips)
- Hit area can be expanded beyond visible bounds. — [Deque iOS Touch Target Size](https://docs.deque.com/devtools-mobile/2025.7.2/en/ios-touch-target-size)
- Material: 48×48dp minimum touch target (Material 3 Expressive implementations enforce 48×48 even on XS/S buttons, e.g. 40×40 visual with 48×48 target). Older Material 1: 36dp button height with 48dp touch target [OLDER]. Official M3 spec page could not be read in this pass; values come from Compose/Flutter implementations. — [button_m3e (pub.dev)](https://pub.dev/documentation/button_m3e/latest/); [icon_button_m3e](https://pub.dev/documentation/icon_button_m3e/latest/); [Material 1 Buttons](https://m1.material.io/components/buttons.html)
- NN/g: touch targets at least 1cm×1cm. — [NN/g Touch Target Size](https://www.nngroup.com/articles/touch-target-size/)
- Baymard (updated 4 Jun 2026): 7mm×7mm minimum hit area reduces mis-taps; 48% of ecommerce sites fail on at least one of four primary-button elements (unique styling, prominence, consistent placement, descriptive microcopy); keep button count low; when several buttons exist make the primary more prominent and separate it; primary style should be unique (not reused on other buttons) and consistent site-wide; labels must be descriptive because users rely on colour/placement and skip text (e.g. "Continue to Review Page"); keep primary buttons in a consistent location. — [Baymard, Button Design](https://baymard.com/learn/button-design)
- Default-blue CTA button is part of the generic AI/template look. — [ACS Creative](https://www.acscreative.com/insights/ai-generated-websites-all-look-the-same/)
- Two side-by-side hero buttons is a named AI skeleton tell. — [DEV, Gerasimov](https://dev.to/maxgeris/why-ai-generated-sites-look-alike-and-which-design-patterns-libraries-and-examples-shape-their-3cej)

### Inferences
- Testable rules (proposed): (1) every `a`, `button`, `input[type=submit]`, `tel:` link ≥44×44 CSS px hit area at ≤768px viewport; hard fail <24×24 without spacing exception. (2) Exactly one primary button style per viewport; secondary = outline/tonal; tertiary = text link. (3) Primary label is a specific verb phrase ("Get a free quote", "Book a table", "Call 01234 567890"), not "Learn more"/"Get started". (4) Hero: max one primary + one secondary; for trades the secondary should usually be the phone call, not a generic "Learn more". (5) Primary CTA colour must be a brand colour not used for other button types.
- Padding ratio: no sourced number found; common practice (unsourced) is horizontal padding ~2× vertical. Treat as a gap / house decision.

### Gaps
- Official Material 3 button specs (height 40dp, padding 24dp, full-radius shape, state-layer opacities) not confirmed from m3.material.io in this pass.
- No authoritative source for "CTAs per view" count beyond Baymard's "keep low" and one prominent primary.

---

## 5. Hover, focus, active states, micro-interactions, focus visibility

### Takeaway
Every interactive element needs distinct normal/hover/focus/active (+loading/disabled where relevant) states. WCAG 2.4.7 (AA) requires visible focus; 2.4.11 (AA, new in 2.2) requires the focused element not be entirely hidden by author content such as sticky headers; 2.4.13 (AAA) defines a measurable indicator: area ≥ 2px perimeter, ≥3:1 change contrast. Motion: one orchestrated entrance beats scattered micro-interactions.

### Cited Findings
- 2.4.13 Focus Appearance (AAA): indicator area ≥ a 2 CSS px thick perimeter of the unfocused component (formula 4h+4w; 90×30 button → 480px²), and those pixels must have ≥3:1 contrast between focused and unfocused states. Solid 2px outline is simplest; an inset indicator needs 3px. 2.4.7 Focus Visible requires an indicator exist; 2.4.13 sets its minimum visibility. — [W3C Understanding 2.4.13](https://www.w3.org/WAI/WCAG22/Understanding/focus-appearance.html)
- 2.4.11 Focus Not Obscured (Minimum), AA: focused component must not be entirely hidden by author-created content; sticky headers/footers/non-modal dialogs that fully cover it fail (F110); partial coverage passes AA (AAA 2.4.12 requires full visibility). Sufficient technique C43: CSS `scroll-padding`. Semi-transparent overlays can pass 2.4.11 but fail 1.4.11 Non-text Contrast. — [W3C Understanding 2.4.11](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html)
- Baymard button states: Normal, Focus (essential for keyboard accessibility), Hover (desktop only), Active (moment of click/tap), Progress/loading, Disabled (pair with an explanation/tooltip). — [Baymard](https://baymard.com/learn/button-design)
- Anthropic: prefer CSS-only motion; "one well-orchestrated page load with staggered reveals" over scattered micro-interactions. — [Claude blog](https://claude.com/blog/improving-frontend-design-through-skills)
- NN/g on headers: avoid animation where possible; partially persistent headers should slide in over ~300–400ms after a few pixels of upward scroll; avoid "stalker" menus that drift in after a delay. [OLDER, Apr 2021] — [NN/g Sticky Headers](https://www.nngroup.com/articles/sticky-headers/)

### Inferences
- Testable rules: (1) no `outline: none`/`outline: 0` without a replacement `:focus-visible` style; (2) `:focus-visible` outline ≥2px solid (or ≥3px inset) with ≥3:1 contrast vs adjacent/unfocused colours; (3) if a sticky header exists, `html { scroll-padding-top: <header height> }` present; Playwright check: tab through page and assert each focused element's bounding box is not fully covered by the header; (4) hover must not be the only way to reveal info/actions (hover is desktop only); (5) active/pressed state visually distinct (e.g. darker/translate); (6) submit buttons show loading state and prevent double submit; (7) respect `prefers-reduced-motion`.

### Gaps
- `prefers-reduced-motion` and animation duration guidance (e.g. 150–300ms for UI transitions) not sourced in this pass.
- Material 3 state-layer opacity values (hover/focus/pressed) not confirmed.

---

## 6. Navigation: item count, mobile patterns, sticky headers, click-to-call, labels

### Takeaway
Visible (or combo) navigation beats fully hidden hamburger navigation for discoverability (NN/g, older study). Keep top-level items roughly 5–7 with specific, information-scented labels. Sticky headers must be small, opaque and not obscure focus. For trades, the phone number should be a `tel:` link visible in the header on every page and in a sticky mobile call bar.

### Cited Findings
- NN/g hidden-navigation study [OLDER, Dec 2015 test, 2016 pub, 179 participants, 6 sites]: hidden navigation less discoverable; desktop use 27% hidden vs 48% visible / 50% combo; mobile 57% hidden vs 86% combo; people significantly more likely to use navigation when all or some options are visible. (Some figures via secondary summaries; verify against NN/g original.) — [NN/g Hamburger Menus](https://www.nngroup.com/articles/hamburger-menus/); [NN/g Find Navigation on Mobile](https://www.nngroup.com/articles/find-navigation-mobile-even-hamburger/); [NN/g Desktop](https://www.nngroup.com/articles/find-navigation-desktop-not-hamburger/)
- NN/g later found most users recognise the hamburger icon as a hidden menu; it can work if implemented thoughtfully. — [NN/g Hamburger Icon Recognizability](https://www.nngroup.com/articles/hamburger-menu-icon-recognizability/)
- Item count: NN/g says there's no magic "7"; 4 factors determine size. Other guides: 3–8 items (Stanford), 5–7 top-level (Carleton). — [NN/g video](https://www.nngroup.com/videos/number-items-navigation-menu/); [Stanford UIT](https://uit.stanford.edu/blog/5-steps-designing-modern-website-navigation); [Carleton](https://carleton.ca/cutheme-docs/intermediate-training/intermediate-training-module-4-site-organization/menu-best-practices/)
- Labels must not be too broad, narrow, vague, ambiguous or overlapping; use strong information scent; avoid vague/clever labels. — [NN/g Category Names Suck](https://www.nngroup.com/articles/category-names-suck/); [NN/g Menu Design](https://www.nngroup.com/articles/menu-design/)
- Sticky headers [OLDER, 2021]: keep as small as possible while readable/tappable (≥1cm targets, ~16pt text on touch); opaque background contrasting with content (translucent headers reduce contrast); minimal animation; don't obscure content; confirm the header actually helps. — [NN/g Sticky Headers](https://www.nngroup.com/articles/sticky-headers/)
- Click-to-call for local services (vendor/agency sources): number in header on every page; sticky top or bottom call bar on mobile; wrap every instance in `tel:`; repeat number at end of major sections and footer; prefer local number over 0800 for trust; use call tracking. Claimed uplifts (e.g. "200%", "10–15× better than forms") are vendor marketing without primary studies — do not cite as fact. — [ClicksGeek](https://clicksgeek.com/need-more-phone-calls-from-website/); [CallRail](https://www.callrail.com/blog/optimize-your-website-to-get-more-phone-calls); [Robben Media](https://robbenmedia.com/how-to-increase-calls-from-location-pages-essential-strategies-for-local-business-success/)
- Contractor sites commonly fail with tiny header numbers, shrinking buttons, no sticky call bar; call button should sit where the thumb rests. — [Hook Agency, Mar 2026](https://hookagency.com/blog/home-services-mobile-ux-mistakes/)
- Gerasimov notes AI nav default: top bar with wordmark (+ GitHub star counter in dev tools). — [DEV](https://dev.to/maxgeris/why-ai-generated-sites-look-alike-and-which-design-patterns-libraries-and-examples-shape-their-3cej)

### Inferences
- Testable rules: (1) desktop top-level nav ≤7 items, no hamburger on desktop ≥1024px; (2) mobile: hamburger acceptable only if the primary action (Call / Book / Quote) stays visible outside it (combo nav); (3) trades: header contains `a[href^="tel:"]` with visible number on all pages; mobile has a sticky call/quote bar with targets ≥44px; restaurants: "Book a table" and "Menu" visible without opening menu; (4) labels use concrete nouns from the client's offer ("Boiler repair", "Menu", "Areas we cover") not "Solutions"/"Explore"; (5) sticky header ≤ ~64–72px on mobile (proposal, unsourced number), opaque background, `scroll-padding-top` set; (6) phone number formatted UK style and as local number where available.

### Gaps
- NN/g original hamburger figures partly via secondary summaries; the study is ~10 years old.
- No independent (non-vendor) data on click-to-call conversion uplift found.
- No sourced optimal sticky-header height in px.

---

## 7. Corner radius and shadow conventions: when rounded cards look generic

### Takeaway
No authoritative standard says what radius is "correct"; the critiques say the generic signal is *uniformity and excess*: the same large radius (`rounded-2xl/3xl`) and same soft shadow (`shadow-lg`) applied to every card, button and input, plus frosted glass and hairline borders. Sourcing here is weak (blogs and a community skill).

### Cited Findings
- Tells include heavily rounded corners, identical drop shadows, frosted glass panels; Tailwind fingerprints `rounded-2xl`/`rounded-3xl`, `shadow-lg` with `p-6`. — [CodeMySpec](https://codemyspec.com/blog/vibe-coded-websites-look-the-same.md)
- Overuse of large border radius on cards, buttons and inputs flagged as a tell. — [sharedcontext.ai anti-slop-ui](https://sharedcontext.ai/skills/external/awaken7050dev/anti-slop-ui)
- Uniform `rounded-lg` radii, hairline borders, glows; component defaults fix radii before content is written; override where the content needs. — [DEV, Gerasimov](https://dev.to/maxgeris/why-ai-generated-sites-look-alike-and-which-design-patterns-libraries-and-examples-shape-their-3cej)
- Glassmorphism-bordered bento grids as AI tell. — [JavaScript in Plain English](https://javascript.plainenglish.io/the-ai-frontend-look-is-the-new-bootstrap-2012-why-every-vibe-coded-ui-looks-identical-82ae056918dd)
- NN/g: translucent sticky headers reduce contrast (argues against frosted-glass headers on usability grounds). [OLDER] — [NN/g Sticky Headers](https://www.nngroup.com/articles/sticky-headers/)

### Inferences
- Testable rules (proposals): (1) radius is a brand decision recorded in tokens (e.g. 0–4px for a crisp/industrial trade brand, larger only if brand-justified); (2) no more than 2 radius values in use site-wide plus full-pill for tags if justified; (3) flag if >50% of sections are wrapped in card containers; prefer content sitting on the page with dividers, full-bleed photography or colour blocks; (4) shadows reserved for elevated/interactive elements (dropdowns, modals, sticky bars), not every static card; (5) no `backdrop-filter: blur` on headers/text panels unless contrast passes 4.5:1 throughout.

### Gaps
- No research-based source (NN/g, Baymard, Material) found that ties radius or shadow values to perceived quality or trust; Material 3 shape scale not retrieved. All numeric radius rules above are proposals.
