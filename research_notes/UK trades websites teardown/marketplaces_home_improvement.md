# UK trade marketplaces and big home-improvement brands: trust and conversion teardown

Method and dating: WebFetch returned HTTP 403 for checkatrade.com, mybuilder.com, safestyle-windows.co.uk and wrenkitchens.com, so live pages were read in a real browser on **16 Dec 2026**. "VERIFIED-ON-PAGE" means I read the text myself on that date. "SECONDARY" means it comes from a third-party article or a search snippet. Numbers on live pages change daily: treat them as a snapshot. I typed a dummy job description into the Checkatrade lead form but did not submit anything or enter personal data.

## Q1. Trust signals: how marketplaces present a tradesperson profile, and what a trade's own site should borrow

### Takeaway
Checkatrade's profile is the reference design. It shows a score out of 10 with a total review count, a rolling 12-month score with three sub-scores, dated reviews tagged by job type with a postcode district, an owner's reply to a negative review, "member since", sole trader or company status, a list of vetting checks, and a "self certified" label on qualifications Checkatrade did not verify. A one-person trade can copy almost all of this structure honestly on its own site. The one thing it should not copy is the badge itself: it should link to the live profile rather than paste in a screenshot of the score.

### Cited Findings
**Checkatrade profile example (DPT plumbing and heating, Halifax), VERIFIED-ON-PAGE 16 Dec 2026** — [Checkatrade profile](https://www.checkatrade.com/trades/dptplumbingandheating)
- Header: "9.68/10", "359 reviews", town and county, "£1,000 guarantee T&Cs apply", "Checkatrade member since January 2023", "Accepts Checkatrade Pay". The CTAs are "Call" and "Request a quote", plus Share and Save.
- Tab order: Overview, Skills, Reviews, Photos, Company info, Accreditations.
- The score block reads "9.68 /10 Based on 60 reviews over the past 12 months", so the headline score is a rolling 12-month figure rather than all-time. Sub-scores: Quality of work 9.75, Reliability 9.63, Communication 9.65.
- There is an AI summary ("AI-generated from customer reviews over last 24 months"). It mentions the negatives ("A small number of customers have raised concerns about the overall cost"), and a disclaimer says Checkatrade is not responsible for it.
- Each review card shows the score (10, 7, 6.67, 8), the job type ("Plumbing Repairs", "General Plumbing", "Water Leak Detection"), the date ("Posted 5 days ago", "Posted 07 December"), a title, the text, "Verified reviewer" where it applies, and the job location as a postcode district ("Job location: HD5", "LS28"). Negative reviews of 6.67 and 7 appear on the first page, and the owner's public reply is shown under one of them.
- Photos: "See all photos" and a "+37" photo count.
- Company info: owner's name, "Sole Trader", "3 years on Checkatrade", VAT registered "No", and flags for Domestic Work, Commercial Work, Free Estimates, Cards Accepted, 24 Hour Call-out and Insurance Work Undertaken. A first-person bio follows ("I have been a plumber for over 10 years").
- Accreditations: "CITY & GUILDS" is labelled "Self certified", with the note "Provided by the trade. Checkatrade has not verified."
- Vetting: "This trade passed up to 12 Checkatrade vetting checks". The individual checks listed are Identification, Proof of address, Financial, Qualifications and accreditations, County court judgement and Open source media. The business checks are Customer Reviews, Company trading history, Company duplication, County court judgement, Enhanced business check and Director checks. No insurance check appears in this list for this sole trader.

**Checkatrade search results and homepage, VERIFIED-ON-PAGE 16 Dec 2026** — [Search: Plumber in Leeds](https://www.checkatrade.com/Search/Plumber/in/Leeds); [Homepage](https://www.checkatrade.com/)
- Each listing card shows the name, the score to two decimals ("9.83"), the review count ("(185 reviews)"), "Operates in Leeds", 5 skills, and "Call" and "Request a quote".
- The homepage trust strip reads "Checked trades", "6M+ real reviews" and "£1,000 guarantee*". The platform's own Trustpilot-style block shows "4.7 Excellent 92,970 Reviews". Other claims: "Every trade passes up to 12 checks and is continually rechecked" and "We also verify reviews from jobs on the platform". There is a live feed of reviews ("Posted 1 day ago", first name plus postcode district, "Verified" tag) and the line "1,350 10* ratings last month".
- Fixed-price "Express" products: for example "Plumber Call-out… £119", "4.9 (4k+ reviews)", "37 vetted trades near you", and "Boiler Servicing for just £99 Fixed price. No hidden costs."

**MyBuilder, VERIFIED-ON-PAGE 16 Dec 2026** — [Homepage](https://www.mybuilder.com/)
- Exact counters: "298,474 tradespeople", "40+ trade categories", "2,906,718 reviews". Sample review cards show the job title (e.g. "Reconnect and reinstall gas oven"), "Rating: 5 out of 5", a quote and the trade's name. One job title includes a location ("Window repair and realignment – St Mary's Island, Chatham").
- The footer links to "Quality checks", "Quality requirements" and "Reviews policy". I did not read those pages; WebFetch was blocked.
- Ownership: "Part of the Instapro Group and Angi family".

**TrustATrader, VERIFIED-ON-PAGE 16 Dec 2026** — [Homepage](https://www.trustatrader.com/)
- Shows "Traders average ratings for 2026 - 4.95 out of 5.0", then a feed of reviews dated in full ("Patricia on 15th December 2026"). Each has the business name with its town and a 5 out of 5.0 score.
- Consumer-facing claims: "All our traders have Public Liability Insurance"; "All our traders provide proof of qualifications and membership of trade associations"; "A trader who falls below our high standards will lose their place". There is also a "TrustATrader Guarantee" that can be "registered for free on your next agreed job".
- Selling points to trades: "Verified customer reviews", "No lead/commission fees", "Membership numbers are limited by trade and location", and a "3-year price guarantee". It also says it gets "486,871 Customer searches made in the last 30 days".

**Rated People, VERIFIED-ON-PAGE 16 Dec 2026** — [Homepage](https://www.ratedpeople.com/)
- "Trusted by over 4 million homeowners"; "Every tradesperson is rated & reviewed"; "Free to post, with no hidden fees". The testimonials on the homepage are about the platform and use first names only.

**Bark, VERIFIED-ON-PAGE 16 Dec 2026** — [Homepage](https://www.bark.com/en/gb/)
- A generic, multi-category homepage ("Find the perfect professional for you", "Get free quotes within minutes"). The trades (Builders, Roof Repairs, Painters) sit among cleaners and web designers. There is one first-name testimonial and no visible vetting claims on the homepage.

### Inferences
- What a sole trader's site should show: (a) the score plus total review count, with a link to the live Checkatrade, MyBuilder or TrustATrader profile so a visitor can check it; (b) 3 to 6 recent reviews, each with date, job type and postcode district, the same pattern Checkatrade uses; (c) "member since" or years trading; (d) the status line "Sole trader" or "Ltd" with the owner's name and a short first-person bio; (e) a photo count or gallery link; (f) any registration that can be checked (Gas Safe number, NICEIC) linked to the official register; (g) a short service list.
- Checkatrade's "Self certified… Checkatrade has not verified" label is a good model for honesty. On their own site, a trade should link to proof of an accreditation or call it a qualification held, and should not show official-looking badges they cannot back up.
- Showing a sub-10 review together with a polite reply is what the market leader does. A curated wall of only 5-star reviews looks less real by comparison.
- Response time is not shown on the Checkatrade profile I read. I could not confirm a "responds within X hours" metric on any of the marketplaces, so it is not a standard element at the moment.

### Gaps
- I could not read Checkatrade's vetting or reviews policy pages: /trades/vetting returned 403 to WebFetch and /trades/vetting-process returned 404 in the browser. Whether insurance is verified for every member, and what "Verified reviewer" means exactly, are not confirmed from primary text.
- I did not read the MyBuilder "Quality checks" and "Reviews policy" pages, or a MyBuilder, Rated People, TrustATrader or Bark trade profile, so I have no field-level comparison with the Checkatrade profile.
- I could not confirm whether Checkatrade offers an official embeddable widget for members' own sites, or what its terms are.

## Q2. Review display: scores with counts, recency, verified labelling, source linking, and UK fake-review rules

### Takeaway
The marketplaces show a score always paired with a count, recency on every review ("Posted 5 days ago", full dates on TrustATrader), a per-review "Verified" tag, and mixed scores. Since 6 Apr 2025 the DMCC Act 2024 bans fake reviews and concealed incentivised reviews, and businesses that publish reviews must take reasonable steps against them. Anglian and Everest now carry a footer note that some reviewers "may have received an incentive".

### Cited Findings
- Checkatrade: headline score based on "60 reviews over the past 12 months" out of 359 in total; per-review "Verified reviewer" tag; job type and postcode district on each review; sort and filter controls — VERIFIED-ON-PAGE [Checkatrade profile](https://www.checkatrade.com/trades/dptplumbingandheating).
- TrustATrader: reviews carry a full date ("15th December 2026") and the trader's town; it advertises "Verified customer reviews" — VERIFIED-ON-PAGE [TrustATrader](https://www.trustatrader.com/).
- The big brands use aggregate counts without a rating: Anglian "Over 24,000 5-Star Reviews" [Anglian](https://www.anglianhome.co.uk/); Safestyle "Over 34,000 5-star reviews on Trustpilot" and, lower on the same page, "Over 48,000 reviews on Trustpilot" [Safestyle](https://www.safestyle-windows.co.uk/). The two figures are inconsistent on one page and neither shows the overall star rating. VERIFIED-ON-PAGE.
- Anglian and Everest footers both say: "Some of our reviewers may have received an incentive for their honest feedback… We ensure that all incentivised reviews are genuine" — VERIFIED-ON-PAGE [Anglian](https://www.anglianhome.co.uk/); [Everest](https://www.everest.co.uk/).
- The DMCC Act fake-review ban took effect on 6 April 2025. Fake reviews and concealed incentivised reviews are banned practices (Schedule 20), and penalties can reach 10% of global turnover. Publishers must take "reasonable and proportionate steps" and are expected to have a clear policy on fake and incentivised reviews — SECONDARY (law-firm summaries) [CMS](https://cms.law/en/gbr/legal-updates/no-more-faux-five-stars-the-dmcc-act-bans-fake-reviews); [Linklaters](https://www.linklaters.com/en/insights/blogs/linkingcompetition/2025/may/consumer-deep-dive_fake-reviews); primary guidance: [CMA208 Fake reviews guidance (PDF)](https://assets.publishing.service.gov.uk/media/67eeb64fe9c76fa33048c790/CMA208_-_Fake_reviews_guidance.pdf) (not read in full by me).
- CMA follow-up website sweeps found firms with no policy banning fake reviews or explaining their approach to incentivised reviews (2026) — SECONDARY [Taylor Wessing, Mar 2026](https://www.taylorwessing.com/de/insights-and-events/insights/2026/03/the-cma-steps-up-its-fight-against-fake-reviews).

### Inferences
- A small trade's site should: show "X.X/10 from N reviews on Checkatrade" (or "4.9 from N Google reviews") with a link to the source; show the date and job type on each quoted review; never edit, invent or cherry-pick reviews in a way that misleads; disclose any incentive (for example a discount for leaving a review); and add a one-line reviews policy, since the CMA expects publishers to have one.
- The Safestyle mismatch (34,000 against 48,000 on one page) is an example to avoid. Pull the figure from one source with a date, or link to the live count.

### Gaps
- I did not read the CMA208 PDF directly. Specific rules on selective display (e.g. showing only positive reviews) are taken from secondary summaries and need checking against the guidance.

## Q3. Lead forms: steps, fields, prompts, postcode, photos, expectation-setting

### Takeaway
Every marketplace starts with a single, low-friction question: the trade or job, then the postcode. Free-text description and photos come next, and contact details come last. They set expectations explicitly ("Get up to 3 quotes to compare", "Contact details are shared only when you say so"). The big brands go the other way: a single long form (6 fields on Everest) for a home appointment.

### Cited Findings
- Checkatrade search page form: the heading "Describe your job" with the sub-line "Give us the details of your job and we'll send it to specialist trades for you". The textarea placeholder gives worked examples: "Do you have a leaking tap, a burst pipe, or do you need a new shower installed?" When I entered a description and pressed Continue, a tooltip asked for the postcode first: "Add the postcode for your project so the results are accurate (you'll need to do this later anyway!)". Postcode is a mandatory early step. VERIFIED-ON-PAGE 16 Dec 2026 [Checkatrade search](https://www.checkatrade.com/Search/Plumber/in/Leeds).
- Checkatrade also offers a fixed-price "Book now" path for everyday jobs, as an alternative to quotes ("Skip the browsing - we'll match you", "Instant prices on everyday jobs") — VERIFIED-ON-PAGE (same page).
- MyBuilder: the hero asks a single question, "What is your job?". The 3 steps are "Post your job for free", "Tradespeople respond", "Review profiles and choose". The how-it-works page says "Add pictures to your job post for accurate quotes" and "Contact details are shared only when you say so". It also says tradespeople "usually provide an estimated cost" — VERIFIED-ON-PAGE [MyBuilder](https://www.mybuilder.com/); [How it works](https://www.mybuilder.com/how-it-works).
- Rated People: the hero is two dropdowns, "What type of tradesperson do you need?" and then "What type of job is it?", followed by "Get quotes". Step 1 asks for "the type of trade you need and your postcode", and Step 2 says "Upload pictures or videos of the problem to get more accurate estimates". The expectation it sets is "Get up to 3 quotes to compare" — VERIFIED-ON-PAGE [Rated People](https://www.ratedpeople.com/).
- Bark: a single search box, with the promise "Get free quotes within minutes" — VERIFIED-ON-PAGE [Bark](https://www.bark.com/en/gb/).
- Safestyle: the quote form starts with a product picker, "Select a product(s) you're interested in to begin: Windows / Doors / French/Patio / Roofline". This is a one-tap first step — VERIFIED-ON-PAGE [Safestyle](https://www.safestyle-windows.co.uk/).
- Everest: the homepage form has 6 required fields (First Name, Last Name, Contact Number, Email Address, First Line of Address, Postcode). It is preceded by a 4-bullet list of what the appointment includes ("Provide an accurate, no-obligation quote", "Show you samples", "Take all necessary measurements") — VERIFIED-ON-PAGE [Everest](https://www.everest.co.uk/).
- Wren offers 4 appointment types with time and outcome stated: "FREE home measure appointment… In just 45 minutes, we'll produce a bespoke technical drawing"; showroom ("up to 60 displays… 2D and 3D plan… virtual reality"); home design; and online design — VERIFIED-ON-PAGE [Wren](https://www.wrenkitchens.com/).

### Inferences
- A sole-trader pattern to copy: step 1 is a job-type tap or a free-text box with example prompts; step 2 is the postcode, so the trade can check coverage and reject out-of-area jobs early; step 3 is optional photos ("photos get you a more accurate price"); step 4 is name plus phone or email. Then state what happens next: "I'll reply within X working hours", "I'll give you a fixed price or a visit slot". The "up to 3 quotes" promise belongs to a marketplace and does not translate; the honest version for a sole trader is a specific response time and what the quote includes.
- Wren and Everest state the appointment length and what the customer gets ("45 minutes", "technical drawing"). That transfers well: "a free 20-minute survey visit, written quote within 48 hours".

### Gaps
- I did not complete any multi-step form past step 1, so I have no exact step or field counts for Checkatrade, MyBuilder, Rated People or Bark. I stopped at the postcode prompt to avoid submitting data.

## Q4. Big home-improvement brands: hero, brochure and appointment CTAs, showrooms, finance wording, guarantees, sales and urgency, ASA rulings

### Takeaway
All four lead with a "free quote / appointment" CTA plus "Request a Brochure", a national-scale claim ("The UK's Number 1"), aggregate review counts, accreditations and an FCA credit-broker footer. Wren runs a "Winter Sale" with a countdown timer, "Up to 60% off" and "Up to 7 years interest free credit". Anglian, Everest and Wren all have ASA history for misleading savings claims. Anglian and Everest were ruled against in 2020 for promotions running back-to-back for about a year, which is the definition of a fake perpetual sale.

### Cited Findings
**Heroes and CTAs (VERIFIED-ON-PAGE 16 Dec 2026)**
- Safestyle: H1 "Get a Free Quote for Windows, Doors, and Roofline". Directly under it: "Over 34,000 5-star reviews on Trustpilot", then the product picker. Brand claim: "over 30 years" history, "low prices, high quality". No visible sale banner or countdown in the extracted text — [Safestyle](https://www.safestyle-windows.co.uk/).
- Everest: hero "Your home deserves the best", with "Get a Free Quote" and "Request a Brochure". Sections: "Designed & Made in Britain", "Local to you… Find your local expert", "Guaranteed for peace of mind… Explore our Guarantees" (no number of years on the homepage), and a TV-advert section — [Everest](https://www.everest.co.uk/).
- Anglian: "THE UK'S NUMBER 1 HOME IMPROVEMENT PROVIDER", "Get a Price", "Request a Brochure", "BOOK A REMOTE QUOTE", phone "0800 014 2117 Mon–Fri 9–6 | Sat–Sun 9–5". The promo is a prize draw: "Improve your home and you could win a spa break for two. Purchase required… Ends 5.59pm 5th January 2027". Other elements: an online visualiser ("See What New Windows & Doors look like on your Home"), an accreditation strip (BBA, FSC, GGF, Made in Britain, TrustMark, dispute service), "over 55 years of experience", and location pages by region — [Anglian](https://www.anglianhome.co.uk/).
- Wren: title "The UK's Number 1 Kitchen Retailer"; top nav "Book FREE appointment" and "Free Brochure"; "Showrooms" link; "Winter Sale Now on". The text includes "Up to 60% off kitchen units", "Up to 7 years interest free credit", "All appliances price matched", "We'll beat any quote… we'll beat it every time", plus a live countdown "Selected offers end in 05 days 05 hrs 36 mins". Each product tile repeats "Book your free design appointment before offers end" — [Wren](https://www.wrenkitchens.com/).

**Finance wording (VERIFIED-ON-PAGE)**
- Anglian and Everest share wording, as both are ASHI Group: "a credit broker, not a lender, authorised and regulated by the Financial Conduct Authority (FCA). FCA Register no: 302334". The representative example reads "We can offer credit from a Representative 11.9% APR over a term from 36 months. Rates may vary subject to status." Deposits "start from £249 for windows and doors"; "[brand] receive an introduction fee when you open an account" — [Anglian](https://www.anglianhome.co.uk/); [Everest](https://www.everest.co.uk/).
- Wren: "Up to 7 years interest free credit" in the sale menu. I did not capture the full representative example from Wren's finance page — [Wren](https://www.wrenkitchens.com/).

**Ownership**
- Anglian and Everest footers both name ASHI Group Limited, at the same Norwich registered office and company no. 2540020 (VERIFIED-ON-PAGE). Secondary sources say Safestyle is also part of ASHI Group — SECONDARY [ExpertSure](https://www.expertsure.com/uk/double-glazing/best-window-companies/); [BrightHome](https://brighthomeuk.co.uk/everest-windows-review/).

**ASA rulings**
- Anglian and Everest (rulings published around Aug 2020; complainant Safestyle): the "UP TO 40% OFF" claims were ruled misleading. Anglian had run promotions from 6 Nov 2018 to 3 Feb 2020, so "no higher non-promotional price had been established". For Everest, nine consecutive promotions from Feb 2019 to Feb 2020 with gaps of 49, 62 and 19 days were "too short to establish a higher usual price". Both breached CAP Code rules 3.1, 3.7 and 3.17 — SECONDARY [Double Glazing Blogger, 5 Aug 2020](https://www.doubleglazingblogger.com/2020/08/asa-upholds-complaints-on-misleading-savings-claims-on-anglian-and-everest/). (I could not find the ASA's own ruling URL; my guessed URL returned 404.)
- Wren Kitchens: multiple ASA rulings on savings claims. 2017: "HALF PRICE KITCHENS PLUS AN EXTRA 20% OFF", challenged by B&Q and Wickes. A 2017 Winter Sale radio ad, "Hurry, offer ends tonight", was ruled misleading because the wider sale ran until 1 March. A 2014 Wren Living ruling concerned a "was" price of £378 against a usual £169. The ASA's ruling pages exist at, for example, [A17-406694](https://www.asa.org.uk/rulings/wren-kitchens-ltd-a17-406694.html), [A18-445015](https://www.asa.org.uk/rulings/wren-kitchens-ltd-a18-445015.html) and [A14-268611](https://www.asa.org.uk/rulings/wren-living-ltd-a14-268611.html). The outcome details are SECONDARY (search summary and [InsightDIY](https://insightdiy.co.uk/news/asa-rules-against-wren-kitchens-following-complaints-by-competitors/6160.htm)) and I have not read the ruling texts.
- Safestyle: secondary sources say it changed its sales tactics around 2017. I found no Safestyle-specific ASA ruling in this pass — SECONDARY [Double Glazing Blogger](https://www.doubleglazingblogger.com/2020/08/asa-upholds-complaints-on-misleading-savings-claims-on-anglian-and-everest/).
- ASA guidance page on promotional savings claims: [ASA advice](https://www.asa.org.uk/advice-online/promotional-savings-claims.html) (not read in this pass).

### Inferences
- Likely fake-urgency pattern: Wren's "Up to 60% off" sale with a countdown that resets into the next named sale (Winter, then Spring, and so on), and "offers end" lines on every tile. Wren's ASA history includes a ruling on "offer ends tonight" urgency. I did not track whether the countdown resets, so this is pattern-matching, not proof.
- Anglian has moved from percentage-off sales (ruled against in 2020) to a prize draw with a fixed end date. That is a lower-risk urgency device.
- What transfers to a small trade: a single named CTA ("Get a free quote"), a short statement of what the visit includes, a phone number with opening hours, a list of accreditations that can be checked, and a plain guarantee. Credit-broking wording (Representative APR) applies only if the trade is FCA-authorised or an appointed representative of a broker. A sole trader cannot just paste it in.

### Gaps
- Guarantee years: I did not capture the specific numbers (e.g. 10-year product guarantees) from the guarantee pages of Anglian, Everest, Safestyle or Wren.
- I did not capture a showroom finder's mechanics (postcode search, appointment booking) beyond the links: Wren "Showrooms", Everest "Find your local expert", Anglian "Our Locations".
- Wren's full finance representative example was not captured.
- I could not find any 2024 to 2026 ASA rulings against these four brands. The rulings found date from 2014 to 2020.

## Q5. Gallery and portfolio structure; what is dishonest or impractical for a one-person business to copy

### Takeaway
The marketplaces use a photo count on the profile ("+37") and reviews tagged by job type and location. Wren names its customer kitchens ("Sam's kitchen", "Jane's kitchen") with the range used. Everest and Anglian have "Case Studies" and "Customer Testimonials Gallery" pages. I found no cost-per-project figures on any page I read. A sole trader can copy the structure but not the scale claims, finance or urgency machinery.

### Cited Findings
- Checkatrade profile: a "Photos" tab with "+37" photos, and reviews tagged with job type and postcode district — VERIFIED-ON-PAGE [Checkatrade profile](https://www.checkatrade.com/trades/dptplumbingandheating).
- Checkatrade "Recommended jobs" shows the category score, review volume and a "From" price, e.g. "Patios & Paving 9.9 (524k+) | From £1,000" and "Extensions & Conversions… From £20,085" — VERIFIED-ON-PAGE [Checkatrade](https://www.checkatrade.com/).
- Wren "#WRENOVATION" customer projects are named by customer and range ("Sam's kitchen – Shaker Chelsea Ermine", "Olivia's kitchen – Shaker Classic Ermine & Shaker Super Slim") — VERIFIED-ON-PAGE [Wren](https://www.wrenkitchens.com/).
- Everest footer: "Case Studies", "Meet the experts", "Prices explained"; Anglian: "Customer Testimonials Gallery", "Rooftrim Gallery" — VERIFIED-ON-PAGE [Everest](https://www.everest.co.uk/); [Anglian](https://www.anglianhome.co.uk/).
- Everest publishes guide prices of around £700 to £3,600 per window installed; Anglian and Safestyle do not publish prices — SECONDARY [ExpertSure/search summary](https://www.expertsure.com/uk/double-glazing/everest-windows/).

### Inferences
- Portfolio format for a sole trader: one card per job with before and after photos, area (town or postcode district, not the full address), job type, duration, an optional price band ("£2–3k"), and the matching customer review linked or quoted. This reproduces Checkatrade's job-type, location and date pattern on the trade's own site.
- **Dishonest or risky to copy:** a perpetual "up to X% off" sale or a resetting countdown timer (the ASA ruled against Anglian and Everest in 2020, and Wren several times); "UK's Number 1" or other superlative claims without substantiation; review counts with no source link or date (Safestyle's inconsistent 34k and 48k); undisclosed incentivised reviews (banned under the DMCC Act since Apr 2025); marketplace badges or "vetted" claims shown after membership lapses, or a screenshot of a score that is out of date; "Verified"-style accreditation logos the trade doesn't hold (contrast Checkatrade's "Self certified" label).
- **Impractical for one person:** showrooms and four types of appointment; finance offers, which need FCA authorisation or an appointed-representative arrangement; "we'll beat any quote" price promises; a 3D planner or visualiser; national TV-style brand sections; a "£1,000 guarantee" backed by a platform (though a sole trader can register jobs under a marketplace guarantee or TrustMark if they are a member); "up to 3 quotes" matching promises.
- **Borrowable at low cost:** the free-quote CTA in the header plus a phone number with hours; a postcode-first form with example prompts and an optional photo upload; a clear "what happens next"; a linked marketplace score with its count and date; dated, job-tagged reviews including one with a response; a "member since / years trading / sole trader" fact strip; links to official registers.

### Gaps
- I did not open any case-study page (Everest Case Studies, Anglian testimonials gallery, MyBuilder job histories), so I cannot confirm whether they show location, cost or before and after photos.
- There is no 2024 to 2026 data in this pass on how much these trust elements actually lift conversion. All the "what to borrow" points above are inference from observed practice, not measured lift.
