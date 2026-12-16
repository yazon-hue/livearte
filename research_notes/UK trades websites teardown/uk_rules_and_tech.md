# UK legal, regulatory and accreditation rules for small trades websites, plus a technical benchmark of big UK trades sites

Research date: 16 Dec 2026. Labels used below: **[V]** = verified this session against the primary source page (gov.uk, legislation.gov.uk, asa.org.uk, fca.org.uk). **[S]** = secondary source (law firm, trading standards summary, vendor, search-engine summary of a primary page not opened directly). **[K]** = from background knowledge, NOT verified this session. Treat [K] as something to check before encoding it as a hard rule.

Main 2025-2026 changes to note:
- DMCC Act 2024 Part 4 Ch.1 consumer protection (it replaces the CPRs 2008): in force from **6 April 2025**. It brings 32 banned practices, including fake reviews and trust-mark misuse, and a drip-pricing ban. The CMA can now fine directly.
- CMA207 UCP guidance was **updated 18 Nov 2025**. CMA208 fake reviews guidance was published 4 Apr 2025.
- The CMA opened its **first 5 fake/misleading review investigations on 26 Mar 2026** and said it would give an update in Sept 2026.
- Data (Use and Access) Act 2025: the PECR cookie exemptions, including first-party analytics, took effect **5 Feb 2026**.
- ASA **Pimlico Plumbers ruling, 16 Sept 2026**: a 24/7 claim was found substantiated, and the ruling sets out what evidence the ASA accepts.

---

## 1. Reviews and testimonials (DMCC Act 2024 + CMA208)

### Takeaway
Since 6 Apr 2025 it is a banned practice, unfair in all circumstances, to commission or publish fake reviews or to conceal that a review was incentivised. A site that shows reviews must also publish a review policy, take "reasonable and proportionate steps" to stop fake or misleading review information, and must not present ratings or a selection of reviews in a misleading way. Cherry-picking is a misleading-practice risk, though the CMA short guide does not name it explicitly.

### Cited Findings
- [V] CMA207, banned practice 13: it is banned to submit or commission "a fake consumer review" or "a consumer review that conceals the fact it has been incentivised". Traders must take "reasonable and proportionate steps" to prevent and remove fake or misleading reviews. — [CMA207 Unfair commercial practices (gov.uk, updated 18 Nov 2025)](https://www.gov.uk/government/publications/unfair-commercial-practices-cma207/unfair-commercial-practices)
- [V] CMA short guide for businesses publishing reviews. Obligations:
  - (1) Publish a policy that "clearly prohibits fake reviews" and states your approach to incentivised reviews and review information.
  - (2) Assess the risk regularly.
  - (3) Have processes that stop banned reviews being published "in the first place".
  - (4) Investigate suspect reviews.
  - (5) Remove banned reviews and apply sanctions.
  - (6) Review how well these processes work.
  - (7) Do not conceal that a review was incentivised.
  - (8) Overall ratings, review counts, summaries and rankings must not be "false or misleading".
  - (9) You stay responsible if you outsource moderation.
  - (10) The rules also apply to reviews that a third party collected and you republish.

  — [CMA short guide (gov.uk)](https://www.gov.uk/government/publications/fake-reviews-cma208/short-guide-for-businesses-publishing-consumer-reviews-and-complying-with-consumer-protection-law)
- [V] CMA208 fake reviews guidance was published 4 Apr 2025. The full 29-page PDF holds the detail. — [CMA208 page](https://www.gov.uk/government/publications/fake-reviews-cma208); [CMA208 PDF](https://assets.publishing.service.gov.uk/media/67eeb64fe9c76fa33048c790/CMA208_-_Fake_reviews_guidance.pdf)
- [S] Selective display: Linklaters' summary of the CMA guidance says that omitting, obscuring or highlighting important review information may be misleading. Testimonials should fairly reflect the overall experience reviewers report. Incentivised reviews need a prominent label, and aggregate ratings that include incentivised reviews may need to be presented differently. — [Linklaters, May 2025](https://www.linklaters.com/insights/blogs/linkingcompetition/2025/may/consumer-deep-dive_fake-reviews)
- [S] Enforcement: the CMA checked more than 100 business websites for published review policies. On 26 Mar 2026 it opened investigations into 5 businesses over review practices. — [Taylor Wessing, Mar 2026](https://www.taylorwessing.com/en/insights-and-events/insights/2026/03/the-cma-steps-up-its-fight-against-fake-reviews); [HSF Kramer, Mar 2026](https://www.hsfkramer.com/es/notes/crt/2026-03/cma-launches-first-investigations-into-fake-and-misleading-reviews)

### Inferences (testable rules for the build agent)
- R-REV-1: If the site shows any review, rating or testimonial, it links to a published review policy page. That page says fake reviews are prohibited, explains how reviews are collected and checked, and states the approach to incentivised reviews. PASS/FAIL: the link exists and the page exists.
- R-REV-2: Every aggregate score, such as "4.9 stars from 312 reviews", names its source platform (Google, Checkatrade, Trustpilot), links to it, and matches the live figure on that platform. No invented or rounded-up numbers.
- R-REV-3: Testimonials are verbatim, attributable to a real customer (first name plus town is the usual practice) and dated, or traceable to the source platform. No AI-written or "example" testimonials on a live site.
- R-REV-4: Any review given in exchange for a discount, entry into a prize draw or similar carries a visible "Incentivised" label.
- R-REV-5: Do not present hand-picked 5-star reviews as if they are representative. If you show a selection, label it as such ("A selection of our reviews") and link to the full source. Better still, embed the platform's live widget.
- R-REV-6: Do not mark up reviews in schema (AggregateRating) with numbers that differ from the displayed or source data.

### Gaps
- I did not open the full CMA208 PDF, so its exact wording on selective display and on star-rating calculation is unconfirmed. The short guide does not cover these.
- The outcome of the CMA investigations (expected Sept 2026) was not found.

---

## 2. Pricing: VAT, "from" prices, call-out fees, drip pricing, "free quote", was/now, urgency

### Takeaway
Prices shown to consumers must include VAT. Mandatory fees, including call-out or diagnostic fees, must be in the headline price or, if they cannot be worked out in advance, the method of calculating them must be explained. "No call-out charge" is misleading if you charge for diagnosis. "Free" must really be free. Countdowns and "limited time" claims must be true.

### Cited Findings
- [V] Drip pricing: required material information includes the total price "including any mandatory fees, taxes, charges or other payments". Adding mandatory charges after a headline price is prohibited. Where "the total price cannot be reasonably calculated in advance", the trader must explain "the way the total price will be calculated". The space or time limits of a medium generally do not justify leaving out price information. — [CMA207](https://www.gov.uk/government/publications/unfair-commercial-practices-cma207/unfair-commercial-practices)
- [S] Interim CMA position: until detailed drip-pricing guidance is final, it will enforce where unexpected and untrailed mandatory charges are added at the end of a purchase journey. — [search summary of CMA consultation docs](https://assets.publishing.service.gov.uk/media/67efc996cb0feef57df7e556/Summary_of_Responses.pdf)
- [V] Banned practice 7: "Falsely stating that a product will only be available for a limited time" is banned. CMA207 gives a countdown timer that resets as an example of a problem. A "Be quick!" style pop-up can mislead when there is no real reason to hurry. — [CMA207](https://www.gov.uk/government/publications/unfair-commercial-practices-cma207/unfair-commercial-practices)
- [S] ASA/CAP on VAT:
  - Prices for consumers should include VAT. A mixed consumer and business audience also needs VAT-inclusive prices.
  - A VAT-exclusive price may appear only alongside the VAT-inclusive one, labelled "trade/business price", with the VAT rate or amount shown. "ex. VAT" on its own is not enough.
  - Fees quoted "+VAT" were ruled against: £100 + VAT should be advertised as £120.

  — [ASA: compulsory costs and charges, VAT](https://www.asa.org.uk/advice-online/compulsory-costs-and-charges-vat.html); [ASA: To include or not to include VAT](https://www.asa.org.uk/news/to-include-or-not-to-include-vat-in-stated-prices.html)
- [S] Call-out charges:
  - The ASA found "No Call Out Charge" misleading where the advertiser charged for diagnosis time and did not say whether a quote with no work done would be charged (Rightio Ltd, 25 Nov 2020).
  - Assessment or diagnostic fees charged when no remedial work follows count as call-out charges.
  - "Call-out charge offset against cost of work" is acceptable if the fee really is deducted.

  — [ASA advice: Call-out charges](https://www.asa.org.uk/Advice-Training-on-the-rules/Advice-Online-Database/Call-out-Charges.aspx)
- [S] CAP Code "free" rule: do not call something "free" if the consumer must pay anything other than the unavoidable cost of responding. Any commitment needed to get it must be made clear. ASA rulings on "free quote" lead forms found it misleading where the quote led to a paid step, or where the form hid that data would go to third parties. — [CAP Code s.3 (misleading advertising)](https://www.asa.org.uk/type/non_broadcast/code_section/03.html); [ASA ruling, Digital Results Group](https://www.asa.org.uk/rulings/digital-results-group-gmbh-a22-1164564-digital-results-group-gmbh.html)
- [S] Pinsent Masons, reporting an ASA ruling: "free estimates must be free". — [Out-Law](https://www.pinsentmasons.com/out-law/news/free-estimates-must-be-free-says-ad-watchdog)
- [S] The ASA's ticket and pricing advice says the CAP Code has specific rules on "from" and "up to" prices. — [ASA: prices general](https://www.asa.org.uk/advice-online/prices-general.html)

### Inferences (testable rules)
- R-PRICE-1: Every consumer-facing price figure includes VAT, if the trader is VAT-registered. No "+VAT" or "ex VAT" figure appears unless the inc-VAT consumer price sits next to it.
- R-PRICE-2: Any call-out, diagnostic, travel, parking/congestion or minimum-charge fee appears next to the headline price. Otherwise the price block states how the total is worked out, for example "£X/hour in 15-min units, first hour minimum, parts extra at cost".
- R-PRICE-3: "No call-out charge" appears only if the customer pays nothing when they decline the quote. If the fee is deducted from the job, say exactly that.
- R-PRICE-4: A "from £X" price must be a price that a meaningful share of customers actually pay, and the page must say what the "from" price covers. [K] CAP Code rule 3.22 and ASA practice say that a "from" price must be available for a significant proportion of the product range and must not exaggerate the availability of the lowest price. Verify the rule number.
- R-PRICE-5: "Free quote", "free survey" or "free estimate" only if there is no charge at all and no obligation. A form that passes leads to third parties must say so before submission.
- R-PRICE-6: No countdown timers, "offer ends tonight" or "only 2 slots left" unless the claim is true and the deadline does not reset. Default for the build agent: no countdown components at all.
- R-PRICE-7: No "was £X, now £Y" unless the trader has evidence of genuinely charging £X for a meaningful period.

### Gaps
- I did not open CAP Code rules 3.17-3.40 on price and "from" prices, or the CMA pricing practices guidance on reference prices. R-PRICE-4 and R-PRICE-7 rest on [K] knowledge. Verify against [CAP Code s.3](https://www.asa.org.uk/type/non_broadcast/code_section/03.html).
- The final CMA detailed drip-pricing guidance (expected autumn 2025) was not confirmed as published.

---

## 3. Urgency and availability claims ("24/7", "same day", "within the hour")

### Takeaway
The ASA treats "24/7" and response-time claims as objective claims that need documentary evidence (CAP 3.7). It upholds complaints whenever an advertiser cannot produce call logs or job schedules. The Sept 2026 Pimlico ruling shows the bar: 24/7 call handling, plus evidence that jobs really are booked at all hours. Fewer engineers overnight is acceptable.

### Cited Findings
- [V] Pimlico Plumbers, ASA ruling 16 Sept 2026, **not upheld**. Claims: "24 HRS & EMERGENCIES", "24/7 availability", "Contact us 24/7".
  - Consumers would read them as being able to make contact at any time and get an engineer arranged.
  - Evidence: call data showed calls answered every day including overnight; overnight was at most 3% of calls. Job schedules showed bookings in every hour from midnight to 8am.
  - Fewer engineers overnight was acceptable. Some trades cannot work safely in darkness.
  - Code rules considered: CAP 3.1, 3.7, 3.9.

  — [ASA ruling Pimlico Plumbers](https://www.asa.org.uk/rulings/pimlico-plumbers-ltd.html)
- [S] ASAP Plumbers: upheld. They were told not to claim 24/7 emergency and non-emergency service without evidence. — [ASA ruling](https://www.asa.org.uk/rulings/asap-plumbers-a12-191722.html)
- [S] 1st Active Drainage: "30 min response 24/7" was upheld. It implied a service that was always available within 30 minutes. — [ASA ruling](https://www.asa.org.uk/rulings/1st-active-drainage-ltd-a12-205093.html)
- [S] Dial a Rod: upheld. There was no evidence that a typical customer would be seen within one hour, or that the helpline was staffed 24 hours. — [ASA ruling](https://www.asa.org.uk/rulings/dial-a-rod-homecover-ltd-a12-198346.html)
- [S] Extreme Locks, "Local 24 hour emergency locksmiths": upheld. Not responding to the ASA was itself a breach. — [ASA ruling](https://www.asa.org.uk/rulings/extreme-locks-ltd-A19-556299.html)
- [S] ASA advice on "ghost addresses": do not imply a local presence you do not have. This is relevant to "local plumber in [town]" pages. — [ASA advice: ghost addresses](https://www.asa.org.uk/advice-online/ghost-addresses.html)

### Inferences (testable rules)
- R-URG-1: "24/7", "24 hour" or "emergency" claims appear only if the client confirms in the brief that (a) a phone is answered round the clock and (b) they take jobs at night. The agent records that confirmation in the build record, because it is evidence the ASA would ask for.
- R-URG-2: Response-time claims ("within the hour", "same day", "30-minute response") must be qualified ("typically", "where possible", "subject to availability" plus the area). They must not be unconditional promises unless the client has data. Qualifiers must not contradict the headline (CAP 3.9).
- R-URG-3: No town-name landing pages that imply a local office or address the business does not have.

### Gaps
- No ASA ruling specifically on "same day" for trades was retrieved.

---

## 4. Accreditation logos and trust marks (Gas Safe, NICEIC/NAPIT, TrustMark, Which?, Checkatrade, FMB)

### Takeaway
Under the DMCC Act it is a banned practice to show any trust or quality mark without authorisation, or to claim an endorsement while not complying with its terms. Every badge therefore has to be backed by current, verifiable membership. For gas work, showing the Gas Safe logo without being registered is illegal and has led to fines.

### Cited Findings
- [V] Banned practice 3: "Displaying a trust mark, quality mark or equivalent without having obtained the necessary authorisation". Banned practice 4: a false claim of approval or endorsement, or a claim made while not complying with the terms of the approval. — [CMA207](https://www.gov.uk/government/publications/unfair-commercial-practices-cma207/unfair-commercial-practices)
- [S] Trading standards (Business Companion, updated Apr 2025):
  - Don't use a logo until authorised.
  - Stop promptly when membership lapses.
  - You are responsible for claims an agency makes for you, including your web designer.
  - Gas Safe needs particular care, because it is the only HSE-approved scheme under the Gas Safety (Installation and Use) Regulations 1998.

  — [Business Companion: membership logos and claims of approval](https://www.businesscompanion.info/en/quick-guides/fair-trading/membership-logos-and-claims-of-approval)
- [S] Gas Safe brand rules, as reproduced by third parties. The official gassaferegister.co.uk page blocked automated fetching.
  - Only registered businesses may use the three approved logo versions.
  - Show the registration number in the panel below the logo, or as plain text.
  - Do not distort the logo, remove "Register", recreate it, or use the yellow triangle on its own.

  — [Registered Gas Engineer magazine (Jun 2023)](https://issuu.com/registeredgasengineer/docs/rge_jun_2023_web/s/25561449); [Business Companion](https://businesscompanion.info/en/quick-guides/fair-trading/membership-logos-and-claims-of-approval)
- [S] A Dunfermline tradesman was fined £1,500 for showing Gas Safe and PVG logos on his website without authorisation. — [Logic4training](https://logic4training.co.uk/insights/when-is-it-illegal-to-display-gas-safe-register-logos)
- [S] Which? Trusted Traders:
  - The logo may be used only while the trader is endorsed, under the Trusted Traders Agreement and the Logo User Regulations. The Logo User Regulations text is not public.
  - Which? writes to non-endorsed businesses demanding removal.

  — [Which? how to use the logo](https://for-traders.which.co.uk/advice/how-to-use-the-which-trusted-traders-logo); [Which? Code of Conduct](https://trustedtraders.which.co.uk/code-of-conduct/); [false claims](https://trustedtraders.which.co.uk/false-claims-of-endorsement)
- [S] TrustMark notifies the business of logo misuse twice, then refers it to local Trading Standards. — [TrustMark logo misuse](https://www.trustmark.org.uk/homeowners/logo-misuse)

### Inferences (testable rules)
- R-BADGE-1: A badge appears only if the client supplies a membership or registration number. Before launch, the agent records that the number was checked against the scheme's public register (Gas Safe, NICEIC, NAPIT, TrustMark, Which?, Checkatrade, FMB).
- R-BADGE-2: Each badge links to the trader's own profile or register entry, not the scheme's homepage. For Gas Safe, the registration number is shown as text next to the logo.
- R-BADGE-3: Use only official logo files supplied by the scheme or the client. Never redraw, recolour, stretch or crop a scheme logo.
- R-BADGE-4: Do not claim a whole firm is "Gas Safe" when only some engineers are registered for specific appliance categories. Gas work claims must match the categories on the register card. [K]
- R-BADGE-5: Have a mechanism, such as a config flag, so badges can be removed quickly if membership lapses.
- R-BADGE-6: Badge claims cannot go further than the scheme allows. For example, "Checkatrade" means a Checkatrade member; it does not mean "Checkatrade approved quality guarantee" unless the scheme says so.

### Gaps
- I could not fetch the official Gas Safe, NICEIC, NAPIT, Checkatrade or FMB logo guidelines; gassaferegister.co.uk showed a bot block. The exact NICEIC "Approved Contractor" versus "Domestic Installer" logo rules, Checkatrade badge terms and FMB logo terms are unverified.

---

## 5. Consumer credit / finance promotions (FCA)

### Takeaway
A trader who introduces customers to a finance provider is credit broking. They almost certainly need FCA authorisation, usually Limited Permission secondary credit broking, or appointment as an introducer appointed representative (IAR) of an authorised firm. Finance promotions must follow CONC 3: a representative example where a trigger applies, and a statement that the trader is a credit broker, not a lender.

### Cited Findings
- [V] The FCA says introducing customers to third-party finance providers "likely" needs **Limited Permission secondary credit broking**, if three tests are met:
  - the trader would not make introductions without the main business;
  - most revenue comes from the main business;
  - the deal does not require ending existing credit agreements.

  Failing any test means **Full Permission** is needed. — [FCA: secondary credit brokers](https://www.fca.org.uk/firms/authorisation/consumer-credit-brokers/secondary-credit-brokers)
- [S] The FCA glossary describes introducer appointed representatives as appointed representatives with limited activities, for which the principal firm takes regulatory responsibility. — [FCA regulatory guide for credit brokers: glossary](https://www.fca.org.uk/firms/regulatory-guide-credit-brokers/glossary)
- [S] CONC 3.5 requires a representative example or APR in certain cases, and a name or logo may trigger it. A broker's promotion must "state prominently" that it is a credit broker and not a lender. — [FCA credit broking key rules](https://www.fca.org.uk/firms/credit-broking-rules); [CONC 3.5](https://handbook.fca.org.uk/handbook/conc3/conc3s5); [CONC 3.7](https://handbook.fca.org.uk/handbook/CONC/3/7.html)

### Inferences (testable rules)
- R-FIN-1: The site shows no finance offer ("spread the cost", "0% finance", "pay monthly", a lender logo or a monthly-payment figure) unless the client provides an FCA Firm Reference Number, or their principal's FRN if they are an IAR. The FRN is shown, for example in the footer. Check it on the FCA Register.
- R-FIN-2: Any finance promotion includes "We are a credit broker, not a lender", names the lender(s) or panel, and states whether commission is received. [K] Commission disclosure comes from CONC 4.5.
- R-FIN-3: If a monthly cost, interest rate or lender logo is shown, the agent shows a full representative example: representative APR, credit amount, term, total payable and so on. That example must be at least as prominent as the trigger. [K] CONC 3.5.5-3.5.7 sets this out; check the exact list.
- R-FIN-4: A sole trader without an FRN gets no finance content. At most the site can say "ask us about payment options". Even that is risky; flag it to a human.

### Gaps
- I did not read CONC 3.5.5R and 3.5.7R verbatim, so the exact content of the representative example is [K]. The Consumer Duty and Consumer Credit Act reform timelines for 2026 were not researched.

---

## 6. Business information, cancellation rights, cookies

### Takeaway
A limited company's website must show its registered name, number, registered office and part of the UK where it is registered. Websites in general owe e-commerce information. Traders contracting in customers' homes must give Consumer Contracts Regulations (CCR) information and a 14-day cancellation right, or commit a criminal offence. Since 5 Feb 2026, first-party, statistics-only analytics may run without consent but with an opt-out. Advertising and third-party trackers still need opt-in consent.

### Cited Findings
- [V] A limited company must show on its website: its registered number, its registered office address, where it is registered (England and Wales, Scotland or Northern Ireland), and that it is a limited company (full name with "Limited"/"Ltd"). — [gov.uk: signs, stationery and promotional material](https://www.gov.uk/running-a-limited-company/signs-stationery-and-promotional-material)
- [S] CCR 2013:
  - Off-premises contracts, such as one signed in the customer's home, need Schedule 2 information before the contract, and generally a 14-day cancellation right with the Schedule 3 cancellation form.
  - Contracting off-premises without giving cancellation information is a criminal offence (reg. 19).
  - Reg. 11 modifies the rules for some urgent repair and maintenance contracts.

  — [CCR 2013 Schedule 2](https://www.legislation.gov.uk/uksi/2013/3134/schedule/2); [BIS CCR guidance](https://assets.publishing.service.gov.uk/government/uploads/system/uploads/attachment_data/file/429300/bis-13-1368-consumer-contracts-information-cancellation-and-additional-payments-regulations-guidance.pdf); [Anglesey Trading Standards: off-premises sales](https://anglesey.gov.wales/en/business/trading-standards/trading-standards-guidance/fair-trading/309261)
- [S] DUAA 2025:
  - Royal Assent 19 Jun 2025. The PECR amendments commenced 5 Feb 2026 (SI 2026/82).
  - New cookie consent exemptions cover statistical purposes only (first-party analytics to improve the service), appearance/preferences, and emergency location.
  - The exemption does not cover third-party analytics that combine data or use it for their own purposes, or advertising trackers.
  - The ICO says all DUAA data protection provisions are now in force.

  — [ICO: DUAA what it means](https://ico.org.uk/about-the-ico/what-we-do/legislation-we-cover/data-use-and-access-act-2025/the-data-use-and-access-act-2025-what-does-it-mean-for-organisations); [gov.uk DUAA changes](https://www.gov.uk/guidance/data-use-and-access-act-2025-data-protection-and-privacy-changes); [Clifford Chance, Sept 2025](https://www.cliffordchance.com/insights/resources/blogs/talking-tech/en/articles/2025/09/uk-ico-s-updated-guidance-for-new-exceptions-to-cookie-consents-.html)
- [S] The analytics exemption reportedly needs clear information and a simple, free opt-out. This comes from a vendor and is unverified. — [Cookiebot](https://www.cookiebot.com/en/uk-data-use-and-access-act-duaa/)
- [S] PECR's "ICO fines" maximum rose to UK GDPR levels under DUAA, per law-firm summaries. — [Addleshaw Goddard](https://www.addleshawgoddard.com/en/insights/insights-briefings/2025/data-protection/data-use-and-access-act-2025-top-7-changes/)

### Inferences (testable rules)
- R-BIZ-1: Ltd company sites show the full registered name, company number, registered office and place of registration, for example in the footer.
- R-BIZ-2 [K]: Every site shows a trading name, the owner's or legal name, a geographic address (not just a PO box), an email address, and a VAT number if VAT-registered. This comes from the Electronic Commerce (EC Directive) Regulations 2002 reg. 6. Sole traders using a business name also need the owner's name and an address for service on business documents under Companies Act 2006 Part 41. Verify both: [E-Commerce Regs 2002 reg 6](https://www.legislation.gov.uk/uksi/2002/2013/regulation/6) and [CA 2006 s.1202](https://www.legislation.gov.uk/ukpga/2006/46/section/1202).
- R-BIZ-3: The terms or "how we work" page explains the 14-day cancellation right for contracts made in the customer's home, and how work can start sooner at the customer's express request with proportionate payment. It links or attaches the model cancellation form. (The website is not where the legal duty is met, which is before contract and on paper or a durable medium, but stating it is good practice and consistent.)
- R-COOKIE-1: No advertising pixels (Meta, Google Ads remarketing) and no third-party analytics that combine data fire before opt-in consent. The banner gives "Reject" equal prominence to "Accept". [K: ICO guidance]
- R-COOKIE-2: First-party, statistics-only analytics (self-hosted, no cross-site use) may run without consent from 5 Feb 2026. The privacy notice must explain it and offer an opt-out.
- R-COOKIE-3: Embedded Google Maps, YouTube or review widgets set third-party cookies. Load them click-to-load or after consent.
- R-PRIV-1: Quote and contact forms link to a privacy notice naming the controller, purposes, lawful basis and retention (UK GDPR Arts 13-14). [K]

### Gaps
- I did not retrieve the final ICO "storage and access technologies" guidance text (reported to be from Apr 2026). The exact opt-out conditions for the analytics exemption are unverified.

---

## 7. Technical benchmark: big UK trades sites (performance, accessibility, motion)

### Takeaway
I could **not** obtain measured CrUX or PageSpeed data for britishgas.co.uk, checkatrade.com, boxt.co.uk, pimlicoplumbers.com or aspect.co.uk this session. The anonymous PageSpeed Insights API daily quota was exhausted, and running Lighthouse locally was blocked by the session's permission policy. Only general web baselines and thin trades-specific studies are available. The build agent should take its targets from the Core Web Vitals "good" thresholds, not from competitors.

### Cited Findings
- [V] Core Web Vitals "good" thresholds at the 75th percentile of field data: LCP ≤ 2.5 s, INP ≤ 200 ms, CLS ≤ 0.1. "Poor" is above 4 s, above 500 ms, and above 0.25. A page passes only if all three are good. — [Google Search Console: Core Web Vitals report](https://support.google.com/webmasters/answer/9205520?hl=en)
- [S] CrUX monthly release notes put origins with good LCP at about 68%, good CLS about 81%, good INP about 86%, and about 55% passing all three. The search summary flagged inconsistent entries. — [CrUX release notes](https://developer.chrome.com/docs/crux/release-notes)
- [S] HTTP Archive / CrUX 2025 (via a vendor): 48% of sites pass all three CWV on mobile and 56% on desktop. — [webtonic plumbing technical SEO stats (vendor)](https://www.webtonic.io/blog/plumbing-technical-seo-statistics)
- [S] WebAIM Million 2025: 94.8% of home pages had detectable WCAG failures, averaging 51 errors per page. — cited via the vendor page above; primary source is [WebAIM Million](https://webaim.org/projects/million/). Most common failures, [K] from earlier WebAIM reports: low contrast text, missing alt text, missing form labels, empty links and buttons, missing document language.
- [S] Whito 2026 small-sample study: trades and home services homepages averaged 74.1 (45 sites) and plumbers 83.9 (6 sites). The methodology for the score is unclear. — [Whito](https://whito.co.uk/?p=32053)
- [S] Small sites often have no CrUX data at all, because they fall below the traffic threshold. — [Google Search Console help](https://support.google.com/webmasters/answer/9205520?hl=en)

### Inferences (testable rules for the build agent)
- R-PERF-1: Lab mobile Lighthouse (Moto G-class throttling) LCP ≤ 2.5 s, TBT ≤ 200 ms (as a proxy for INP), CLS ≤ 0.1, total page weight ≤ about 1.5 MB, hero image in AVIF or WebP with `fetchpriority="high"`, no render-blocking third-party scripts. The page-weight figure is my own budget, not a cited standard.
- R-A11Y-1: WCAG 2.2 AA as the floor: text contrast ≥ 4.5:1 (3:1 for large text), every image has alt text, every form field has a label, visible focus, tap targets ≥ 24×24 CSS px (SC 2.5.8), `lang="en-GB"`. Zero axe-core "serious" or "critical" violations. The Equality Act 2010 is the legal hook for private businesses ([S] vendor interpretation; no case law retrieved).
- R-MOTION-1: Any animation respects `prefers-reduced-motion: reduce` by being removed or replaced with fades. No auto-playing carousel or animation over 5 s without a pause control (WCAG 2.2.2, Level A). Nothing flashes more than 3 times a second (2.3.1). No scroll-jacking. [K: WCAG text not fetched this session; see [WCAG 2.2](https://www.w3.org/TR/WCAG22/)]
- R-MOTION-2: Phone number and "Get a quote" CTA are visible without waiting for any animation, and no content is hidden behind scroll-triggered reveals in a way that delays LCP.

### Gaps
- **No per-site CWV, Lighthouse or accessibility numbers for the five named competitors.** To fill this, either run PageSpeed Insights with an API key ([PSI API](https://developers.google.com/speed/docs/insights/v5/get-started)), query the CrUX API or BigQuery, or allow `npx lighthouse` locally. The local run was blocked by the auto-mode permission classifier in this session.
- No study of motion and animation use on UK trades sites was found.
