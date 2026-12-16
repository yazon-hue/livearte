# Visual design teardown: large UK (and US) trades and home-services brand websites

Checked 16 Dec 2026 in the Claude built-in browser at a 1440x900 desktop viewport (plus a 375x812 mobile pass on BOXT, Heatable and Pimlico). Values come from `getComputedStyle`, `document.fonts` and element measurements on the live page, marked **[verified]**, unless marked **[visual]** (judged from a 0.5-scale screenshot) or **[gap]**. Non-essential cookies were rejected where a reject button existed. Nothing was submitted and nobody signed in.

Pages measured:
- BOXT home: https://www.boxt.co.uk/
- British Gas home: https://www.britishgas.co.uk/. Its boiler URLs (/boilers-and-heating.html, /boilers.html) returned 404, so I measured the home page and the 404 template. Both use the same design system.
- Octopus heat pumps: https://octopus.energy/heat-pump-explore/. /heat-pumps/ returned 404.
- Pimlico Plumbers: https://www.pimlicoplumbers.com/
- Aspect: https://www.aspect.co.uk/
- Checkatrade: https://www.checkatrade.com/
- Heatable: https://heatable.co.uk/
- Wren Kitchens: https://www.wrenkitchens.com/
- Thumbtack (US): https://www.thumbtack.com/
- Roto-Rooter (US): https://www.rotorooter.com/
- Aira (Nordic heat pumps): https://www.airahome.com/uk. This returned 404, so I only have its type and button data.

## Typography (families, sizes, weights, tracking, leading, number of typefaces)

### Takeaway
Every brand that feels premium uses one proprietary or licensed grotesk, at most two typefaces, and tight negative tracking on headings: about -1% to -2% (-0.5 to -1.4px). Desktop H1s run 46-72px and mobile H1s 32-48px. Heading line-height is 1.0-1.2, and body text is 16-18px at a line-height of 1.5-1.6. The weaker sites have small H1s (31-32px), use all-caps condensed headings, or lean on Google defaults (Montserrat) or Bootstrap's grey #212529.

### Cited Findings
- **BOXT** [verified]: one family, Sofia Pro, loaded at 300, 400 and 700.
  - H1 is 48px/57.6px, weight 700, colour #2D3D4D on desktop, and 36px/43.2px on mobile.
  - Section headings are H3s at 32px/38px, weight 700 (24px/28.8px on mobile).
  - Body is 16px/24px. Letter-spacing is normal throughout.
  - CTA text is 18px at weight 400.
  - [BOXT](https://www.boxt.co.uk/)
- **British Gas** [verified]: three cuts of a bespoke face, "British Gas Body", "British Gas Medium" and "British Gas Subhead". Every heading has negative tracking of about -1.45%.
  - H1: 46.144px/55.37px, weight 400, ls -0.669px.
  - H2: 36.496px/43.8px, ls -0.529px.
  - H3: 25.632px/30.76px.
  - Lead paragraph: 25.632px/38.4px. Body: 18px/27px, ls -0.234px.
  - The sizes follow a 1.125 (major second) modular scale from 18px: 18 → 20.256 → 25.632 → 36.496 → 46.144.
  - [British Gas](https://www.britishgas.co.uk/)
- **Octopus Energy** [verified]: one family, Chromatophore (custom), at 400 and 500 only.
  - H1: 36px/54px, weight 500. This is modest; the illustration carries the hero.
  - H3: 28px/37px, ls -1%.
  - Body: 18px/29px, which is generous leading (1.6).
  - Text is near-white #F0FFFF on a dark background.
  - [Octopus heat pumps](https://octopus.energy/heat-pump-explore/)
- **Pimlico Plumbers** [verified]: one family, sofia-pro (Adobe Fonts), plus Font Awesome 7 Pro for icons. Tracking is -1% everywhere.
  - H1: 64px/70.4px, weight 600 on desktop; 32px/35.2px on mobile.
  - H2: 40px/48px, weight 600 (the reviews heading is 48px); 32px/38.4px on mobile.
  - H3: 19.2px.
  - Body: 16px/25.6px in grey #656D85.
  - [Pimlico](https://www.pimlicoplumbers.com/)
- **Aspect** [verified]: Mont, loaded as three separate families (MontRegular, MontBold, MontHeavy), all set at font-weight 400.
  - H1 is only 31.2px/35.1px and sits mid-page (an SEO H1), not in the hero.
  - H2/H3: 25.6px/28.8px.
  - Body: 17.6px/26.4px in #222.
  - [Aspect](https://www.aspect.co.uk/)
- **Checkatrade** [verified]: two licensed faces, "degular" for display and "haffer" for UI and body.
  - Hero headline: 60px/60px, weight 800, line-height 1.0.
  - Section H2: 60px, weight 700, navy #040154.
  - Promo banner H2: 96px.
  - H3 stat titles: 30px/32px, weight 700, ls -0.6px.
  - UI text: 16px/24px.
  - [Checkatrade](https://www.checkatrade.com/)
- **Heatable** [verified]: two faces, "MNHeatable" (custom grotesk) for everything and "Gooper" (a soft serif display face) for product tile labels.
  - H1: 72px/72px, weight 500, ls -1.44px (-2%); 48px/48px on mobile.
  - H2: 52px/59.8px, ls -1.04px (-2%); 40px/46px on mobile.
  - H3: 24px/32px, ls -0.24px.
  - Pull quote H2: 46px.
  - [Heatable](https://heatable.co.uk/)
- **Wren Kitchens** [verified]: Google Fonts Montserrat for headings and Karla for body, plus Font Awesome 6.
  - H2: 31px, weight 600, colour #444, ls -0.5px; one H2 is 39px/700.
  - Eyebrow H3s: 13px, weight 700, UPPERCASE, ls 1.04px (8%), green #1D864A.
  - Captions and body: 13px Karla.
  - [Wren](https://www.wrenkitchens.com/)
- **Thumbtack** [verified]: one custom variable font, "Rise", with fractional weights 563, 590 and 650.
  - H1 and H2: both 48px/50.4px, weight 563, ls -0.96px (-2%).
  - H3: 24px/26.4px, weight 590.
  - [Thumbtack](https://www.thumbtack.com/)
- **Roto-Rooter** [verified]: acumin-pro plus acumin-pro-condensed (Adobe).
  - Headings are UPPERCASE condensed. H1: 32px/38px, weight 400, purple #2A1768. H2: 40px/48px at weight 900, or 53px/60px at 400.
  - Body: 16px/22.4px, ls +0.08px.
  - [Roto-Rooter](https://www.rotorooter.com/)
- **Aira** [verified, 404 template only]: a custom "airaText" face, with display text at 78px/78px, weight 500, and a light 23px subline at weight 300. [Aira](https://www.airahome.com/uk)

### Inferences
- A reproducible "big-brand" type spec looks like this:
  - One geometric or grotesk sans at weights 400/500/700.
  - H1 56-72px on desktop with line-height 1.0-1.1 and tracking -1.5% to -2%.
  - H2 40-52px at line-height 1.15 with tracking -1% to -2%.
  - H3 24-28px.
  - Body 17-18px at line-height 1.55-1.6.
  - On mobile, H1 at 36-48px and H2 at 32-40px.
- Tight negative tracking at display sizes is the single most consistent premium marker. Heatable, Thumbtack, British Gas and Pimlico all use it. Roto-Rooter and Aspect use normal or positive tracking and look dated.
- The second most common pattern is a secondary "personality" face used sparingly: Heatable's Gooper serif only on tile labels, and Checkatrade's degular only for display. One body family plus one display accent is the ceiling.
- Sofia Pro shows up at both BOXT and Pimlico, a sign it is a common choice for UK trades brands. A Google-available substitute with a similar geometric feel (for example Plus Jakarta Sans or Figtree) is my suggestion, not something I observed.

### Gaps
- I did not measure mobile heading sizes for British Gas, Octopus, Checkatrade, Wren, Thumbtack or Roto-Rooter.
- British Gas's boiler product pages could not be reached (404). Their type was assumed to match the home page system.

## Colour (palette hex, colour use per section, light/dark alternation)

### Takeaway
Each brand uses one dark "ink" (usually navy, near-black or deep purple), one saturated action colour reserved for CTAs, one brand-signature colour used in big blocks (mostly the hero), and one or two pale tints for alternating section backgrounds. Most pages are white or pale-tint sections, with one or two full dark bands placed for emphasis (trust, price promise, coverage map). Octopus is the outlier: the whole page is dark.

### Cited Findings
- **BOXT** [verified]: [BOXT](https://www.boxt.co.uk/)
  - Hero background: coral #FB6058.
  - Ink and headings: #2D3D4D.
  - Body text: #161616.
  - CTA: green #00A56F with white text.
  - The price-promise band is solid #2D3D4D with white text.
  - Everything else sits on white.
  - [visual] A thin yellow promo bar runs above the hero.
- **British Gas** [verified]: [British Gas](https://www.britishgas.co.uk/)
  - Headings: navy #002F87.
  - Buttons: blue #004ECC.
  - Hero: sky blue #47B6FF with a 260° linear gradient into #004ECC.
  - Accent: green #00A33E.
  - Pale tints: #EBF7FF and #F3F5F7.
  - Text: #111518.
- **Octopus** [verified]: [Octopus](https://octopus.energy/heat-pump-explore/)
  - Page background: #100030.
  - Raised panels and cards: #180048.
  - Text: #F0FFFF.
  - CTA: hot pink #F050F8, with dark #100030 text on the button.
  - Secondary buttons have a 2px pink outline with pink text.
- **Pimlico** [verified]: [Pimlico](https://www.pimlicoplumbers.com/)
  - Navy #091842 for the trust strip and coverage band.
  - Brand blue #28348A.
  - Red #ED1B2F for primary CTAs and the phone pill.
  - Pale section tint #EDF0F7.
  - Headings use Bootstrap-default #212529; body text is #656D85.
  - Section order: hero (dark photo), white, white, white, navy coverage band, white, #EDF0F7 news, white.
- **Aspect** [verified]: [Aspect](https://www.aspect.co.uk/)
  - Blue #27549D for headings and buttons.
  - Button text is electric yellow #F1FF24 on the blue.
  - Alternating section tint: #E7EDF2. Four of the eight sections measured sit on it.
- **Checkatrade** [verified]: [Checkatrade](https://www.checkatrade.com/)
  - Header and hero: red #FF3F3F.
  - Text on red: dark maroon #4D0000.
  - Soft pink pill buttons: #FFD9D9.
  - Headings: navy #040154.
  - Indigo promo blocks: #5263FF / #606FFF.
  - Lavender chips: #DFE2FF.
  - Off-white section: #F7F7F6.
- **Heatable** [verified]: [Heatable](https://heatable.co.uk/)
  - Hero: mint #D6F0DB.
  - Ink: #1B1B1B.
  - Deep green tiles and CTA: #057442.
  - Grey: #EBECED.
  - A near-black trust band (reported as lab(8.3…), which I estimate at roughly #131315 [approx]).
- **Wren** [verified]: [Wren](https://www.wrenkitchens.com/)
  - CTA green #26A85D.
  - Eyebrow green #1D864A.
  - Text #444 (headings sometimes #0F0F0F).
  - Dark teal #00211F.
  - [visual] A red sale/countdown bar and a red 60%-off roundel.
- **Thumbtack** [verified]: [Thumbtack](https://www.thumbtack.com/)
  - Ink: #1F2022.
  - CTA: deep teal #07344A with cyan text #7CDCFD.
  - Link blue: #0175A3.
  - Pale blue section: #EAF6FA.
  - Off-white: #FAFAFA.
- **Roto-Rooter** [verified]: [Roto-Rooter](https://www.rotorooter.com/)
  - Red #DA291C.
  - Purple #2A1768.
  - Lavender section: #ECEEF6.
- **Aira** [verified, 404 page]: near-black text #222226, dark footer #3A3A41, light grey #EDEFF0. [Aira](https://www.airahome.com/uk)

### Inferences
- The pattern worth copying: the CTA colour appears only on actions. BOXT's green, Octopus's pink, Pimlico's red and Heatable's green appear on nothing else except tiles at Heatable.
- Pale tints sit 3-6% off white and carry a hint of the brand hue (#EDF0F7, #E7EDF2, #EBF7FF, #EAF6FA). Using them, rather than generic #F5F5F5, is a cheap premium cue.
- Coloured text on coloured buttons is a modern signature: Octopus has dark text on pink, Thumbtack cyan on teal, Checkatrade maroon on red. It reads more designed than white-on-colour.
- A single dark band about two-thirds of the way down, carrying the guarantee, price promise or coverage message, is a repeated pattern (BOXT, Pimlico, Heatable).

### Gaps
- I did not sample colour coverage per section as an area percentage; the alternation is from section background detection only.
- Some section backgrounds sit on child elements or images, so they read as transparent and are not captured.

## Layout and composition of the home page (sections in order, hero build, container, spacing, radius, shadows)

### Takeaway
There are three hero archetypes:
- A full-bleed lifestyle or dusk photo with a dark gradient and a white headline plus search: Thumbtack and Wren.
- An **inset rounded hero card**: a photo or 3D render inside a large radius container with margins, with a white or overlaid form. Pimlico, BOXT, Aspect and Octopus use this, and it is the current UK trend.
- A colour-field split, with a headline on the left and a photo or product tiles on the right: Checkatrade and Heatable.

Containers are 1120-1320px (Wren goes wider). Pages run 4,000-8,600px tall in 6-10 sections. Radii cluster at 8, 12 and 16px for cards, with fully rounded pills for buttons at the modern brands. Shadows are rare and soft.

### Cited Findings
- **BOXT** [verified/visual]: page is about 5,140px tall. [BOXT](https://www.boxt.co.uk/)
  - Sections in order:
    1. Hero, 800px tall on coral: a 3D animated bee mascot plus a phone mock-up on the left, and a floating white rounded card on the right holding the H1, a subline, a green CTA and a tick line.
    2. Product cards grid, 1,007px: Boilers, Solar, Air con, Battery, EV chargers, Heat pumps. These are white cards with soft shadows, product cut-outs, "From £x" text, a full-width green CTA and a text link.
    3. Partner logo strip, 182px (Worcester Bosch, Google, HomeServe, Tesla).
    4. "How does BOXT work?", 665px: three photo cards with rounded corners and a centred text column under each.
    5. Trustpilot review carousel, 355px.
    6. Price Match band, 679px on navy: a split with a product image on the left and a white headline and button on the right.
    7. Footer.
  - Inner container: 1,120px.
  - Radii: 8px (buttons), 16, 20 and 24px (cards and images).
  - Shadows: `0 6px 12px rgba(0,27,39,.1)` and `0 4px 10px rgba(33,42,55,.12)`.
  - Mobile: the hero stacks, with the mascot on top and the white card overlapping the coral below it.
- **British Gas** [verified]: page is about 6,530px tall. [British Gas](https://www.britishgas.co.uk/)
  - Sections:
    1. Gradient-blue hero, about 507px: white H1, a postcode input plus a blue button, and a blurred 3D render on the right.
    2. Navy rounded promo card, 445px ("When boilers freeze, we fix it…"), with a cut-out engineer image.
    3. White product tile row, about 130px tiles with 8px radius ("Gas & electricity tariffs", "Boiler service").
    4. Which? Trusted Traders, 705px.
    5. Quote section, 598px.
    6. EV deals, 698px.
    7. Landlords, 286px.
    8. Greener-future section, 326px.
    9. Net-zero band with white text, 589px.
    10. "Additional information".
  - Radii are 4px on buttons and 8px on cards. There are effectively no box-shadows.
  - The site is built from web components in shadow DOM.
- **Octopus heat pumps** [verified/visual]: page is about 4,055px tall. [Octopus](https://octopus.energy/heat-pump-explore/)
  - Layout:
    1. A sticky 62px dark header.
    2. A 1,140x320 illustrated banner at the top.
    3. The H1 below it.
    4. A rounded sub-nav pill bar (Discover heat pumps / Meet Cosy / Savings & grants / Reviews / What to expect / Support).
    5. A rounded panel (#180048, 1,076x174) with a postcode input and a pink "Get a quote" button.
    6. Alternating split sections: a photo with 12px radius on one side and the H3, copy and stacked full-width buttons on the other. These are "Get to know heat pumps", "Meet the Cosy heat pump", "Grants, finance and savings", "Customer reviews", "What to expect" and "Help and support".
  - Container: 1,140px.
  - Radius: 12px on about 53 elements.
  - No shadows.
- **Pimlico** [verified/visual]: page is about 8,600px tall. [Pimlico](https://www.pimlicoplumbers.com/)
  - The header is 167px and sticky: a utility row (strapline, a "24hrs & emergencies" pill, a red phone pill) above a mega-menu row.
  - The hero (680px) is an inset rounded card. It holds a photo of a branded van on a London street with a left-to-right dark gradient (`rgba(0,0,0,.3)` at 30%), a white H1, a subline, and a white pill search bar ("I need help with [appliances ▾]" plus a red "Request a booking" pill). A navy trust strip with four green-tick USPs is fused to the bottom of the card.
  - Sections after the hero:
    1. "Local experts for every home service" (services grid of image cards).
    2. Emergency band.
    3. "What our customers say" (633px).
    4. "Our numbers speak for themselves" (stats, 363px).
    5. Navy "Serving all 32 London boroughs" (604px, with a map).
    6. "We're here for you" (482px).
    7. "Latest news" on #EDF0F7 (853px).
    8. "We're here to help, 24/7" closing CTA.
  - Container max-width: 1,550px.
  - Radii: 12/15/20px on cards and 100px on buttons.
- **Aspect** [verified/visual]: page is about 5,120px tall. [Aspect](https://www.aspect.co.uk/)
  - The header is fixed, transparent and 75px tall.
  - The hero is an inset photo (1,260x406) of a yellow branded van at dusk, with a blue text bar overlapping its lower edge ("24-hour property maintenance … London and the South East").
  - Below it, a grey (#E7EDF2) rounded search panel with two dropdowns and "Check availability".
  - Then:
    1. A pair of split cards with portrait photos (credit account; question about a job).
    2. The SEO H1 block.
    3. Service support.
    4. Refurbishment consultation.
    5. Account customers.
    6. "Some of our main trades", a long 1,277px grid.
    7. Articles.
  - Container: 1,152px.
  - Radius: 8px throughout.
- **Checkatrade** [verified/visual]: page is about 4,960px tall. [Checkatrade](https://www.checkatrade.com/)
  - Red header (68px) with pill toggles (Homeowners / For trades) and pill CTAs.
  - The hero (460px) is a red colour field. The left side holds a two-line 60px headline, a white pill search and three small pill badges (Checked trades / Real reviews / £1,000 guarantee). The right side holds a 500x300 photo with 16px radius showing a tradesperson with a homeowner, plus a guarantee badge.
  - Then:
    1. A horizontal chip carousel of categories with icons.
    2. An indigo promo banner ("Boiler Servicing for just £99", 96px type) with a photo.
    3. A three-column trust row (12 checks / 6M+ real reviews / £1,000 guarantee).
    4. "Recommended jobs", a portrait card carousel (288x480 image cards).
    5. "Good work speaks for itself" on #F7F7F6 (1,052px).
    6. App download.
    7. Cost estimator.
  - Container: 1,248px.
  - Radii: 16/24px on cards and 9999px pills.
- **Heatable** [verified/visual]: page is about 7,800px tall. [Heatable](https://heatable.co.uk/)
  - The hero (515px) is a mint panel with rounded bottom corners. The left side holds a 72px H1 with a hand-drawn green swash under "ease", a subline and a white "Check out our 15,975 reviews" pill. The right side is a 2x3 grid of deep-green rounded tiles (New boiler, Solar, Battery, Heat pump, Air-con, EV charger), each with a serif label and a small "From £x" chip.
  - Then:
    1. A near-black band, "Trust us, you can trust us.", with award and press logos (493px).
    2. "Get a fixed online price, without a salesperson in sight." Three steps with hand-drawn doodle icons and pill links (789px).
    3. A large testimonial quote at 46px (383px).
    4. A customer story, "Adrian", with white type over imagery or video (1,572px).
    5. "Help & advice" article cards (697px).
  - Radii: 12/16/24/30/40px and pills.
  - One dramatic shadow: `0 32px 68px rgba(0,0,0,.3)`.
- **Wren** [verified/visual]: page is about 5,680px tall. [Wren](https://www.wrenkitchens.com/)
  - Sticky 135px header (logo block, icon row, green "Book FREE appointment" pill, mega-menu).
  - A red countdown bar.
  - A full-bleed 1,440x540 hero photo of a staged kitchen with a dark gradient (`linear-gradient(10deg, rgba(0,0,0,.64) …)`), a script "Sale" graphic, white copy, two outline buttons and a red 60% roundel.
  - A thumbnail carousel of kitchen styles.
  - Then:
    1. "Find your perfect match" (416px).
    2. "We take care of everything" (643px).
    3. A price comparison (341px).
    4. Awards (418px).
    5. A customer kitchens grid (1,015px).
    6. A green newsletter strip.
  - Radius: 8px (128 elements) and 16px (64 elements).
  - Container up to 1,822px, which is very wide.
- **Thumbtack** [verified/visual]: page is about 5,470px tall. [Thumbtack](https://www.thumbtack.com/)
  - The hero is a full-bleed, full-height photo (a dusk porch with warm lights). On the left: a white 48px H1, a subline, a white rounded search card with a dark-teal "Find a pro" pill, a reassurance line, and a three-stat row (4.9★ / 300K+ / 100M+). A small project credit sits bottom right, with a scroll chevron.
  - Then:
    1. "Explore more projects" (photo cards with an uppercase caption overlay).
    2. "Powering home projects everywhere".
    3. "Resources for your home" (image cards with white H3s).
    4. "Trusted pros, coast to coast".
  - Radius: 16px cards (31 elements) and pills.
  - Shadows: `0 2px 8px rgba(0,0,0,.08)`.
- **Roto-Rooter** [verified/visual]: [Roto-Rooter](https://www.rotorooter.com/)
  - A white header with utility links and a search bar, then a location bar with red and purple buttons.
  - The hero is a light grey field with a cut-out van and uniformed technician on the left; on the right, an uppercase H1, red "Call Us Now!", a huge purple phone number and a "Schedule online" button.
  - A full-width red ticker strip, then a purple diagonal "OUR SERVICES" band.
  - Container: 1,320px.
  - Shadows: `0 4px 4px rgba(0,0,0,.11)`.

### Inferences
- A section-recipe Livearte can reuse, taken from the median of these sites:
  1. Utility bar plus header.
  2. Hero: an inset rounded card or full-bleed photo with an overlay, with a form or search in the hero.
  3. Trust strip of 3-4 USPs, attached to the hero.
  4. Services cards grid.
  5. "How it works" in three steps.
  6. Reviews carousel.
  7. Stats or numbers.
  8. One dark band (guarantee, price promise or coverage area).
  9. Articles or FAQ.
  10. Closing CTA and footer.
- Section heights run 350-800px. Leave 80-120px of vertical padding per section (inferred from the gaps between the measured section tops and their content; not measured directly).
- The inset-hero-card pattern is a large-radius (16-24px) container with 16-24px side margins. Pimlico, BOXT, Aspect and Octopus use it, and it makes a template look bespoke at almost no cost.

### Gaps
- I did not measure padding values per section directly.
- Screenshots below the fold often failed to render because of lazy loading in the emulated viewport, so mid-page compositions for BOXT, Checkatrade and Wren are partly inferred from the DOM structure.

## Imagery (photo style, people, crops, icon style)

### Takeaway
The leaders mix three image types:
- Real branded people and vans: Pimlico, Aspect, Checkatrade, Octopus and Roto-Rooter.
- Product cut-outs on white or colour: BOXT, British Gas and Roto-Rooter.
- A signature illustrative or 3D layer that nobody else has: BOXT's 3D bee, Octopus's flat illustration with an octopus mascot, British Gas's blurred 3D renders, Heatable's hand-drawn doodles.

Generic stock is absent from the hero on every brand site.

### Cited Findings
- **BOXT** [visual]: [BOXT](https://www.boxt.co.uk/)
  - The hero is a 3D rendered bee mascot in a branded jacket holding a tablet on a coral set, with a pause control, so it is animated.
  - Product cards use cut-out boilers, panels and EV chargers.
  - "How it works" uses real photos: a customer on a sofa, a branded van with an engineer, an engineer at a boiler.
- **British Gas** [verified]: images include `fix-and-fall-landmark-image.png` (a 3D blurred playground and house render) and `engineer-boiler-repair-700x525.png`, a cut-out engineer at a 4:3 ratio. There is no radius on images. [British Gas](https://www.britishgas.co.uk/)
- **Octopus** [visual]: [Octopus](https://octopus.energy/heat-pump-explore/)
  - The hero is a flat vector illustration: a garden, a heat pump unit, and a pink octopus mascot on a sofa, on a pink and blue palette.
  - Body sections use real documentary photos, for example an engineer in hi-vis installing a unit, with 12px rounded corners.
- **Pimlico** [verified/visual]: the hero is a real photo of a branded van on a London street, file `Home-page-hero-2000x900` (about 2.2:1). Service cards use 228x156 images (about 3:2). [Pimlico](https://www.pimlicoplumbers.com/)
- **Aspect** [verified]: [Aspect](https://www.aspect.co.uk/)
  - Hero: `Van_driving_1` (a yellow van at night), cropped to about 3:1 (1,260x406).
  - Portrait cards (226x363) use real staff: `Expert_Tradesman` and `Call_Centre2`.
  - Wide 1,152x333 project photos (residential refurb, air conditioning).
- **Checkatrade** [verified]: a real tradesperson-and-customer photo at 500x300 with 16px radius in the hero, and portrait 288x480 job cards. [Checkatrade](https://www.checkatrade.com/)
- **Heatable** [visual]: hand-drawn monochrome doodle icons (speech bubbles, a phone, crossed tools) for the steps, a hand-drawn underline swash in the hero, and solid colour tiles instead of photos in the hero. [Heatable](https://heatable.co.uk/)
- **Wren** [verified]: staged lifestyle interiors such as `UK_LIVING_PLAYROOM_INFINITYPLUS_SHAKER` at full bleed (1,440x540, about 2.7:1), plus a customer kitchens UGC grid. [Wren](https://www.wrenkitchens.com/)
- **Thumbtack** [visual]: atmospheric architectural dusk photography of a finished project, with a photographer or pro credit caption. [Thumbtack](https://www.thumbtack.com/)
- **Roto-Rooter** [visual]: a cut-out van plus a smiling uniformed technician composite on a plain grey field. [Roto-Rooter](https://www.rotorooter.com/)
- **Icons** [verified]: Font Awesome Pro is used at Pimlico (v7) and Wren (v6). BOXT, Checkatrade and Pimlico use green ticks for USP lines. Heatable uses hand-drawn icons. [Pimlico](https://www.pimlicoplumbers.com/), [Wren](https://www.wrenkitchens.com/)

### Inferences
- For a small trades client, "real engineer or van in branded kit, documentary style, rounded 12-16px corners" plus "product cut-out on a tint" reproduces the big-brand look. Generic stock does not.
- Wide crops of 2.2:1 to 3:1 for hero photos are standard. Cards use 3:2 or 4:3; portrait 3:5 is used for people and job cards.
- A small custom brand device (an underline swash, a mascot, an illustrated banner) separates premium from template.

### Gaps
- I did not systematically check image treatment for duotones or colour grading.
- Alt text and photo sourcing (staff versus stock) were not verified.

## Components (buttons, cards, reviews, trust bars, sticky headers, mobile)

### Takeaway
Primary buttons are 50-65px tall with 18px text at weight 400-500. They are either pills (Pimlico, Checkatrade, Heatable, Wren, Thumbtack) or have an 8-12px radius (BOXT, Octopus, Aspect, Roto-Rooter); British Gas uses 4px. Hero forms (postcode or search plus a button) appear on 8 of 10 sites. Sticky headers are common (Octopus, Pimlico, Wren, Aspect). Trust is shown by an attached USP strip, a Trustpilot carousel, stat triplets and accreditation logo rows.

### Cited Findings
- **Buttons** [verified]:
  - BOXT: 50px tall, 8px radius, #00A56F, 18px/400. The hero CTA is 70px with a 2px radius. [BOXT](https://www.boxt.co.uk/)
  - Octopus: 65px tall, 350-526px wide (full column width), 12px radius, 18px/500, transition `background-color .2s cubic-bezier(.4,0,.2,1)`. The outline variant has a 2px pink border. [Octopus](https://octopus.energy/heat-pump-explore/)
  - Pimlico: 52px tall, 100px radius, 18px/400. The phone pill is 47px tall with 20px/600 text. [Pimlico](https://www.pimlicoplumbers.com/)
  - British Gas: 52px tall, 4px radius, #004ECC. [British Gas](https://www.britishgas.co.uk/)
  - Aspect: 45px tall, 8px radius, blue with yellow text. [Aspect](https://www.aspect.co.uk/)
  - Checkatrade: 40px header pills and a 60px search pill; category chips are 46px pills. [Checkatrade](https://www.checkatrade.com/)
  - Heatable: 52px pills, 18px/500, in black or green #057442. [Heatable](https://heatable.co.uk/)
  - Wren: 45px pills, 16px. [Wren](https://www.wrenkitchens.com/)
  - Thumbtack: 40-42px pills. [Thumbtack](https://www.thumbtack.com/)
  - Roto-Rooter: 45-58px tall, 8px radius, UPPERCASE 18-22px. [Roto-Rooter](https://www.rotorooter.com/)
- **Hero forms** [verified/visual]:
  - Postcode plus a button: British Gas and Octopus (60px input).
  - Search plus a dropdown plus a CTA: Pimlico.
  - Two dropdowns plus "Check availability": Aspect.
  - Pill search: Checkatrade and Thumbtack.
  - [Pimlico](https://www.pimlicoplumbers.com/), [Octopus](https://octopus.energy/heat-pump-explore/)
- **Trust components** [visual]:
  - BOXT: a tick line under the CTA, a partner logo strip, and a Trustpilot carousel of five review cards with green star rows.
  - Pimlico: a navy USP strip with four green ticks (1hr response, 24/7, 45 years, all trades).
  - Checkatrade: three pill badges in the hero plus a three-up stat row.
  - Thumbtack: a three-stat row in the hero.
  - Heatable: a reviews-count pill in the hero and a press-logo band.
  - [BOXT](https://www.boxt.co.uk/), [Pimlico](https://www.pimlicoplumbers.com/), [Checkatrade](https://www.checkatrade.com/)
- **Headers** [verified]:
  - Sticky: Octopus (62px), Pimlico (167px; on mobile a fixed inner bar with a red phone CTA and a hamburger), Wren (135px).
  - Fixed transparent: Aspect (75px).
  - Static: BOXT (78px; a fixed element at the top on mobile), Heatable (79px) and Roto-Rooter (122px).
- **Mobile** [verified/visual]:
  - BOXT stacks the 3D hero above a white card that overlaps the coral background. The CTA is full width.
  - Pimlico shows a red phone bar at the top, and its search card becomes stacked full-width fields with a full-width red pill.
  - Heatable turns its product tiles into a horizontal swipe carousel with arrow buttons.

### Inferences
- Default component spec to adopt:
  - Primary button: 52-56px tall, 18px/500 text, pill or 12px radius, a single action colour, and a darker shade on hover over about 200ms.
  - Form and search in the hero.
  - A USP tick strip directly under the hero.
  - A reviews carousel of 3-5 cards with stars.
  - A sticky slim header with a phone CTA on mobile.

### Gaps
- I did not inspect hover states visually.
- I did not capture review widget vendors (for example whether they are Trustpilot iframes).

## Motion (load, hover, scroll)

### Takeaway
Motion is restrained. It shows up as a looping animated or 3D hero (BOXT), fade-ins, carousels, and 200-300ms colour transitions on buttons. None of the sites measured used heavy scroll-jacking or parallax.

### Cited Findings
- BOXT: CSS `fadeIn` keyframe animations run on load (8+ elements on mobile). The hero mascot has a pause control, which means it is an animation or video. [BOXT](https://www.boxt.co.uk/) [verified/visual]
- Octopus: buttons transition `background-color 0.2s cubic-bezier(0.4,0,0.2,1)` and box-shadow. [Octopus](https://octopus.energy/heat-pump-explore/) [verified]
- Pimlico: 0.3s transitions on links and buttons. Four elements carry reveal or fade-type classes or attributes. [Pimlico](https://www.pimlicoplumbers.com/) [verified]
- Heatable: no CSS animations were running on mobile load; it uses a carousel with arrows. [Heatable](https://heatable.co.uk/) [verified]
- Carousels appear at BOXT (reviews), Wren (kitchen styles), Checkatrade (chips and jobs) and Heatable (tiles on mobile). Thumbtack has a scroll-down chevron. [visual]

### Inferences
- For Livearte, motion should stay at subtle fade-up section reveals (about 300ms), button colour transitions (about 200ms, Material standard easing) and possibly one ambient hero animation. More than that is not what the big brands do.

### Gaps
- Scroll-triggered animation was not tested by slow scrolling.
- `prefers-reduced-motion` handling was not checked.

## What reads as premium or trustworthy, versus dated or generic

### Takeaway
The premium cues are:
- A bespoke or licensed typeface with tight display tracking.
- A disciplined palette with one action colour.
- An ownable brand device (mascot, illustration, swash).
- Real branded photography in rounded containers.
- Large, confident headline sizes.
- Pill or 12px-radius components with almost no shadow.

The dated cues are:
- Uppercase condensed headings and diagonal bands (Roto-Rooter).
- Small H1s and default-looking colour pairings (Aspect's yellow on blue).
- Bootstrap-default greys.
- Google-default Montserrat with 13px body text (Wren).
- Cluttered sale furniture (countdowns, roundels).

### Cited Findings
- Heatable (72px H1 at -2% tracking, mint plus deep green, a serif accent, hand-drawn doodles) and Thumbtack (a custom variable font, cinematic full-bleed photography, teal-on-cyan CTA) are the most design-led of the set. [Heatable](https://heatable.co.uk/), [Thumbtack](https://www.thumbtack.com/) [verified/visual]
- Octopus commits to a fully dark, single-font, single-radius (12px) system with an illustrated mascot hero. It is very distinctive and very consistent. [Octopus](https://octopus.energy/heat-pump-explore/) [verified]
- British Gas runs a strict 1.125 modular type scale, a bespoke typeface, 4/8px radii and no shadows, which reads corporate, clean and trustworthy. [British Gas](https://www.britishgas.co.uk/) [verified]
- Roto-Rooter (uppercase condensed headings, a diagonal purple band, a red ticker strip, a giant phone number, a cut-out van composite) feels like an older direct-response design. [Roto-Rooter](https://www.rotorooter.com/) [visual]
- Aspect (a 31px H1 mid-page, yellow #F1FF24 text on blue buttons, uniform 8px radius, long trade grids) works but looks utilitarian. [Aspect](https://www.aspect.co.uk/) [verified/visual]
- Wren combines a polished full-bleed lifestyle hero with sale clutter (a red countdown bar, a 60% roundel), small 13px body text and Google Montserrat/Karla, which makes it retail-promotional rather than premium. [Wren](https://www.wrenkitchens.com/) [verified/visual]
- Pimlico is a modern refresh (inset hero card, pill buttons, -1% tracking on Sofia Pro) that still uses Bootstrap's #212529 heading colour and a heavy 167px two-row header. [Pimlico](https://www.pimlicoplumbers.com/) [verified]

### Inferences
- What lifts a site from template to brand, roughly in priority order:
  1. A large headline with tight tracking.
  2. One accent colour used only for CTAs, plus a brand-tinted pale section colour.
  3. An inset rounded hero with real branded photography and a form inside.
  4. A trust strip attached to the hero.
  5. Consistent radius tokens (one card radius plus pill buttons).
  6. Shadows that are absent or very soft (`0 4-6px 10-12px` at 8-12% opacity).
  7. One ownable device.
  8. No uppercase headings, no diagonal bands, no sale clutter.

### Gaps
- Aira, the Nordic heat-pump brand, could not be assessed beyond its 404 template, which used a custom face at 78px/1.0 and a minimal near-black-on-white style.
- No Dutch installer was measured.
- I found no third-party design critiques to cross-check these judgements. The premium/dated calls are my own assessment from measured values and screenshots.
