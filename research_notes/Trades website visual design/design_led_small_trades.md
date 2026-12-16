# Visual design of design-led websites for small trades and local service businesses

Date checked: 16 Dec 2026. All measurements were taken in the built-in browser at an emulated 1440x900 viewport, using `getComputedStyle` and `document.fonts` (fonts with status "loaded"), unless a line says otherwise. "Verified on page" means I read it from the live site on that date. "Secondary" means it comes from a showcase listing or search snippet. Palettes are the background colours that cover the most area and the most common text colours, measured from computed styles. They are not taken from brand guidelines.

## How the examples were chosen

I queried Awwwards' site search for trade words (plumber, plumbing, electrical, roofing, carpentry, joinery, landscaping, painter, renovation, construction). That gave about 30 trade listings, and I took the live URL and award date from each listing page (secondary). From those I measured 12 sites live, plus Framer's free "Joinery" template as a baseline for what a trade template looks like:

| # | Site | Trade, place | Showcase status (secondary, Awwwards listing) | Stack (verified) |
|---|---|---|---|---|
| 1 | https://konkelectrical.com/ | Electrician + automation, Sydney | Awwwards Nominee, 13 Nov 2026 | Custom (jQuery), Archivo variable font |
| 2 | https://dcspaces.co.uk/ | Builder/carpenter, Chorley UK | Awwwards Nominee, 12 Nov 2026 | Custom, Satoshi |
| 3 | https://klindworthroofing.com/ | Roofer, The Woodlands, Texas | Awwwards Honorable Mention, 4 Apr 2024 | Custom (jQuery), Larken + Satoshi |
| 4 | https://www.havenconstructions.com.au/ | Family builder, Melbourne | Awwwards Honorable Mention, 10 Jun 2026 | Custom, Lenis smooth scroll, Suisse |
| 5 | https://cedarsprings.net/ | Landscaper, Oakville, Ontario | Awwwards Honorable Mention, 20 Nov 2025 | Elementor 4.3.6 + Lenis |
| 6 | https://rierastudio.com/en/ | Landscape + gardening, Barcelona | Awwwards Honorable Mention, 10 Mar 2025 | WordPress + GSAP ScrollTrigger |
| 7 | https://tier-ii.com/ | Landscape design-build | Awwwards Honorable Mention, 23 Jan 2026 | Elementor + Lenis + Swiper |
| 8 | https://gardenbuilders.co.uk/ | Garden design-build, London | Awwwards Nominee, 12 May 2025 | WordPress |
| 9 | https://mcintoshpainters.com.au/ | Decorator, Melbourne | Awwwards Nominee, 23 Oct 2025 | WPBakery |
| 10 | https://artisanroofing.ca/ | Roofer, Atlantic Canada | Awwwards Nominee, 12 Mar 2026 | WordPress |
| 11 | https://www.bollanoplumbers.co.uk/ | Plumber, Bromley/London | Awwwards Nominee, 1 Sep 2022 | WordPress 7.0.9 |
| 12 | https://onewaygroup.co.uk/ | Electrical contractor, UK | Awwwards Nominee, 31 Jul 2023 | WordPress + AOS |
| T | https://joinery.framer.website/ | Framer template, "Builders in Guildford & Surrey" | Framer Marketplace free template | Framer |

Important caveat: on Awwwards, anyone who pays to submit a site becomes a "Nominee". Only an Honorable Mention (HM) or higher means a jury has vetted the site. In this sample, the nominees split cleanly into two groups. Konk and DC Spaces are design-led. The other nominees (Bollano, One Way, McIntosh, Artisan, Garden Builders) are conventional WordPress builds. They are useful as a contrast group showing what "merely competent" looks like.

## Typography: fonts, display vs body sizes, weights, tracking, H1 relative to viewport

### Takeaway
The premium trade sites use one characterful family, or a pair at most (a grotesk, sometimes with a serif), and set it very large: hero or display type at 5–8vw, plus one oversized word of 11–25vw used as a graphic. Large headings carry negative tracking, about -0.02em to -0.035em. The template-like sites set headings at 2–4vw, use 2–3 stock families (Montserrat, Poppins, Lato, Inter) and normal tracking.

### Cited Findings (all verified on page, 1440px viewport)
- **Konk Electrical**: one font family, Archivo (variable, 100–900). H1 "Electrical and automation" is 96.5px (6.7vw), weight 800, uppercase, letter-spacing -3.38px (-0.035em), line-height 0.86. H2s are 86–118px, weight 800, uppercase, with the same -0.035em tracking. The biggest display text is "Send an enquiry" at 158px (11vw). Body copy is 17.3px/27.6px (line-height 1.6) in Archivo 400, colour #b9b4aa. Small numbered labels "01"–"08" are set at 11–12px. — [konkelectrical.com](https://konkelectrical.com/)
- **DC Carpentry & Construction**: Satoshi in weights 400/500/700/900 only. H1 is 73.6px (5.1vw), weight 700, letter-spacing -3.31px (-0.045em), line-height 1.0. Every H2 is 56px, weight 700, letter-spacing -2.24px (-0.04em). Body is 17.28px/27.6px. There is an uppercase eyebrow, "Crafting unique spaces". — [dcspaces.co.uk](https://dcspaces.co.uk/)
- **Klindworth Roofing**: Larken (a soft serif) 400/700 for display, Satoshi 400/700 for body. H1 "Roofing & Repairs" is 66px (4.6vw), uppercase, weight 700. The section-label H2s ("WORK", "KUDOS") are 362px (25.1vw), weight 700, uppercase, in cream #ede9e2 on charcoal, so the giant word works as a graphic rather than as a heading. Secondary H2s are 92px. Body is 20px/30px. — [klindworthroofing.com](https://klindworthroofing.com/)
- **Haven Constructions**: one font, Suisse 400. There is no weight contrast at all. The display words "Luxury" and "Bespoke" are 47px with letter-spacing -1.89px (-0.04em), and body is 14.65px/22px. Hierarchy comes from size and space alone. — [havenconstructions.com.au](https://www.havenconstructions.com.au/)
- **Cedar Springs**: Epilogue Light (300) for the H1 and H2s at 88px (6.1vw) with letter-spacing -1.76px (-0.02em). Akzidenz-Grotesk Next and ITC Blair are also loaded. The H1 is a full local-SEO sentence: "Award-Winning Landscaping in Oakville, Burlington & Ancaster". — [cedarsprings.net](https://cedarsprings.net/)
- **Riera**: one monospace font, "BT grotesk regular mono" 400. The statement "Designing nature since 1980" is 175px (12.1vw). Body and address are 12px. There is no H1 element. — [rierastudio.com](https://rierastudio.com/en/)
- **Tier II**: Radio Grotesk Regular, plus an Ultralight cut (100). The largest text is only 44px (3.1vw) and body is 18px/27px. This site relies on full-bleed photography rather than type. — [tier-ii.com](https://tier-ii.com/)
- **Framer "Joinery" template**: Manrope 500/600, Inter for body, JetBrains Mono for labels. H1 "We build the hard parts." is 112px (7.8vw), weight 500, letter-spacing -4.48px (-0.04em). A "JOINERY" wordmark appears at 330px (22.9vw). Stat numbers are 120px. Body is 20px/29px. — [joinery.framer.website](https://joinery.framer.website/)
- **Contrast group (template-like)**: McIntosh Painters' H1 is 22px (1.5vw) Montserrat 700 uppercase, its largest text is 56px and body is 14px Raleway ([mcintoshpainters.com.au](https://mcintoshpainters.com.au/)). One Way's H1 is 32px (2.2vw) Inter 600 ([onewaygroup.co.uk](https://onewaygroup.co.uk/)). Bollano's H1 is 60px (4.2vw) DM Serif Display with Poppins body text in grey #6b6f83 ([bollanoplumbers.co.uk](https://www.bollanoplumbers.co.uk/)). Artisan Roofing's H1 is 64px Lato 700 uppercase, and the page loads FontAwesome plus 5 Lato cuts ([artisanroofing.ca](https://artisanroofing.ca/)). Garden Builders' H1 is 48px Palatino over Josefin Sans 300 body text, alongside Gill Sans ([gardenbuilders.co.uk](https://gardenbuilders.co.uk/)).

### Inferences
- A workable rule: H1 at 5–8vw (72–112px at 1440), weight 700–800 with a grotesk or 500 with a softer sans, tracking -0.03 to -0.045em, line-height 0.86–1.0. Add at most one "giant word" per page at 11–25vw (a section label, wordmark or CTA). Body at 17–20px with line-height around 1.5–1.6. Eyebrow labels at 11–13px, uppercase, tracked out.
- Fewer families reads as more premium. Konk, Haven, Riera and DC Spaces each use a single family. The template-like sites load 3–5 families plus icon fonts.
- Satoshi, Archivo, Suisse, Epilogue and Larken are what separate the good sites from the "Montserrat/Poppins/Lato/Inter" group. Satoshi and Archivo are free, so a builder can reach for them.

### Gaps
- I didn't measure mobile H1 sizes, because the session ran at desktop emulation only.
- Font licensing for Larken, Suisse and Akzidenz is unverified. They are likely commercial.

## Colour: palettes, bold blocks, dark/light alternation

### Takeaway
The strong sites use a restrained 3–4 colour system: a near-black or deep brand colour, a warm off-white (never pure #fff as the main surface), and a single accent used sparingly. Usually there is also one full-bleed colour block, or the page alternates whole sections between dark and light. The template-like sites default to white with a corporate blue or teal.

### Cited Findings (verified on page; hex values from computed backgrounds weighted by area, plus the most frequent text colours)
- **Konk**: dark-first page. Backgrounds are #0b0b0c, #060607 and #121214, with light panels in #f2f0eb/#f5f3ef. The single accent is brass/amber #c89446, used on the "Get in touch" button and on headline sub-lines such as "Where details matter". Text is #e9e7e2 and #f6f3ec (warm off-white), with muted #8c8a84 and #b9b4aa. — [konkelectrical.com](https://konkelectrical.com/)
- **Klindworth**: alternates warm cream #ede9e2 with charcoal #24262b. The section order runs cream hero → charcoal → charcoal → charcoal (Work) → cream (process) → charcoal (Kudos/contact). Accents are tan #ac9376 and a small green #4fc587. — [klindworthroofing.com](https://klindworthroofing.com/)
- **DC Spaces**: earthy palette. Backgrounds are #ffffff, sage #dce3d8, cream #f4f1e9, charcoal-olive #343631, forest #344c3a and stone #d8cbb7. Text is #343631 and #344c3a, not black. — [dcspaces.co.uk](https://dcspaces.co.uk/)
- **Haven**: mostly white and #f6f6f6, with one saturated block in cobalt #0c388d. Text is warm near-black #252320, with #e6e5dd on dark. — [havenconstructions.com.au](https://www.havenconstructions.com.au/)
- **Riera**: brand greens throughout: mint #00c487, bottle #124026, mid #247345, plus #f5f5f5. The whole page is colour fields, not white. — [rierastudio.com](https://rierastudio.com/en/)
- **Tier II**: sand #dbd4c7 and #e8e1d4, sage-grey #868c79, pale #e8ebe3. — [tier-ii.com](https://tier-ii.com/)
- **Framer Joinery template**: cream #f3f0e7, charcoal #1c1c1a/#111111 and hi-vis yellow #ffd60a. Framer's listing describes it as "hi-vis yellow on cream and charcoal". — [joinery.framer.website](https://joinery.framer.website/), [Framer listing](https://www.framer.com/marketplace/templates/joinery/)
- **Contrast group**: Bollano uses white, pale blues #e6eef9/#d1def1 and navy #003663 ([bollano](https://www.bollanoplumbers.co.uk/)). McIntosh uses white, #eeeeee and teal #005c5f ([mcintosh](https://mcintoshpainters.com.au/)). One Way uses black #000000/#171717 with red #cc0000 and leftover Bootstrap blue #007bff link colour ([oneway](https://onewaygroup.co.uk/)). Artisan uses black, white and yellow #fed03d, with gravity-form red #c02b0a ([artisan](https://artisanroofing.ca/)).

### Inferences
- Use a warm off-white (#ede9e2–#f6f3ec range) and a warm near-black (#0b0b0c–#252320 range) rather than #fff/#000. Every premium example does this, and none of the template-like ones do.
- Keep to one accent, and tie it to the trade where possible: brass for an electrician who does lighting, hi-vis for a builder, forest or sage for a landscaper or carpenter. Use it only on CTAs and one line of the headline.
- Alternating dark and light full-width sections (Klindworth, Konk) gives rhythm without needing more photos.

### Gaps
- I didn't capture contrast ratios. The muted greys on dark (Konk #8c8a84 on #0b0b0c) should be checked for WCAG compliance before anyone copies them.

## Composition: section order, hero, asymmetry, oversized type, making few photos work

### Takeaway
The best small-trade home pages run about 8–11 sections in this order: hero (place + trade + one line of promise + phone + quote CTA), short intro statement, services as a numbered list, proof of work, how we work/values, who we are (often a named person), reviews, area served, FAQ, and a final CTA. They lean on oversized type, colour fields and close-up detail photos rather than many project shots.

### Cited Findings (verified on page)
- **DC Spaces (UK, 2026) home page order**: hero, with the H1 naming the town ("Building & Renovation Specialists Across Chorley & Lancashire") and a 970px-tall rounded-corner media card → "How we work" intro (53 words) → services "Everything your house needs, from one team" (338 words, 7 images) → extensions upsell "Love where you live, but running out of room?" → "See the whole build, not just the finish" (6 images, process photos) → "Why choose us?" → reviews "What our customers say" (393 words) → areas "Builders in Chorley, and right across Lancashire" → FAQ "Questions people ask us" → about teaser → "Got a project in mind?" CTA. Header carries the phone number "01257 543082" and a "Free quote" button, and the page has 5 tel: links. The page is 11,066px tall, has 19 images and 1,771 words. — [dcspaces.co.uk](https://dcspaces.co.uk/)
- **Konk**: a dark hero with a radial "spotlight" glow behind the headline (seen in the screenshot), an uppercase eyebrow "Sydney, Eastern Suburbs", a 3-line uppercase H1, an amber sub-line "Where details matter", a "Get in touch →" button and the phone number. The sections that follow are a four-service sticky sequence ("Power and light", "Effortless control", "Always connected", "Cinema at home"), then "The work you don't see matters just as much" (behind-the-walls detail), then numbered values 01 Detail / 02 Quality / 03 Ownership / 04 Trust, then "Recent projects", "Four trades, one crew", a founder story ("A sparky who came up the hard way") and "Send an enquiry". The page is 20,739px tall, with 81 images (mostly lazy loaded) and 983 words. — [konkelectrical.com](https://konkelectrical.com/)
- **Konk image strategy**: the alt text shows close-up detail shots rather than whole rooms. Examples include "Inside a Konk switchboard, colour-coded tails dressed into the busbar", "Stone stair treads lit from beneath by recessed LED strip" and "A warm downlight in a joinery niche". This is how an electrician, whose work is mostly hidden, makes the photos about craft. — [konkelectrical.com](https://konkelectrical.com/)
- **Klindworth**: a 900px cream hero → a dark "What we do" statement (60 words) → a two-up of Metal vs Shingle roofing (11 words) → a 3,270px "WORK" section where the 362px giant word sits over the project photos (only 3 images) → a cream process section, "We are here to guide you from the beginning to the end…" (113 words) → a full-bleed photo → "KUDOS" reviews → the phone number set as a large footer element. The whole home page has only 13 images and 411 words. — [klindworthroofing.com](https://klindworthroofing.com/)
- **Haven**: a statement hero, "A Haven home is more than bricks and mortar…", then the large words "EST. 1990 / Luxury / MELBOURNE / Bespoke" set as a typographic composition, then "Our guiding values", then Featured Projects listed as name + year ("Calibre 2025", "Obsidian 2025", "Small House 2024"), then collaborators (architects), a pull-quote testimonial, "Client stories" and an awards list. The page has 14 images and 2 videos. — [havenconstructions.com.au](https://www.havenconstructions.com.au/)
- **Framer Joinery template order**: an eyebrow "BUILDERS · JOINERS · ROOFERS · SPARKS" → H1 → availability line "NOW BOOKING FROM MARCH 2027" → "4.9 / 5 from 86 Google reviews" with one quoted review in the hero → a services ticker → "About the crew" with four big stats (240+ projects, 4.9 rating, 18 years, 12 trades) at 120px → accreditations (NICEIC, TrustMark, Checkatrade) → services list → "Recent builds", each with place · duration · one-line description → "The crew" with named faces. — [joinery.framer.website](https://joinery.framer.website/)
- **Riera**: only 85 words on the whole home page. It is image strips (24 images in one band, 10 in another), one 175px statement and a scrolling "Landscape Studio & Gardening Services" ticker line (seen in the screenshot). — [rierastudio.com](https://rierastudio.com/en/)
- **Contrast group composition**: Bollano opens with three paragraphs of about 166 words before any visual moment, has a 616-word testimonial block, and puts an "Areas" section mid-page ([bollano](https://www.bollanoplumbers.co.uk/)). One Way uses five identical 900px full-screen panels, one per service, each with a 9–12 word tagline ([oneway](https://onewaygroup.co.uk/)). Artisan's hero is dominated by an 8-step quote form ([artisan](https://artisanroofing.ca/)).

### Inferences
- With few photos, the premium sites make the type, the colour fields and one or two close-up material shots do the work. Klindworth's HM home page has 13 images, and Haven's has 14.
- Giant words work best as section labels ("WORK", "KUDOS") or as the final CTA ("Send an enquiry"). They give a thin brief a confident visual anchor without needing extra content.
- Projects can be presented as name + place + year or duration (Haven, the Joinery template). That turns even 3 jobs into something that reads like a curated portfolio.

### Gaps
- I couldn't fully observe overlap or bleed effects or asymmetric grids from the low-resolution emulated screenshots. Section heights and text were measured, but not exact grid columns.

## Signature details: badges, numbered services, process strips, maps, before/after

### Takeaway
The recurring signature devices are numbered items (01–04 values, or 01–08 services and nav), a place-name eyebrow, a named owner or crew, project cards with place and duration, accreditation logos placed as a quiet row, and a rating line in the hero. Maps were rare, and areas usually appear as text. Before/after appears in the Framer template's spec but not on the live sites I measured.

### Cited Findings
- Konk numbers its nav items ("01 Home", "02 About", "03 Electrical"), its services (01–08 at 12px) and its values (01 Detail, 02 Quality, 03 Ownership, 04 Trust). There is also a scroll prompt, "Move the light / Keep scrolling". — verified on page, [konkelectrical.com](https://konkelectrical.com/)
- DC Spaces names the family owners in the intro copy and lists the towns covered ("Chorley, South Ribble, Preston and the Ribble Valley"), plus "Free site visit". — verified on page, [dcspaces.co.uk](https://dcspaces.co.uk/)
- The Joinery template combines several devices: a services ticker, an accreditation row (NICEIC, TrustMark, Checkatrade), an availability line ("Now booking from March 2027"), a crew section ("Same nine faces from the first visit to the final snag") and job cards with place · weeks. The Framer listing also says it includes "before and after photos" in case studies and "a page for every town you cover". — verified on page [joinery.framer.website](https://joinery.framer.website/); listing (secondary) [framer.com](https://www.framer.com/marketplace/templates/joinery/)
- Haven presents an awards list with dollar bands ("Melbourne Design Awards Gold – Custom Home ($3–$5m)") and an "EST. 1990" mark. — verified on page, [havenconstructions.com.au](https://www.havenconstructions.com.au/)
- McIntosh has an award line in the hero ("2026 Build Home and Garden winner"), and Garden Builders has an accreditations logo band (23 images). — verified on page, [mcintoshpainters.com.au](https://mcintoshpainters.com.au/), [gardenbuilders.co.uk](https://gardenbuilders.co.uk/)

### Inferences
- When there is little content, the cheapest signature devices for a thin brief are: (1) a place eyebrow, (2) numbered services or values, (3) one fact-dense stat row, (4) job cards with town + duration, (5) the owner's first name. All of these are typographic and need no extra photos.

### Gaps
- None of the measured sites had an embedded area map. I found no hand-drawn elements in this sample.

## Motion and interaction

### Takeaway
The premium sites use smooth scrolling (Lenis) and scroll-triggered reveals or sticky sequences, but they keep it restrained: zero or a few CSS keyframe animations, and transitions on hover. The template-like sites either have no motion or rely on AOS fade-ins on every block (One Way has 29 `data-aos` elements).

### Cited Findings (verified on page; counts are elements with a non-"none" animation-name at load)
- Konk: jQuery, 52 animating elements, 194 with transitions, a sticky four-service sequence and a radial light-glow hero ("Move the light"). — [konkelectrical.com](https://konkelectrical.com/)
- Haven: Lenis smooth scroll, 0 keyframe animations, 78 transitions, and 2 background videos. — [havenconstructions.com.au](https://www.havenconstructions.com.au/)
- Cedar Springs: Lenis + Elementor, 30 animations. Tier II: Lenis + Swiper, 1 animation. Riera: GSAP + ScrollTrigger with 11 `data-speed` parallax elements. — [cedarsprings.net](https://cedarsprings.net/), [tier-ii.com](https://tier-ii.com/), [rierastudio.com](https://rierastudio.com/en/)
- DC Spaces: no animation library, 5 animations, 132 transitions. Klindworth: jQuery only. — [dcspaces.co.uk](https://dcspaces.co.uk/), [klindworthroofing.com](https://klindworthroofing.com/)
- Framer Joinery: 1 `data-framer-appear-id` element, plus the marquee ticker. — [joinery.framer.website](https://joinery.framer.website/)
- One Way: AOS with 29 `data-aos` elements. — [onewaygroup.co.uk](https://onewaygroup.co.uk/)

### Inferences
- Award-recognised trade sites don't depend on heavy motion. DC Spaces and Klindworth get their effect almost entirely from type and colour. A builder can safely limit itself to smooth scroll, one hero reveal, reveal-on-scroll for section headings and hover states, and avoid per-block fade-ins everywhere.

### Gaps
- I didn't record motion timing or easing, because this would have needed a video or frame capture.

## Copy density

### Takeaway
Premium sites keep the home page to roughly 400–1,000 words, with short headlines that work as statements and service blurbs of about 10–20 words. Facts (years, towns, accreditations, phone) each appear once in a designated slot. The template-like sites run to 1,100–1,800 words, mostly as long SEO paragraphs and testimonial walls.

### Cited Findings (word counts of `document.body.innerText`, verified)
- Klindworth 411, Joinery template 417, Haven 495, Cedar Springs 670, Konk 983, Riera 85, Tier II 162. — sites as cited above
- Bollano 1,143 (its testimonial block alone is 616 words), One Way 1,294, Garden Builders 1,315 (its FAQ alone is 651 words), Artisan 1,366, DC Spaces 1,771 (it carries reviews at 393 words and an FAQ). — sites as cited above
- Konk's service blurbs are each one sentence, for example "Lighting, climate, security and entertainment through one intuitive system." — [konkelectrical.com](https://konkelectrical.com/)

### Inferences
- DC Spaces shows that a long, SEO-rich page can still look premium if each section opens with a strong 56px statement headline and the body is broken into short lists. Copy length matters less than how it is structured.
- To avoid repeating facts, give each fact one home: the town goes in the eyebrow and H1, years in the stat row, accreditations in the logo row, and the phone number in the header and footer. Don't restate them in paragraphs.

### Gaps
- I did not compute per-section word counts for every site. Where available, they appear in the composition section above.

## What separates the best from the merely pretty (would a customer trust it?)

### Takeaway
On the trade sites that work, a strong design system sits alongside concrete local trust signals: the town in the H1, a visible phone number, a named owner or crew, real job details (place, duration, year), and accreditations or awards. Sites that are only pretty (portfolio-style landscape studios such as Riera and Tier II) have almost no copy, no H1 and weak calls to action. That suits high-end design studios, but it would be risky for a plumber.

### Cited Findings
- Riera has no H1 and 85 words in total, though it has 4 tel: links. Tier II has no H1, 162 words and 1 tel: link. — verified, [rierastudio.com](https://rierastudio.com/en/), [tier-ii.com](https://tier-ii.com/)
- Konk has 9 tel: links and a "Get in touch" CTA in both the header and the hero. DC Spaces has 5 tel: links, the phone number in the header and "Free quote". Klindworth sets the phone number as a large footer element. — verified, sites as cited
- Klindworth's intro copy cites a local award ("#1 Best Roofing Company in The Woodlands for 2025", read on the 726px viewport pass). Cedar Springs puts "Award-Winning" in the H1. — verified, [klindworthroofing.com](https://klindworthroofing.com/), [cedarsprings.net](https://cedarsprings.net/)
- Haven builds trust through tenure ("over 35 years", "family-owned"), limited capacity ("a limited number of projects at any one time") and named architect collaborators. — verified, [havenconstructions.com.au](https://www.havenconstructions.com.au/)

### Inferences
- A rough £950 standard: (1) one distinctive typeface at 5–8vw with tight tracking; (2) a warm 3-colour palette with one accent; (3) at least one oversized typographic or colour-block moment; (4) numbered services; (5) the town and phone above the fold; (6) proof presented as data (rating, years, jobs, towns) instead of paragraphs; (7) restrained motion. Pages without trust signals look like a studio portfolio. Pages without a type system look like a template.
- The Framer Joinery template already packages most of these, so Livearte's output has to beat a free template. The difference will come from real local specifics and trade-specific detail photography, such as Konk's busbar and LED close-ups.

### Gaps
- Godly redirected to recent.design and I couldn't search it. I didn't get to SiteInspire, Lapa Ninja, One Page Love or the UK agency portfolios of trade clients within the tool budget, so the sample leans heavily on Awwwards. The Webflow showcase trade sites found by search (Trapani Electric, Flow Fix Plumbing, David Barbour Joinery, CraftWood Carpentry) were not measured: [webflow.com/made-in-webflow/website/trapanielectric](https://webflow.com/made-in-webflow/website/trapanielectric), [david-barbour-joinery](https://webflow.com/made-in-webflow/website/david-barbour-joinery), [craftwood-carpentry](https://webflow.com/made-in-webflow/website/craftwood-carpentry).
- I have no customer-conversion data for any of these sites, so the trust judgements are inferred from the design, not tested.
