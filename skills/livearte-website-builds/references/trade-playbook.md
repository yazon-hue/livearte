# Trade playbook: what the national firms do, done honestly

This file comes from a teardown of British Gas, BOXT, Heatable, WarmZilla, HomeServe, Pimlico Plumbers, Aspect, Dyno-Rod, Checkatrade, MyBuilder, Rated People, Wren, Anglian, Everest and Safestyle, checked on 16 Dec 2026. The full report with sources is `reports/UK trades websites teardown.md` in the Livearte repo.

The national firms don't win on design. They win by **publishing their commercial terms**: fixed prices with what's included, rate cards, qualified response promises, one phone number everywhere, and a short "what happens next". They are also sloppy. On their own pages they show two different "from" prices, 83% and 80% for the same figure, 34k and 48k review counts, and three phone numbers. None shows a Gas Safe number, an insurance amount or a named engineer.

A one-to-five-person trade can copy almost all of the structure. It can **beat the nationals on checkable proof**: a register number linked to the register, a review count linked to its source, a published price, and the owner's face and name.

Every claim below must come from the brief (C11). If the brief lacks the fact, leave the element out and list the missing fact in your hand-off. Never write a placeholder that reads as true.

## Copy these

### Prices people can act on

- **Rate card (reactive trades).** A small table of the hourly or half-hourly rate by time band (weekday daytime, evenings, nights and weekends), with the minimum charge and the billing step ("1-hour minimum, then 15-minute steps"). Pimlico's rates page is the model.
- **"What we don't charge for" line** under the price, such as no call-out fee, no travel and no parking. Only list what the brief confirms.
- **Fixed-price jobs with an inclusions list** (installs, servicing). A checklist of what the price includes, plus what would raise it (BOXT's boiler pages). Every "from £X" says what that price covers.
- **Prices for consumers include VAT.** Or the site says "not VAT registered, no VAT charged". Never show "+VAT" alone.
- **Fees sit next to the headline price.** Any call-out, diagnostic, minimum or out-of-hours charge goes in the same block as the price, never in a footnote. If a call-out fee is deducted from the job, say "£X call-out, taken off the bill if you go ahead".

### Promises with their limits in the same line

- **Response times are qualified in the same sentence**: "We usually reach Poole and Bournemouth within 2 hours on weekdays." Never "1-hour response" on its own.
- **Opening hours match the brief and the schema exactly.** "24/7" is allowed only if the brief records a phone answered all night and night jobs actually taken. The ASA cleared Pimlico's "24/7" in Sept 2026 only because it had call logs and job records for every overnight hour.

### What happens next

- **Every service page gets 3 or 4 steps** from first contact to job done. Include the step where the cost is agreed before work starts, and the guarantee length.
- **Visits and surveys:** near the button, say how long the visit takes, what the customer gets and when the written quote arrives (Wren and Everest).
- **Emergency pages get a "while you wait" box** with 2 to 4 safety steps (turn off the stopcock, switch off at the fuse box, call the gas emergency line on 0800 111 999 if you smell gas). The trade must approve the steps; they come from the brief.

### Proof that can be checked

- **One phone number**, in the same format everywhere: header, hero, after each service section, sticky bar on mobile, contact page and footer (R8).
- **Accreditation badge with its number** as text beside the logo, linked to the trader's own entry on the scheme's public register (Gas Safe, NICEIC, NAPIT, TrustMark, MLA). Use the scheme's official artwork, unchanged. Copy beside a badge claims membership only: "Checkatrade member", never "Checkatrade approved".
- **Review cards copy the marketplace layout:** score and count with the source named and linked, then individual reviews showing the date (month and year at least), the source, the job type and the town or postcode district. Show a lower-scored review with the owner's reply when one exists; it reads as real.
- **A reviews policy page** linked from every page that shows reviews: no fake reviews, how reviews are collected, and no incentives offered.
- **The owner's face, name and years trading**, the insurance cover amount and the workmanship guarantee length. The nationals use stock photos; this is the easiest place to beat them.

### Quote and booking forms

- **Field order follows the marketplaces:**
  1. Job type first (choice or a text box with an example prompt).
  2. Postcode (`autocomplete="postal-code"`).
  3. An optional photo upload (`accept="image/*"`) on quote forms ("photos help us price it accurately").
  4. Name and phone last. Email is optional on emergency forms.
- **Above the button**, say when they'll hear back ("We reply the same working day"), from the brief.
- **An online price tool** may give an estimate or range only, with "fixed price confirmed after photos or a visit". Never "instant fixed price".

### Area pages

- **One page per town in the brief's coverage list, never a trade-by-town grid.** Each page has at least two facts specific to that town (jobs done there, a review from there, travel time) and shares no more than half its sentences with any other area page. Google calls pages "targeted at specific regions or cities that funnel users to one page" doorway abuse.
- **Say "we cover Wimborne", never "our Wimborne branch".** Give no address for a town where the business has no premises (ASA guidance on ghost addresses).

## Never copy these

They need a fleet, a call centre or an FCA permission, or they break UK law.

| Banned | Why |
|---|---|
| "24/7", "24 hour", "round the clock" without the evidence above | ASA rulings against ASAP Plumbers and Dial a Rod; DMCC Act misleading actions |
| An unqualified "within the hour", "same day" or "next-day installation" | ASA, 1st Active Drainage; Pimlico qualifies even its own promise |
| "No.1", "most trusted", "UK's favourite", "leading" | Unverifiable rank claims (C15). BOXT's rests on its own chosen measure |
| Countdown timers, "only 2 slots left", "offer ends tonight", "hurry", "today only" | DMCC Act banned practice 7 (false limited-time claims); ASA rulings against Wren |
| "Was/now", "% off", "save £X", "sale" | Only with proof the higher price was really charged first. Anglian and Everest were ruled against in 2020 for back-to-back "up to 40% off" |
| "Free quote" when a survey is charged; "no call-out charge" when diagnosis is charged | ASA call-out charges guidance (Rightio, 2020) |
| Finance wording: "pay monthly", "spread the cost", "0%", "APR", "£X a month", lender logos | Only with the trader's FCA reference number checked on the FCA Register, plus "credit broker, not a lender" and a full representative example. Most sole traders can't offer finance |
| Price-match or "beat any quote" | Needs a process to verify rival quotes |
| Several tracking phone numbers | Confusing (Pimlico shows three on one page), and breaks R8 |
| Badges for schemes not held, or held but lapsed | DMCC Act banned practice 3; Gas Safe has fined a trader £1,500 for using its logo on a website without being registered. Trading standards guidance says the web designer shares the blame |
| Animated counters ("1,200 boilers installed") | WarmZilla's showed "0" when its script didn't run (M3, M4) |
| Big-firm numbers: engineer counts, "45 years", review totals not linked to the live source | They can't be checked. C20: any figure repeated on the site must be identical everywhere, schema included |

## UK legal must-haves on every trade site

- **Limited company:** registered name, company number, registered office and place of registration in the footer (R5).
- **Sole trader or partnership:** the trading name, the owner's legal name when trading under another name, a geographic address (not a PO box), an email address, and the VAT number if registered.
- **Work agreed in the customer's home:** a "how we work" or terms page explaining the 14-day cancellation right, and that work can start sooner at the customer's request with proportionate payment.
- **Cookies:** since 5 Feb 2026, first-party statistics-only analytics need no consent. Ad pixels, cross-site analytics, Google Maps, YouTube and review widgets still do. Load nothing from those before consent; use click-to-load embeds (P6). "Reject" is as easy to press as "Accept".

## From the house style: tests before hand-off

These come from Livearte's house design method. They are the habits that stop a site looking like every other one.

- **The only line.** Before writing copy, write one sentence this business can say that its local competitors can't, using only facts from the brief, such as "The only Gas Safe engineer in Poole who publishes his rates". Put it in DESIGN.md and use it near the hero. If no such line can be written, say so in the hand-off rather than inventing one.
- **Look at the local competitors' colours.** Before choosing the primary colour, note the main brand colour of three or four competitors in the same town and trade (from their sites). Pick a hue clearly away from them, the same way T12 keeps Livearte clients apart.
- **One image treatment.** Every photo on the site gets the same crop ratios, the same colour grade and the same corner style, written in DESIGN.md. A mix of untreated phone photos and stock reads as a template.
- **The default-look check.** If the site shares three or more features with a stock look (centred hero over three icon cards, Inter on white, purple-to-blue gradient, rounded pill buttons everywhere, a stats strip), stop and change direction before hand-off.
- **The blind test.** Give screenshots only (desktop and phone, first screen and one service page) to a fresh reviewer with no brief. Ask: what business is this, where does it work, what would a job roughly cost, and how do you contact it? It passes when the answers match the brief. If the reviewer can't say what the business is from the first screen, rewrite the H1 to say it literally.
