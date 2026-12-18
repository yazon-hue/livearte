# House benchmark: LP Drainage (lpdrainage.co.uk)

LP Drainage is a site Livearte built for a real client. **Every site you build must look at least this finished, and should beat it** on the points listed under "Beat it".

These notes and measurements are from the live site on 18 Dec 2026, at 1440px and 375px wide. You may not be able to open the site from your sandbox, so everything you need is written down here.

## What it is

A one-page site for a drainage and groundworks firm. Two people answer the phones, and it covers domestic and commercial work. It has about 400 words and 5 photos of real jobs, with no form. The calls to action are calls and an email.

## Page order (8 bands, 3 background colours)

| # | Band | Background | What's in it |
|---|---|---|---|
| 1 | Header (sticky) | white | Logo mark (a water drop in a rounded square) with "LP DRAINAGE / DRAINAGE & GROUNDWORKS", four anchor links, one blue "Contact us" button with a phone icon |
| 2 | Hero, 663px tall | full-bleed photo of their own trench work under a navy-to-blue gradient (100°, navy at 94% fading to blue at 35%) | Amber eyebrow "DOMESTIC & COMMERCIAL DRAINAGE", a 6-word H1 in two sentences ("Blocked drains cleared. Drainage done properly."), a 25-word subline, one amber "Contact us ↓" button |
| 3 | Promise strip | pale grey | Four ticked promises, each a bold line and a short qualifier ("Free quotes · Price agreed before we start") |
| 4 | Welcome | solid brand blue | Big uppercase "WELCOME TO LP DRAINAGE" on the left, three short paragraphs on the right |
| 5 | Services | white | Eyebrow, H2 "Much more than just drainage", a one-line intro, then 8 cards in a 4×2 grid. Each card has a small line icon, a name and one sentence of 9 to 14 words |
| 6 | Why us + urgent box | pale grey | Left: H2 "Straightforward, honest drainage" and 8 ticks in two columns. Right: a navy card, "Got a blocked drain right now?", with both phone numbers in large amber type and "A photo by text helps us bring the right kit" |
| 7 | Recent jobs | white | One large photo plus four smaller ones in a mosaic, each with a specific caption ("Crate soakaway install", "French drain beside patio") |
| 8 | Contact | navy | "Get your free quote" on the left; three contact tiles on the right (call or text ×2, email), each with an amber icon |
| 9 | Footer | darker navy | © line and contacts |

On a phone there is a **sticky bottom bar** with "Call now" and "Email".

## Measured design system

| Item | Value |
|---|---|
| Fonts | Two families. Archivo 700/800 for display text, Public Sans 400/500 for body text |
| H1 | 67px at 1440px wide, 38px at 375px; weight 800; line height 1.08; white on the photo |
| H2 | 29px, uppercase, weight 800, tracked +0.01em (the "WELCOME" band is bigger) |
| Card title | 19px, weight 700, navy |
| Eyebrow | 12.8px, uppercase, weight 700, tracked 0.16em, amber `#ffb21a` |
| Body | 16px, line height 1.65, ink `#14232d`, muted `#53656f` |
| Palette | navy `#0c2c40` (hero, contact, urgent box), brand blue `#1592cf` (welcome band, header button), deep blue `#0b5f8f`, sky `#e8f5fc`, grey `#f2f5f7` (alternate bands), line `#dde7ec`, amber `#ffb21a` (calls to action, eyebrows, phone numbers only) |
| Container | 1,160px |
| Primary button | 59px tall, 17.6px label, 6px radius, amber with navy text |
| Cards | 10px radius, 1px line border, no shadow |
| Motion | Almost none: hover lift on service cards, slow zoom on gallery photos, both switched off under reduced motion |
| Phone | No sideways scrolling at 375px; sticky call and email bar |

## Why it works (match all of these)

1. **The client's own photos, of the actual work.** Trenches, pipework, a crate soakaway, a French drain by a patio. The hero is their own job, not a stock image. Every gallery caption says what the job was.
2. **Plain, literal words.** The H1 says what they do in 6 words. Each service is one practical sentence. Nothing is poetic, and the voice sounds like a tradesman talking.
3. **One action colour.** Amber appears only on the button, the eyebrows and the phone numbers, so the eye goes straight to "Contact us" and the numbers.
4. **A colour system from one hue.** Navy, blue, sky and grey are all the same blue family, and the bands alternate (navy, grey, blue, white, grey, white, navy). That gives rhythm without a single decorative graphic.
5. **The urgent-job box.** A dark card that speaks to someone with a problem right now, with the numbers at 30px+ and a practical tip (text a photo). It is the strongest piece of conversion on the page.
6. **Promises next to their conditions.** "Free quotes · Price agreed before we start" and "Homes & businesses · Landlords and agents welcome". Each claim has its own qualifier.
7. **Short.** About 400 words, in short blocks. Each service gets one sentence.
8. **Done on a phone.** A 38px H1, a sticky call bar and no sideways scrolling.

## Beat it (where Livearte's rules ask for more)

LP Drainage is the minimum standard, not the ceiling. Sites built now must also:

| LP Drainage | Do better |
|---|---|
| No town or area anywhere on the page | Name the town in the H1 or the place eyebrow, and add an area section with real districts (C7, C26 in `trade-design.md`) |
| No reviews or ratings | Show real reviews with source and date, linked to where they came from, when the brief has them (R1, `trade-playbook.md`) |
| No owner or team names | Name the owner and say who turns up (an About section with a real photo or a photo space) |
| "Fast response · Urgent call-outs prioritised" is unqualified | Qualify response times with hours and area ("usually within 2 hours in Poole, Mon to Sat") (`trade-playbook.md`) |
| Boiler and electrical work listed with no registration shown | Any gas or electrical work shows the Gas Safe or NICEIC/NAPIT number from the brief, linked to the register. Never list regulated work without it |
| Two mobile numbers | One main number in the header and the call bar; a second only if the brief says who answers it |
| Uppercase H2s and normal tracking on the H1 | Sentence-case headings with tight display tracking (T14 in `trade-design.md`) |
| Pure white background | Paper and ink tinted from the brand hue (K14) |
| No prices | Publish typical prices or "from" prices with fees when the brief gives them (`trade-playbook.md`) |
| No LocalBusiness structured data, a Gmail address, a hosting badge | Schema.org LocalBusiness, a domain email where the client has one, and no third-party badges |
| The promise strip and the "why us" ticks repeat each other (free quotes, price agreed, urgent call-outs, homes and businesses) | Each promise has one home (C22): put it in the strip, and give "why us" things the strip doesn't say |
| Motion is hover only | Add the motion kit's hero entrance and photo curtain (`motion-kit.md`) |

## How to use this file

- **Before the design contract:** compare your plan with the page order and the design system above. Your page must have the same quality of parts: an action-colour system, alternating bands from one hue, a hero on a real photo (or a labelled photo space), a promise strip, an urgent-job box for trades that take emergency work, a captioned job gallery, and a dark contact band.
- **Before hand-off:** look at your home page at 1440px and 375px and ask whether it is at least as finished as LP Drainage. If any band looks emptier, flatter or more generic than the matching band here, fix it before hand-off.
