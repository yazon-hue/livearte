# UK reactive and emergency trades websites: teardown for a small trade site

Date checked: 16 December 2026. Legend: **[V]** means verified on the live page by fetch that day (fetched text, not a visual render, so font sizes and pixel placement are not measurable). **[S]** means secondary (search-result summary or a third party). Sites that refused automated fetch (HTTP 403) are listed under Gaps.

Coverage: Pimlico Plumbers, Aspect and Dyno-Rod were fetched in depth. HomeServe and Mr. Central Heating returned 403, so only secondary data. No strong UK independent was verified on its own pages, so independents appear only through practitioner guidance and MLA/Which? material.

## Emergency handling (24/7 statements, phone placement, rate disclosure, what happens next)

### Takeaway
The big London operators state "24/7" in the headline and immediately qualify the response promise with an asterisk ("we aim to... within one hour... wherever possible"). They repeat one phone number in five or six places: top bar, nav/mega-menu, hero, mid-page block, sticky element and footer. Pimlico and Aspect publish rates by time band. Pimlico prints a full ex-VAT table on /rates/. Aspect shows "from" half-hourly rates on paid landing pages but hides exact figures on its main site behind a postcode and service lookup. The detail most worth copying is the footnoted, conditional response promise. The thing to avoid is listing several different phone numbers, which both Pimlico and Dyno-Rod do.

### Cited Findings
- [V] Pimlico emergency page headline: "Emergency plumbers, here for you 24/7" with "1-hour emergency response*". The footnote reads "We aim to attend your property within one hour of your call, wherever possible", and same-day attendance is "Subject to engineer availability, location and traffic". Estimated attendance time is confirmed at booking. — [Pimlico emergency plumber](https://pimlicoplumbers.com/services/plumbing/emergency/)
- [V] Pimlico phone placement: 020 8108 0808 appears in the top bar, labelled "24hrs & emergencies", in every mega-menu, beside each Call/Book button and in the footer. The same page also shows 020 8015 7552 (in the FAQ) and 020 4527 4173 (FAQ follow-up, bottom banner and sticky "Call us" element), so there are three numbers on one page (probably call tracking, but it reads as inconsistent). — [Pimlico emergency plumber](https://pimlicoplumbers.com/services/plumbing/emergency/); [Pimlico rates](https://pimlicoplumbers.com/rates)
- [V] Pimlico "what happens next" has three steps: (1) contact the 24/7 call centre, (2) the plumber diagnoses and "costs are explained before work begins", (3) repairs are tested, with a 12-month workmanship guarantee subject to terms. The FAQ covers what to do while waiting: turn off the stopcock ("usually under the kitchen sink") and switch off electrics at the fuseboard if safe. It also says specialist parts may need a return visit. — [Pimlico emergency plumber](https://pimlicoplumbers.com/services/plumbing/emergency/)
- [V] Pimlico pricing language on the emergency page: "Same Prices, 7 Days a Week", emergency visits at "no extra cost", and charges "in 15-minute increments after the first hour". — [Pimlico emergency plumber](https://pimlicoplumbers.com/services/plumbing/emergency/)
- [V] Pimlico /rates/ says "No call out fee", "No ULEZ charge", "No emergency premium" and "We aim to be with you in 1-hour in an emergency at no extra cost". It also lists what is not charged: "call-out, travel time, fuel, Congestion/ULEZ". The out-of-hours price is built into time bands instead of being a separate surcharge (see Pricing). — [Pimlico rates](https://pimlicoplumbers.com/rates)
- [V] Aspect homepage: "24-hour property maintenance experts, covering London and the South East". The booking team is "ready to take your call any time of day or night". Plumbing is "here 24/7", electrics "on call 24/7" and roofing only "on call 7 days a week", so the availability claim differs by trade. In the fetched text, the header held an unlabelled tel: link and the visible number 020 3936 1120 appeared in the footer. — [Aspect home](https://www.aspect.co.uk/)
- [V] Aspect's paid landing page (boiler repair London) puts "1-hour priority attendance" in the header and the "Why choose Aspect?" section. The body says "We aim to have an engineer on-site within 1 hour of booking", phrased as an aim, not a guarantee. A tap-to-call number appears in the header, hero, the "Need free advice" block ("Call 7 days a week") and the footer. — [Aspect boiler repair London landing page](https://www.aspect.co.uk/ldg/heating-hot-water/boiler-repair-london-102/)
- [V] Aspect's "what happens next" on the landing page runs: book via portal or call → engineer dispatched, aiming for 1 hour in emergencies → engineer explains "the work required, the time it will take, and the associated costs" → parts come from van stock or suppliers → 12-month workmanship guarantee. — [Aspect landing page](https://www.aspect.co.uk/ldg/heating-hot-water/boiler-repair-london-102/)
- [V] Dyno-Rod headline: "24hr local drains and plumbing experts". Supporting lines are "Book a local engineer 24/7 365, at a time that suits you" and "24-hour emergency response across the UK". The number 0333 242 2178 appears in the top bar, nav, mobile header, hero, the "Want to talk to someone?" block and the footer. A body paragraph gives 0330 242 2178 instead. A footnote explains the cost of calling 0330/0333 numbers. — [Dyno-Rod home](https://www.dyno.com/)
- [S] HomeServe offers one-off emergency repairs to people without cover ("Don't worry, we offer one-off emergency repairs too!"). Plumbing/drainage line: 0330 0247 064. — search summary of [HomeServe repairs](https://homeserve.co.uk/repairs) (page returned 403 to fetch)

### Inferences
- The pattern is: headline claim ("24/7") → asterisked aim ("we aim to... wherever possible") → booking confirms the ETA. A one-person trade can copy the structure honestly, for example "Same-day call-outs most weekdays. I'll confirm an arrival time when you call."
- A single number, repeated about 5 times (top bar, hero, mid-page, sticky bar, footer), is the norm. Several numbers on one page hurt trust and NAP consistency, so a small site should use one.
- A "while you wait" safety block (stopcock, fuseboard) is cheap, useful and differentiating content for an emergency page.

### Gaps
- Exact phone font size and pixel placement could not be measured, because the fetch returns text, not rendered layout.
- I could not tell whether Dyno-Rod's FAQ "Are your engineers available 24/7?" has an answer. It was empty in the fetched text.
- Mr. Central Heating's emergency/same-day wording was not retrieved (403).

## Booking (forms, slot pickers, field counts, postcode-first, confirmation)

### Takeaway
None of the verified sites showed a true calendar slot picker in fetched content. Aspect and Dyno-Rod hand off to a separate booking portal (/book-online, customer portal). Pimlico uses a six-field "booking request" form repeated about six times on the page. Aspect's widget asks for the trade first, then postcode, then "Check availability". Postcode is used for coverage checks and pricing, not always as the first field.

### Cited Findings
- [V] Pimlico form fields: Service (required, dropdown of 13 trades), Postcode (no asterisk), Name (required), Contact Number (required), Email (required), Details about the issue (no asterisk). Button: "Send Booking Request". A consent line links to T&Cs and Privacy, plus a hidden honeypot field. The form repeats about 6 times on the emergency page. — [Pimlico emergency plumber](https://pimlicoplumbers.com/services/plumbing/emergency/); [Pimlico rates](https://pimlicoplumbers.com/rates)
- [V] The Pimlico locations hub has a postcode checker that returns either a confirmation of coverage or an out-of-range message. — [Pimlico locations](https://pimlicoplumbers.com/locations/)
- [V] Aspect's homepage widget asks "What do you need help with?" (trade dropdown), then "Your postcode", then a "Check availability" button. The header "Book now" goes to a customer portal, and there is also a callback request form. — [Aspect home](https://www.aspect.co.uk/)
- [V] On Aspect's main site, rates appear only after you enter postcode and service in a "Get Prices" tool. "A discount of £10 is automatically applied to jobs when booking online." — [Aspect time-on-site pricing](https://www.aspect.co.uk/pricing/time-on-site/)
- [V] The Aspect pricing page offers three routes: "Book now" (portal), a 24/7 phone line and a callback form. Callback confirmation reads "We'll get back in touch with you." — [Aspect pricing](https://www.aspect.co.uk/pricing/)
- [V] Dyno-Rod's hero "Book Today" form has the prompts "I'd like help at", "What is the issue?" and "To", then "Book Now" (dyno.com/book-online). The copy says "simply book online or call". — [Dyno-Rod home](https://www.dyno.com/)
- [S] HomeServe one-off jobs are "paid upfront", and an optional £5/month membership lowers the price. — search summary of [HomeServe boiler repair](https://www.homeserve.co.uk/repairs/boiler-repairs) (body not retrievable)

### Inferences
- For a one-person trade, a "request" form with 4 required fields (job type, postcode, name, phone) and 1 optional field (details or photo) matches Pimlico's pattern. Make email optional, because for emergencies a phone number matters more. Pimlico's choice to require email but not postcode is arguably backwards for a coverage-limited trade.
- Aspect's £10 online-booking discount is a measurable lever to push routine jobs online while emergencies stay on the phone.
- Confirmation copy at the big firms is minimal ("We'll get back in touch"). A small trade can beat it by stating a response time, for example "I reply within 30 minutes, 8am–6pm".

### Gaps
- Booking-portal internals (slot picker, confirmation emails or SMS) at Aspect and Dyno-Rod sit behind portals and were not fetched.
- HomeServe's and Mr. Central Heating's booking flows were not retrieved (403).

## Pricing presentation (hourly, fixed, minimums, VAT, out-of-hours)

### Takeaway
Pimlico publishes the most copyable model: a per-trade table across three time bands, ex VAT, with a 1-hour minimum then 15-minute increments, no call-out fee and no emergency premium (because the night band already costs more). Aspect uses half-hour units with a 1-hour minimum, shown "from £X + VAT" by band, and splits jobs into three types: set-price, half-hourly and scoped. Dyno-Rod and HomeServe lead with "fixed-price quote, no call-out fee" and publish few numbers.

### Cited Findings
- [V] Pimlico heading "Rates & Fixed Prices* (excl. VAT)". Hourly rates for 7am–6pm / 6pm–12am / 12am–7am, all Monday–Sunday:
  - Plumbing £130/£170/£210
  - Heating & Gas £130/£180/£230
  - Electrics £115/£165/£215
  - Carpentry & Locksmiths £110/£145/£215
  - Roofing £105/£140/£210
  - Drains, Jetting & CCTV £150/£200/£225
  - Building & Plastering £100/£135/£205
  - Leak detection £165 (day only)

  Fixed prices: Boiler Service or Gas Safety Certificate £125 (day) / £165 (evening); combined £220/£280; appliance disposal £80 per item. Minimum 1 hour, "Thereafter we charge in 15 minute increments." There is no separate bank-holiday band. — [Pimlico rates](https://pimlicoplumbers.com/rates)
- [S/conflict] A search snippet described the Pimlico rates page as dated January 2024. The fetched page showed no date, a "© 2026" footer and 2026 image paths. Treat the figures as live on 16 Dec 2026 but undated. — [Pimlico rates](https://pimlicoplumbers.com/rates)
- [V] Aspect landing page, half-hour rates: "Half hour rates from £54.00 + VAT" on weekdays; evenings and weekends "From £69.75 + VAT"; late nights 9pm–7am "From £90.00 + VAT". Charged "in half-hour increments (1-hour min.)". "Parts and materials are charged in addition to time." There is "no extra charge" for heating emergencies. Discounts: 5% for half a day (4h+) and 10% for a full day (8h+). — [Aspect landing page](https://www.aspect.co.uk/ldg/heating-hot-water/boiler-repair-london-102/)
- [V] Aspect's three job types: half-hourly ("apply to call-out and maintenance work without sending an estimator", for example unblocking a toilet or replacing sockets); set price ("The cost is fixed before your tradesperson arrives"); scoped ("We'll give a fixed price before starting", for example boilers or rewires). Not charged: parking, fuel or travel time, Congestion Charge, ULEZ. Charged: parts and materials, plus their collection. If you get an investigation and don't proceed, you pay for time to that point. — [Aspect pricing](https://www.aspect.co.uk/pricing/); [Aspect time-on-site](https://www.aspect.co.uk/pricing/time-on-site/)
- [V] Dyno-Rod: "We never charge for call-outs and you'll always get a fixed price quote upfront, before any work begins." No figures are shown on /prices. Guarantee: "3-month guarantee**", subject to T&Cs. — [Dyno-Rod prices](https://www.dyno.com/prices)
- [S] HomeServe boiler repair: one-off £230 without membership, or £210 including the annual £5/month membership. — search summary of [HomeServe boiler repair](https://www.homeserve.co.uk/repairs/boiler-repairs)
- [S] Benchmark: British Gas one-off boiler repair "from £295", or £280 with free membership, with same-day repair if you call before 11am. — search summary of [British Gas boiler repairs](https://britishgas.co.uk/home-services/boilers-and-heating/boiler-repairs.html)
- [S] Locksmiths: MLA-affiliated pages say many locksmiths charge no call-out fee in normal hours, but fees may apply "after 6pm", on bank holidays or for long distances. Indicative prices are £100 for a basic euro cylinder and £130+ for a mortice lock replacement. They advise customers to ask whether VAT is included. A Which? Trusted Trader locksmith charges "a set labour fee plus the cost of any parts", with no hourly rate. — [locksmiths.co.uk lock replacement](https://www.locksmiths.co.uk/services/house-and-home/lock-replacement-change-fitting/); [Which? Trusted Traders](https://trustedtraders.which.co.uk/businesses/locksmith-services-ltd)

### Inferences
- Pricing model to copy: (a) state the minimum (1 hour) and the increment (15 or 30 minutes); (b) show 2–3 time bands instead of an "emergency surcharge"; (c) say inc or ex VAT explicitly, and for a non-VAT-registered sole trader say "no VAT charged"; (d) list what is not charged (call-out, travel, parking) and what is (parts at cost or with markup).
- Both London firms quote ex VAT. Consumer-facing small trades are clearer quoting inc VAT, or noting they aren't VAT registered. The UK's consumer price-indication rules generally expect the total price to be shown to consumers (not checked in this research; flag for verification).
- Labelling prices "from" on landing pages (Aspect) keeps headline numbers low. It works only if the full table is one click away.

### Gaps
- Aspect's exact per-trade main-site rates sit behind the postcode tool and were not retrieved.
- Mr. Central Heating prices were not retrieved (403, and no search hits).
- HomeServe's one-off plumbing/drainage pricing was not found.
- Dyno-Rod publishes no actual figures.

## Service and area page structure (URLs, doorway risk, FAQs, schema)

### Takeaway
None of the verified large sites builds a trade × town matrix. Pimlico uses /services/{trade}/ plus /locations/{borough}/ (about 36 London entries with a postcode checker). Aspect uses /trades/{service}/ plus /locations/{county}/. Dyno-Rod uses short service slugs plus a /local-engineers hub. Aspect's paid landing pages (/ldg/...-london-102/) carry the "London" keyword instead. Google's spam policy names "multiple... pages targeted at specific regions or cities that funnel users to one page" as doorway abuse.

### Cited Findings
- [V] Pimlico URL patterns are `/services/{trade}/` (for example /services/plumbing/emergency/) and `/locations/{borough-slug}/` (for example /locations/westminster/). Regions: Central 3, East 7, Greater 3, North 7, South 12, West 4, so 36 entries against the stated "all 32 London boroughs". There are no trade × location pages. — [Pimlico locations](https://pimlicoplumbers.com/locations/)
- [V] Aspect uses `/trades/[service]/` (for example /trades/plumbing-and-cold-water/) and `/locations/[county]/` (for example /locations/london/), with no combined pattern. Paid landing pages use `/ldg/heating-hot-water/boiler-repair-london-102/`. — [Aspect home](https://www.aspect.co.uk/); [Aspect landing page](https://www.aspect.co.uk/ldg/heating-hot-water/boiler-repair-london-102/)
- [V] Dyno-Rod uses top-level slugs (/blocked-drains, /plumbers, /prices, /book-online) and a /local-engineers hub. No city URL pattern appeared on the homepage. — [Dyno-Rod home](https://www.dyno.com/)
- [S] The MLA directory uses city pages such as /locksmith-birmingham/ and /locksmith-liverpool. — search results from [locksmiths.co.uk](https://www.locksmiths.co.uk/locksmith-birmingham/)
- [V] The Pimlico emergency-page FAQ covers six topics: leak steps, when to call, call-out costs, arrival times, actions while waiting, and same-day fix or return visits. — [Pimlico emergency plumber](https://pimlicoplumbers.com/services/plumbing/emergency/)
- [V] Google doorway abuse is defined as "when sites or pages are created to rank for specific, similar search queries". Examples: "pages targeted at specific regions or cities that funnel users to one page", and "substantially similar pages that are closer to search results than a clearly defined, browseable hierarchy". — [Google spam policies](https://developers.google.com/search/docs/essentials/spam-policies)
- [V] Google LocalBusiness structured data requires `name` and `address`. Recommended properties include `telephone`, `url`, `geo` (at least 5 decimal places), `priceRange` and `openingHoursSpecification`. Google says to use "the most specific LocalBusiness sub-type", and allows multiple types in an array, for example `["Electrician","Plumber","Locksmith"]`. For 24/7, set opens 00:00 and closes 23:59. `aggregateRating`/`review` are recommended "only... for sites that capture reviews about other local businesses", so self-hosted reviews of yourself won't get review stars. — [Google LocalBusiness docs](https://developers.google.com/search/docs/appearance/structured-data/local-business)
- [S] UK practitioner advice: "Create a page for each town you cover" (Whito), and "Avoid thin location pages that just swap town names... to avoid being seen as a doorway page" (ProfileTree). — [Whito plumber website guide](https://whito.co.uk/plumbers/plumber-website-guide-uk/); [ProfileTree local SEO for plumbers](https://profiletree.com/local-seo-for-plumbers/)

### Inferences
- For a one-person trade, the safe structure is:
  - one page per service (`/services/boiler-repair/`);
  - a small number of genuine area pages (`/areas/{town}/`), each with real local proof such as jobs done there, typical housing stock, travel time and reviews from that town;
  - no trade × town spin. The big firms with 200+ engineers don't do it either.
- Schema: use a `Plumber`, `Electrician`, `Locksmith` or `RoofingContractor` subtype (only Plumber/Electrician/Locksmith were confirmed on Google's page; RoofingContractor and HVACBusiness are schema.org types, not verified here). Use real opening hours, not 00:00–23:59 unless genuinely staffed. Add `areaServed`, a schema.org property not covered by Google's doc. Don't expect review stars from self-hosted reviews.

### Gaps
- Whether Pimlico, Aspect or Dyno-Rod emit LocalBusiness, Service or FAQPage JSON-LD was not checked, because the fetch tool returns rendered text, not script tags. Use a view-source or Rich Results Test pass.
- The content of an individual Pimlico location page or a Dyno-Rod local-engineer page was not retrieved.
- No well-regarded UK independent's area-page set was verified on-page.

## Trust (engineers, accreditations, guarantees, reviews, insurance)

### Takeaway
The big firms use scale numbers (230+ engineers, 1,200+ engineers, 45 or 60 years), accreditation logo strips and Trustpilot "Excellent" wording, usually without a numeric score. Guarantees are 12 months (Pimlico, Aspect) or 3 months (Dyno-Rod, British Gas). Engineers are not named or photographed. Stock images dominate, which is the gap a sole trader can fill.

### Cited Findings
- [V] Pimlico shows "Over 45 Years' Experience", "230+ engineers across London", "DBS-checked professionals", "85% First-Time Fix Rate" and "9/10 customers would recommend us". It says it is rated Excellent on Trustpilot, with no score in the text. Logos: NICEIC, Gas Safe, Alcumus, CHAS, NFRC, FMB. Images are stock-style, and engineers are named only inside reviews. The workmanship guarantee is 12 months. — [Pimlico emergency plumber](https://pimlicoplumbers.com/services/plumbing/emergency/)
- [V] Aspect: Gas Safe for heating, NAPIT and "British Standard BS 7671" for electrics, NFRC for roofers. The landing page adds WaterSafe, BESA, SafeContractor and CHAS. The guarantee is "up to 12 months" and the firm says it is "fully insured" without stating amounts. No individual tradespeople are named. The landing page shows 7 reviews with no total count. — [Aspect home](https://www.aspect.co.uk/); [Aspect landing page](https://www.aspect.co.uk/ldg/heating-hot-water/boiler-repair-london-102/)
- [V] Dyno-Rod: Which? Trusted Trader, Trustpilot "Rated Excellent" with no number, a 3-month guarantee, "over 60 years", 50+ franchisees, 1,200+ engineers, Centrica ownership and ISO 14001. — [Dyno-Rod home](https://www.dyno.com/)
- [S] British Gas one-off plumbing repairs carry a 3-month guarantee on the repair. — search summary of [British Gas plumbing](https://www.britishgas.co.uk/plumbing/services.html)
- [S] The MLA Approved Company scheme means the firm is "vetted via a DBS Security Check, regularly inspected, and employs a qualified Master Locksmith". — [locksmiths.co.uk](https://www.locksmiths.co.uk/faq/choosing-a-locksmith/)
- [S] Gas Safe should be "the first thing customers see" if you are registered. Whito also warns that AI-written trade pages invented "Gas Safe registered" claims, so any accreditation claim must be checked against the register. — [Whito](https://whito.co.uk/plumbers/plumber-website-guide-uk/); [Whito AI homepage test](https://whito.co.uk/plumbers/ai-plumber-homepage-test/)

### Inferences
- A sole trader can beat the big firms on trust by showing:
  - a real named photo ("You'll get me, Dave");
  - a Gas Safe, NICEIC, NAPIT or MLA number linked to the register lookup;
  - a numeric review score with count, linked to Google or Checkatrade;
  - the insurance amount (for example £2m public liability);
  - a stated guarantee length (12 months matches the big London firms).

### Gaps
- Trustpilot scores and review counts were not shown numerically on any page fetched.
- Insurance cover amounts were not disclosed by any of the big firms.

## Mobile (sticky call bars, header call, WhatsApp, chat)

### Takeaway
Fetched text confirms tap-to-call links in headers (Aspect, Dyno-Rod mobile header) and a sticky "Call us" element on Pimlico. No WhatsApp or live chat was visible on Aspect, and none was observed on Pimlico or Dyno-Rod in fetched text.

### Cited Findings
- [V] Pimlico has a sticky "Call us" element (using 020 4527 4173). — [Pimlico rates](https://pimlicoplumbers.com/rates)
- [V] Dyno-Rod puts the number in a dedicated mobile header. — [Dyno-Rod home](https://www.dyno.com/)
- [V] Aspect numbers are tap-to-call links in the header, hero and footer. No chat or WhatsApp is visible; support runs through a callback form and a ticket from the booking email. — [Aspect landing page](https://www.aspect.co.uk/ldg/heating-hot-water/boiler-repair-london-102/); [Aspect home](https://www.aspect.co.uk/)

### Inferences
- A two-button sticky bottom bar (Call and WhatsApp/Text) is low-cost for a sole trader. WhatsApp suits small trades because customers can send a photo of the leak or lock. The big firms avoid it, probably because of call-centre routing.

### Gaps
- There was no rendered mobile viewport check, so sticky-bar height, button size and scroll behaviour were not measured. A browser check at 375px is needed to measure them.

## What a one-person trade should NOT copy

### Takeaway
Don't copy the claims that need a fleet or call centre: "24/7" across all trades, "1-hour response", "230+ engineers", multi-number call tracking, or hiding prices behind a lookup.

### Cited Findings
- [V] "1-hour emergency response" depends on 230+ London engineers and a 24/7 call centre, and is still hedged "wherever possible". — [Pimlico emergency plumber](https://pimlicoplumbers.com/services/plumbing/emergency/)
- [V] Even Aspect doesn't claim 24/7 for every trade: roofing is "on call 7 days a week". — [Aspect home](https://www.aspect.co.uk/)
- [V] Google's 24/7 schema (00:00–23:59) is a factual hours claim. — [Google LocalBusiness docs](https://developers.google.com/search/docs/appearance/structured-data/local-business)
- [V] Doorway-page policy: city pages that funnel to one page are spam. — [Google spam policies](https://developers.google.com/search/docs/essentials/spam-policies)
- [S] Which? warns about rogue locksmith tactics, so price opacity is a trust risk in that trade. — [Which? locksmith scams](https://www.which.co.uk/news/article/locksmith-scams-spot-the-signs-of-a-rogue-trader-aOFey0w0kusO)

### Inferences
- Avoid:
  - "24/7" unless the phone is genuinely answered at 3am. "Emergency call-outs 7am–10pm, 7 days" is safer and still converts.
  - Fixed response-time promises. Use "usually within 2 hours in [town]" with a footnote.
  - Fleet stats ("hundreds of engineers").
  - Multiple tracking numbers.
  - Spun town pages.
  - Accreditation logos you don't hold.
  - Countdown or "only 2 slots left" urgency.
- Copy:
  - the Pimlico-style rate table (bands, minimum, increment, VAT basis);
  - the "what we don't charge for" list;
  - the three-step "what happens next";
  - "while you wait" safety tips;
  - a stated guarantee length;
  - postcode coverage check.

### Gaps
- No primary source quantified the conversion impact of these elements for small UK trades.
