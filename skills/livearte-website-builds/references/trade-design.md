# Trade design benchmarks: what good trade sites look like, in numbers

This file comes from measurements of 30+ live sites on 16 Dec 2026:
- **National brands:** British Gas, BOXT, Octopus, Heatable, Pimlico, Aspect, Checkatrade, Wren, Thumbtack, Roto-Rooter.
- **Award-recognised small trade sites:** Konk Electrical, DC Carpentry, Klindworth Roofing, Haven Constructions and others.
- **The baseline:** typical small UK trade sites on page 1 of Bing, plus rival agencies selling £500 to £1,500 sites.

The full report is `reports/Trades website visual design.md` in the Livearte repo.

**What the research found:** good and average trade sites use almost the same section order. The good ones win on three things: **type confidence**, a **restrained palette** and **real local proof**. A free template already has big type, so Livearte wins on what a template can't have:
- a palette drawn from the client's own van or logo
- the owner's name
- real jobs listed with town and date
- review counts linked to their source

Use these values unless DESIGN.md records a reason to differ. They sit alongside the rules in `rules.md`. Where a value here is tighter than a rule, follow this file.

## Typography

| Element | Value | Seen on |
|---|---|---|
| H1, desktop (1440px) | 64–104px, written as `clamp()` in rem (T10) | Heatable 72, Pimlico 64, DC Spaces 74, Konk 97 |
| H1, mobile (375px) | 36–48px | Heatable 48, Pimlico 32 to 48 |
| H2, desktop | 40–60px | |
| H1 length | 10 words at most, still naming the trade and area (C7) | |
| Display tracking | −0.02 to −0.045em on text 48px and up; −0.01 to −0.02em at 24–48px; 0 on body | British Gas, Heatable, Thumbtack, DC Spaces |
| Display line height | 0.95–1.05 at 64px and up; 1.0–1.2 below | Design-led sites 0.86 to 1.0 |
| Body | 17–20px on desktop, line height 1.5–1.6 | Wren's 13px body reads as dated |
| Families | One family for headings and body by default. A second only as a justified display face used on two element types at most | Konk, Haven, DC Spaces, BOXT, Octopus, Thumbtack all use one |
| Giant word (optional) | At most one per page at 11vw or more, as a section label, the wordmark or the closing call to action. Sentence or lower case, and it must not cause sideways scrolling at 360px | Klindworth, Konk |

A small, timid H1 (31–32px, as on Aspect and Roto-Rooter) is the clearest sign of a dated site. Normal tracking on big headings is the second.

## Colour

- **Tinted paper and ink, never #fff and #000.** Derive both from the primary hue:
  - surface: OKLCH lightness 0.96–0.99, chroma 0.005–0.02
  - ink: lightness 0.15–0.25, same hue
  - alternate sections: a pale tint 3–6% darker than the surface, same hue (Pimlico #EDF0F7, Thumbtack #EAF6FA)
- **One action colour, used only for actions:** primary buttons, button-like links and at most one emphasised headline phrase. Never a section background or a decoration (BOXT green, Octopus pink, Pimlico red).
- **One or two dark or primary-colour bands, full width**, about two-thirds down the page. Use them for the guarantee, the coverage area or the closing call to action. Every strong national site has exactly one.
- **Take the primary colour from the client's van, logo or shopfront** when the brief has one, then check it against T12 and local competitors (`trade-playbook.md`).

## Page composition

- **Home page: 8 to 11 sections**, at least 3 different layouts and 2 backgrounds (the preview standard in SKILL.md). The order that both national and award-winning sites converge on:
  1. Hero
  2. "What's going on at yours?" triage (repair and emergency trades: each common problem links to its service)
  3. Services, numbered
  4. Proof: reviews with source and count, accreditations with numbers
  5. How it works (3 or 4 steps)
  6. Recent jobs
  7. The dark band (guarantee or coverage)
  8. Area
  9. About the owner
  10. FAQ
  11. Contact
- **Container width 1,120–1,320px**, text measure still 65 characters (T6). Full-bleed bands are fine.
- **Hero: pick one of three** and record which in DESIGN.md:
  1. **Inset card:** the photo or photo space sits in a rounded container (16–24px radius, 16–24px side margins) with the text on a scrim inside it. This is the current UK pattern (Pimlico, BOXT, Aspect, Octopus).
  2. **Asymmetric split:** text 55–65%, image 35–45%, or the reverse (Checkatrade, Heatable).
  3. **Type-led colour field:** big type on the brand colour, with the photo offset or overlapping the edge.

  A full-bleed photo hero only with a landscape photo of 2.2:1 or wider and the text contrast rule (K12) met.
- **No form in the hero for a single-area trade.** The nationals put postcode boxes there to route national traffic. A local trade's quote form belongs in the contact section, in the marketplace field order (`trade-playbook.md`).
- **Shadows:** one shadow token at most (blur 16px or less, opacity 12% or less), and none on static content cards.

## Components

- **Primary button:** 52–60px tall, label 17–18px at weight 500–600, one radius token. A pill only with a DESIGN.md reason, and then never also on chips, badges and inputs.
- **No auto-advancing carousels or sliders.** Show reviews as 2 to 4 static cards. A manual swipe row is allowed on screens 768px wide or narrower only. Sliders were on 4 of the 10 typical small sites sampled, all of them dated.
- **One big evidenced number, not a stat strip.** The signature number shows one or two figures, each from the brief (years trading, jobs done), with review counts linked to their source. A row of four stats is the template look; the free Framer template's are placeholders.
- **Place eyebrow:** a short line above the H1 naming the area ("Poole · Bournemouth · Wimborne"), 12–14px. Once the area is there or in the H1, don't repeat it in the subline (C22).
- **Recent jobs as data:** job name, town and month or duration, plus one line ("Combi swap · Parkstone · March 2026"). No adjective captions like "Another happy customer".

## Words

- **The home page's main content runs 500–900 words.** The design-led sites run 411–983; the typical ones are thin (4 of 10 under 350 words) or bloated (2 of 10 over 1,400).
- **Short blocks:**
  - service blurbs 10–25 words
  - section intros 40 words at most
  - hero subline 25 words at most
- **Say each thing once (C22).** Each fact has one home on the page.

## Photos

- **One close-up craft shot is required on every trade home page**, as a photo or photo space: copper pipework, a consumer unit, a joint, a finish. Konk makes electrical work look premium with close-ups of a busbar and lit stair treads.
- **Crop ratios, one set per site, recorded in DESIGN.md:**
  - hero 2.2:1 to 3:1 on desktop (4:5 or 1:1 on mobile)
  - cards 3:2 or 4:3
  - people 3:4 to 3:5
- **13 or 14 images are enough.** The award-recognised small sites look rich with that many because every one is specific.

## Mobile

- **No sideways scrolling at 360, 375 or 768px wide** on any page (`document.documentElement.scrollWidth` no greater than `clientWidth`). Three of the ten typical sites failed this.
- **Phone button in the header and a sticky call bar** (N5, F16). Even the good small sites overdo the phone links (9 to 12 per page); stay within C22's 3 in the main content.

## What Livearte's £950 gives that rivals don't

Rival agencies sell on low monthly cost, leads and SEO, almost never on how the site looks or reads:
- Websites 4 Trades: £30 a month, the customer supplies the photos.
- Yell: from £299 a month on a 12-month minimum, built on Wix.
- Tea Powered: £2,500 plus a monthly fee.

So the build itself must show what the customer gets:
- copy written for their trade and town
- a type and colour system made for them
- their own photos, or labelled spaces for them
- a layout tested on a 375px phone
- no lock-in

Every one of those has to be visible on the first screen and in the first scroll.
