# Conversion optimisation and trust for UK small-business websites (trades, restaurants, local services, SMEs)

Research date: 13 Dec 2026. Scope: evidence for testable conversion rules and QA checks for AI site-building agents (Livearte). Where a source is US-based, vendor-sponsored or pre-2024 it is flagged. Several sub-questions could not be sourced inside the tool budget; they are listed under Gaps, not filled from memory.

---

## 1. Customer journeys and decision behaviour (emergency vs planned trades, restaurants, professional services)

### Takeaway
Local buyers check reviews first and then go to the website. For home services the phone call is the main conversion. Reviews are the gate: in 2026 most consumers want 4+ stars, roughly 20+ reviews and reviews from the last 3 months. Sources split journeys into urgent and planned, but I found no robust UK data that quantifies each.

### Cited Findings
- 97% of consumers read reviews for local businesses, and 41% "always" read them (up from 29% in 2025). US panel of 1,002 adults, published Oct 2026. — [BrightLocal Local Consumer Review Survey 2026](https://www.brightlocal.com/research/local-consumer-review-survey/)
- After reading positive reviews: 54% visit the business website, 66% do more research, 34% buy or book, 31% visit the location and 20% contact the business. — [BrightLocal 2026](https://www.brightlocal.com/research/local-consumer-review-survey/)
- 45% now use AI tools such as ChatGPT for local recommendations (up from 6%). 82% read AI-generated review summaries and 23% would rely on the summary alone. Apple Maps use rose to 27% from 14%. Google's share of review use fell to 71% from 83% in 2025. — [BrightLocal 2026](https://www.brightlocal.com/research/local-consumer-review-survey/)
- Home services, calls: 52% of calls to home-services businesses are answered by a person. Of those answered calls, 38% are leads, and 45% of those leads convert on the call. (Vendor: Invoca sells call tracking.) — [Invoca Home Services Benchmarks 2026](https://invoca.com/reports/the-invoca-home-services-lead-conversion-benchmarks-report-2026)
- Claims that calls make up 52% to 78% of home-service conversions come from vendor and agency blogs, often unsourced, and they conflict. — [CallRail 2026 stats](https://callrail.com/blog/home-services-marketing-statistics); [PipelineOn](https://pipelineon.com/blog/call-tracking-vs-form-tracking/) (unsourced 78% calls / 16% forms)
- Unbounce: "repair and maintenance services" landing pages convert almost 3x better than "home and renovation services" pages, consistent with urgent jobs converting faster than planned ones. — [Unbounce, commercial and professional services](https://unbounce.com/conversion-benchmark-report/professional-services-conversion-rate/)

### Inferences
- Emergency trades (boiler down, leak, lockout, electrics): the visitor is on mobile, under time pressure and ready to call. The primary CTA should be a tap-to-call number visible without scrolling on mobile, with service area and hours or "24/7" stated next to it. Unanswered calls lose leads (only about 52% are answered by a person), so the site should offer a fallback such as a callback form, WhatsApp or a "we reply within X minutes" promise.
- Planned trades (kitchens, extensions, rewires) and professional services: longer research, with more weight on portfolios, case studies, accreditations, pricing guidance and a quote or consultation form. A short form plus a phone number is the right primary pair.
- Restaurants: the job to be done is checking the menu, hours, location or directions and booking. These should be one tap from the home page on mobile. The menu should be HTML, not a PDF only (inference; see Gaps).
- Because AI summaries and Google review profiles now come before the site visit, review count, recency and responses work as pre-site conversion factors. The website should reinforce them rather than restate them.

### Gaps
- I found no UK-specific journey study separating emergency from planned trades with numbers. The BrightLocal 2026 sample is US-only.
- No sourced 2024–2026 data on restaurant website behaviour (menu viewing, booking-widget usage, PDF menus). Check OpenTable/ResDiary or Google "Think with Google" hospitality reports.
- Professional-services (accountants, solicitors) decision data beyond Unbounce legal benchmarks was not found.

---

## 2. Contact forms: evidence on fields, labels, validation, multi-step, required marking, errors, success states, plus UK GDPR

### Takeaway
Use fewer fields. Labels should be visible outside the field, never placeholder-only. Mark both required and optional fields. Validate inline. Make errors specific and keep the field next to them. Speed gains at the form step bring the largest lead-gen lift. Under UK GDPR, an enquiry form needs a privacy notice link but usually not a consent checkbox. Any marketing opt-in must be unticked, separate and optional.

### Cited Findings
- Baymard: the average checkout in 2024 had 11.3 form fields, and "as the number of form fields increase, the overall checkout UX performance decreases." (Ecommerce checkout context.) — [Baymard, checkout form fields](https://baymard.com/research-articles/checkout-flow-average-form-fields)
- Baymard: 32% of test users hit a validation error from leaving a required field empty on forms where only optional fields were marked. Mark both required and optional fields explicitly. — [Baymard, required/optional fields](https://baymard.com/blog/required-optional-form-fields)
- Baymard: hide rarely used and optional fields behind a link. If 10–15+ fields remain visible, use collapsible sections or split the form into steps. — [Baymard checkout form optimisation](https://baymard.com/blog/checkout-form-optimization)
- Baymard: live inline validation tells users straight away that input is wrong, instead of after submission. A Baymard benchmark headline reports 31% of sites lack it and 4% get it wrong (headline only, not verified in full). — [Baymard input fields](https://baymard.com/blog/input-fields); [Baymard checkout UX](https://baymard.com/blog/checkout-form-best-practices)
- NN/g: keep labels outside fields and use placeholders only for supplementary hints. Placeholder text makes it harder to remember what belongs in a field and to check and fix errors, and not all screen readers announce placeholders. — [NN/g placeholders](https://www.nngroup.com/articles/form-design-placeholders/); [NN/g video](https://www.nngroup.com/videos/placeholders-form-fields/)
- NN/g: an asterisk on required fields is an easy usability gain. Marking only optional fields makes forms harder to fill in. Error handling should clearly identify the problem and let users reach and correct the field easily. — [NN/g forms topic](https://www.nngroup.com/topic/forms/); [NN/g web form design](https://nngroup.com/articles/web-form-design/)
- NN/g and Baymard conflict on optional fields: NN/g favours asterisks on required fields, while Baymard advises marking both required (*) and optional ("optional") fields.
- Speed at the form step: in Google-commissioned Deloitte research (2020, older, correlational), a 0.1s mobile speed improvement went with +21.6% progression from form step 1 to submission and +5.5% from homepage to form step 1 for lead-gen sites. Bounce on lead-gen information pages fell 8.3%. — [web.dev Milliseconds make millions](https://web.dev/case-studies/milliseconds-make-millions); [Deloitte report](https://www2.deloitte.com/content/dam/Deloitte/ie/Documents/Consulting/Milliseconds_Make_Millions_report.pdf)
- Copy: Unbounce 2024 found pages written at a 5th–7th grade reading level convert at a median 11.1%, 56% above 8th–9th grade pages, while professional-level writing converts at 5.3%. Hard words (3+ syllables) correlate -24.3% with conversion and word count -18.6%. — [Unbounce Conversion Benchmark Report 2024](https://unbounce.com/conversion-benchmark-report/)
- UK GDPR consent (ICO): "Silence, pre-ticked boxes or inactivity should not therefore constitute consent." Consent should be "unbundled from other terms and conditions" and granular, and should not be a condition of service unless necessary. Consent is not the only lawful basis: contract or legitimate interests may be more appropriate. — [ICO, What is valid consent?](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/lawful-basis/consent/what-is-valid-consent/)
- PECR email marketing requires consent or the "soft opt-in". An online enquiry form asking about products or services may meet the "negotiations" part of the soft opt-in, but browsing alone does not. The soft opt-in covers only your own similar products and services, and an opt-out must be offered at the point of collection. Enforcement has faulted firms that gave no opt-out at collection or had no privacy notice available. — [ICO PECR email marketing](https://ico.org.uk/for-organisations/direct-marketing-and-privacy-and-electronic-communications/guidance-on-direct-marketing-using-electronic-mail/how-do-we-comply-with-the-pecr-electronic-mail-marketing-rules/); [Slaughter and May on ICO enforcement](https://slaughterandmay.com/media/ffqd0nme/consents__records_and_disguises___lessons_from_ico_direct_marketing_enforcement_actions_3629pdf.pdf)

### Inferences (candidate rules and QA checks)
- R-FORM-1: Enquiry form default is 3–5 visible fields (name, phone and/or email, short message, optional postcode or service type). Anything more needs a reason. QA: count visible inputs ≤ 6 on lead forms (agency threshold derived from the Baymard direction, not a published cut-off).
- R-FORM-2: Every input has a visible `<label>`. A placeholder never stands in for a label. QA: every input has an associated label element or aria-labelledby; fail if the label text exists only in the placeholder attribute.
- R-FORM-3: Mark required fields (asterisk plus a legend) and label optional fields "(optional)". Use `required`/`aria-required`.
- R-FORM-4: Validate inline on blur, not on each keystroke. Error text sits next to the field, says what to fix, and is linked by `aria-describedby`. Entered data is kept after a failed submit and focus moves to the first error.
- R-FORM-5: Use correct input types and autocomplete (`type=tel`, `type=email`, `autocomplete=name/tel/email/postal-code`) so mobile keyboards and autofill work.
- R-FORM-6: Use multi-step only when there are 10–15+ fields (Baymard). Quote wizards for trades can use steps with a progress indicator and keep data on Back.
- R-FORM-7: The success state confirms receipt, says what happens next and when (for example "we'll call within 2 working hours"), and repeats the phone number. It fires a trackable conversion event and is not a silent reset.
- R-GDPR-1: A privacy notice link sits next to the submit button. Do not add a consent checkbox for simply replying to an enquiry (another lawful basis applies; inference from ICO).
- R-GDPR-2: Any marketing opt-in is a separate, unticked, optional checkbox and never a condition of submitting. QA: fail any `checked` attribute on marketing or consent checkboxes.
- R-COPY-1: Aim copy at a reading age of about 11–13 (Unbounce's 5th–7th grade band). QA: Flesch-Kincaid grade ≤ 8 on landing pages.

### Gaps
- I did not reach Baymard's full inline-validation article or any non-ecommerce lead-form field-count study. The often-quoted "fewer fields = +X% leads" figures (for example HubSpot or Imagescape) are old and were not verified.
- I found no NN/g primary page on multi-step lead forms.
- ICO's specific guidance on lawful basis for answering website enquiries (legitimate interests or pre-contract steps) was not fetched. The inference that no consent box is needed should be checked with ICO's legitimate interests and contract guidance.

---

## 3. Mobile patterns: click-to-call, WhatsApp, booking widgets, maps

### Takeaway
Mobile dominates landing-page traffic (83% of visits in Unbounce data) and converts about 8% worse than desktop on average. Tap-to-call, large tap targets and fast pages are the main levers. I found little rigorous evidence on WhatsApp or booking-widget performance.

### Cited Findings
- Mobile was 83% of analysed landing-page visits, and desktop converts about 8% better than mobile on average (2024 data: 41,000+ pages, 57M conversions, 464M visitors). — [Unbounce 2024](https://unbounce.com/conversion-benchmark-report/)
- WCAG 2.2 SC 2.5.8 (AA): pointer targets at least 24×24 CSS px, or with enough spacing. SC 2.5.5 (AAA): 44×44 CSS px. — [W3C Understanding 2.5.5](https://www.w3.org/WAI/WCAG22/Understanding/target-size-enhanced); [W3C What's new in 2.2](https://www.w3.org/WAI/standards-guidelines/wcag/new-in-22/)
- "61% of mobile users call a business when ready to buy" is an old Google figure, cited second-hand by a vendor and not verified. — [ServiceDirect](https://blog.servicedirect.com/home-service-call-performance-report)
- Google LocalBusiness structured data recommends `telephone` with country and area code, and `geo` with at least 5 decimal places. — [Google Search Central LocalBusiness](https://developers.google.com/search/docs/appearance/structured-data/local-business)

### Inferences (candidate rules)
- R-MOB-1: The phone number is a `tel:+44…` link in E.164 format, shown in the mobile header (and/or a sticky bar) on every page. QA: at least one `a[href^="tel:+44"]` in the header on a 375px viewport.
- R-MOB-2: Primary CTAs are at least 44×44 CSS px (aim for AAA). The AA minimum of 24×24 is a hard fail threshold.
- R-MOB-3: A WhatsApp link (`https://wa.me/44…`) is a secondary option for trades and appointment businesses, never the only contact method. Show the hours it is monitored.
- R-MOB-4: Restaurants get a Book button (widget or deep link) plus Menu, Hours and Directions as top-level mobile actions. Directions use a Google Maps link (`https://www.google.com/maps/dir/?api=1&destination=…`) rather than only an embedded iframe, which is heavy. Lazy-load or use a facade for any map embed.
- R-MOB-5: Click-to-call, WhatsApp and booking clicks fire analytics events so phone leads are counted. Call tracking is recommended because calls are the main home-services conversion.

### Gaps
- No credible 2024–2026 UK figure for the mobile share of local-business site traffic. The "60%+ of local searches are mobile" claims trace to agency blogs.
- Thumb-zone research (Hoober, 2013) was not re-verified and is old. Treat it as a heuristic only.
- No independent data on WhatsApp click-to-chat conversion, or on booking widgets (OpenTable/ResDiary/Google Reserve) against a phone booking.

---

## 4. Trust signals and UK legal requirements (company disclosure, fake reviews, accreditation logos, hygiene ratings)

### Takeaway
Reviews are the strongest trust signal and are now regulated. The DMCC Act 2024 (in force 6 April 2025) bans fake reviews, concealed incentivised reviews and misleading presentation such as cherry-picking or hiding negatives, with CMA fines up to 10% of global turnover. Limited companies must show their registered name, number, place of registration and registered office on their website. Accreditation logos may be used only by registered members.

### Cited Findings
**Reviews: consumer thresholds (BrightLocal 2026, US panel)**
- 68% require 4+ stars (up from 55%). 31% only use businesses rated 4.5+ (up from 17%). 10% only use 5-star businesses. — [BrightLocal 2026](https://www.brightlocal.com/research/local-consumer-review-survey/)
- 47% won't use a business with fewer than 20 reviews. 74% only consider reviews from the last 3 months, and 32% look for reviews from the last two weeks. — [BrightLocal 2026](https://www.brightlocal.com/research/local-consumer-review-survey/)
- 89% expect owners to respond to reviews. 80% are likely to use a business that responds to all reviews, and 50% are put off by templated replies. 78% were asked for a review in the past year and 83% of those left one. — [BrightLocal 2026](https://www.brightlocal.com/research/local-consumer-review-survey/)

**Fake reviews law (DMCC Act 2024, Schedule 20 para 13, and CMA208)**
- In force 6 April 2025. CMA guidance CMA208 was published 4 April 2025. — [GOV.UK CMA208](https://www.gov.uk/government/publications/fake-reviews-cma208); [CMS](https://cms.law/en/gbr/legal-updates/no-more-faux-five-stars-the-dmcc-act-bans-fake-reviews)
- Banned: submitting or commissioning fake reviews (one that "purports to be, but is not, based on a person's genuine experience"); concealed incentivised reviews, where incentives include money, discounts and free products; and publishing reviews or review information in a misleading way. Examples given are hiding negative reviews, showing only favourable ones, relying on outdated reviews and merging reviews of materially different products. Offering rewards for five-star ratings is listed as review fraud. — [CMS summary of CMA208](https://cms.law/en/gbr/legal-updates/no-more-faux-five-stars-the-dmcc-act-bans-fake-reviews)
- Publishers of reviews must take "reasonable and proportionate steps": published policies, risk assessment, detection, prompt investigation, removal and periodic review. — [CMS](https://cms.law/en/gbr/legal-updates/no-more-faux-five-stars-the-dmcc-act-bans-fake-reviews)
- The CMA can fine up to 10% of global turnover directly, without court. There are no criminal sanctions for these review provisions. — [CMS](https://cms.law/en/gbr/legal-updates/no-more-faux-five-stars-the-dmcc-act-bans-fake-reviews); [Eversheds](https://www.eversheds-sutherland.com/en/united-kingdom/insights/fake-reviews-now-expressly-banned-under-new-uk-consumer-law)
- The CMA reviewed 100+ business websites in 2025 and found that over half might not comply (secondary report). — [Greenberg Traurig](https://www.gtlaw.com/de/insights/2025/7/uk-competition-and-markets-authority-enforces-ban-on-fake-reviews)
- Google says `review`/`aggregateRating` markup on LocalBusiness is "only recommended for sites that capture reviews about other local businesses". A business marking up its own testimonials will not get stars. — [Google LocalBusiness docs](https://developers.google.com/search/docs/appearance/structured-data/local-business)

**Company information on websites (Companies Act 2006 / SI 2015/17)**
- Reg 24(2): "Every company shall disclose its registered name on its websites." Reg 25 requires on websites: the part of the UK where registered (for example "Registered in England and Wales"), the registered number and the registered office address. If share capital is mentioned it must be paid-up capital. Some exempt companies and CICs must state they are limited companies. — [Company, LLP and Business (Names and Trading Disclosures) Regulations 2015, Part 6](https://www.legislation.gov.uk/uksi/2015/17/part/6)
- Since 4 March 2024 (ECCTA 2023) the registered office must be an "appropriate address", so not a PO Box. — [GOV.UK registered office rules](https://www.gov.uk/limited-company-formation/company-address); [Gateley](https://gateleyplc.com/eccta-2023/registered-office-address/)

**Accreditation logos**
- Gas Safe Register: use only Register-supplied logo artwork. Showing the registration number is strongly recommended so customers can verify it. Never use another business's number. Firms that only subcontract to registered engineers may not use the marks. Misuse can lead to sanctions and suspension. (Sources are 2023 trade press and older brand guidance.) — [Registered Gas Engineer, Jun 2023](https://issuu.com/registeredgasengineer/docs/rge_jun_2023_web/s/25561449); [HSE gas FAQs](https://www.hse.gov.uk/Gas/domestic/faqs.htm)
- Trading Standards: displaying a membership or "approved by" logo you are not entitled to is an unfair practice. Check entitlement first. — [Business Companion, membership logos](https://www.businesscompanion.info/en/quick-guides/miscellaneous/membership-logos-and-claims-of-approval); [Bromley Trading Standards](https://www.bromley.gov.uk/leaflet/220659/4/708/d)

**Food hygiene ratings (FSA)**
- Display at premises is a legal requirement in Wales and Northern Ireland and voluntary in England. — [GOV.UK FHRS](https://www.gov.uk/government/publications/food-hygiene-rating-scheme/food-hygiene-rating-scheme)
- In the FSA's 2021 audit, most businesses supported mandatory online display on at least some platforms (England 91%, NI 93%, Wales 94%). The FSA has researched mandatory online display in Wales. I could not confirm whether it has been enacted. — [FSA display audit](https://www.food.gov.uk/research/fhrs-display-audit-2022-mandatory-display); [FSA Wales online display research](https://food.gov.uk/research/online-display-of-food-hygiene-ratings-by-food-businesses-in-wales-introduction)

### Inferences (candidate rules and QA checks)
- R-LEGAL-1: For limited companies, the footer on every page shows: registered name, "Registered in England and Wales" (or Scotland or NI), "Company No. XXXXXXXX" and the registered office address. QA: the footer matches the Companies House record and is not a PO Box.
- R-REV-1: Never generate, paraphrase or invent testimonials. Use only verbatim, attributable, dated reviews from a verifiable source (a Google, Checkatrade or Trustpilot embed or link). Do not filter to 5-star only. If excerpts are used, link to the full profile and show the aggregate rating and count as they actually are. QA: every testimonial has a source and date, and the agent's output contains no placeholder reviews.
- R-REV-2: Never offer incentives tied to positive reviews. A neutral "leave us a review" link is fine.
- R-REV-3: Do not add `aggregateRating` schema for first-party reviews of the business itself.
- R-TRUST-1: Show accreditation logos only with a verified entitlement and registration number, linked to the register check page (Gas Safe, NICEIC, TrustMark, Checkatrade). Store the evidence in the client brief.
- R-TRUST-2: Restaurants show the FHRS rating (official badge or link to ratings.food.gov.uk) when it is 4–5. It is required at premises in Wales/NI; online display is optional in England (keep checking the Wales online rule).
- R-TRUST-3: Use real team and van/premises photos, a physical address or service area, years trading, insurance level (for example "£2m public liability") and a named guarantee. These are trust-signal best practice, not quantified in the sources here.

### Gaps
- The full CMA208 PDF could not be parsed. Its specific wording on traders curating testimonials on their own website should be read directly.
- Disclosure rules for sole traders and partnerships trading under a business name (Companies Act 2006 Part 41, owner's name and address for service) were not fetched. Verify from GOV.UK.
- TrustMark, NICEIC and Checkatrade logo-use terms were not fetched.
- No quantified A/B evidence on the conversion effect of accreditation badges, team photos or guarantees for UK small businesses.

---

## 5. CTA placement, frequency, above-the-fold and sticky mobile CTAs

### Takeaway
The fold still matters, but less than it did: in 2018 about 57% of viewing time was above the fold (80% in 2010). So the main CTA and value proposition go at the top, and CTAs repeat down long pages.

### Cited Findings
- NN/g 2018 eyetracking: about 57% of viewing time above the fold (80% in 2010), 17% on the second screenful and the remaining 26% spread lower. The top 20% of a page drew over 42% of viewing time. — [NN/g Scrolling and attention](https://www.nngroup.com/articles/scrolling-and-attention/) (2018, older)
- NN/g argues that the fold still matters for page design. — [NN/g Page fold manifesto](https://nngroup.com/articles/page-fold-manifesto)

### Inferences (candidate rules)
- R-CTA-1: On a 375×667 viewport, the first screen contains the H1 value proposition (service + location), the primary CTA and the phone number.
- R-CTA-2: Repeat the primary CTA after each major section, roughly every 1–2 screens, and at the end of the page. Keep one primary action per page type (Call or Get a quote for trades, Book for restaurants, Book a consultation for professional services) and style secondary actions differently.
- R-CTA-3: A sticky bottom bar on mobile with 1–2 actions (Call and Quote, or Book and Directions). It must not hide content or cookie controls and must meet the 44px target size. This is a hypothesis to A/B test, not an evidence-based rule.
- R-CTA-4: Button text names the outcome ("Get a free quote", "Call 01234 567890", "Book a table"), not "Submit".

### Gaps
- No 2024–2026 controlled study on sticky mobile CTAs or CTA frequency was found. Vendor case studies exist but were not verified.

---

## 6. Mobile share, tap targets and page speed vs conversion

### Takeaway
Treat the site as mobile-first: 83% of landing-page visits are mobile. Speed has a measurable link to lead-gen form completion (+21.6% form progression per 0.1s in Google/Deloitte 2020 data).

### Cited Findings
- 83% mobile visits, and desktop converts about 8% better (Unbounce 2024). — [Unbounce](https://unbounce.com/conversion-benchmark-report/)
- A 0.1s mobile speed gain was linked to +8.4% retail conversion, +10.1% travel, +21.6% lead-gen form step 1 to submission, and -8.3% lead-gen bounce. Google-commissioned and correlational; First Meaningful Paint is deprecated in favour of LCP. — [web.dev case study](https://web.dev/case-studies/milliseconds-make-millions)
- WCAG 2.2 target sizes: 24×24 CSS px (AA) and 44×44 (AAA). — [W3C](https://www.w3.org/WAI/WCAG22/Understanding/target-size-enhanced)
- Ruler Analytics 2026, cited second-hand: mobile converts at 1.82% vs desktop 3.14% (not verified). — [CubeCreative citing Ruler](https://cubecreative.design/blog/small-business-marketing/critical-cro-stats-home-services)

### Inferences (QA checks)
- QA-PERF: Core Web Vitals "good" thresholds on mobile (LCP ≤ 2.5s, INP ≤ 200ms, CLS ≤ 0.1). These are Google's published thresholds, not fetched in this session; verify at web.dev/vitals.
- QA-TAP: no interactive target under 24×24 CSS px; primary CTAs at least 44×44.
- QA-MOBILE: no horizontal scroll at 360px, body text at least 16px, form inputs at least 16px (avoids iOS zoom on focus; best practice, unsourced here).

### Gaps
- The widely quoted "53% abandon if a page takes over 3s" (Google 2016) is old and was not re-verified.

---

## 7. Local SEO fundamentals that affect leads

### Takeaway
Use JSON-LD LocalBusiness with the most specific subtype (Plumber, Electrician, Restaurant and so on), a complete address, telephone, geo and opening hours, matching the Google Business Profile and footer NAP exactly. Do not self-mark-up reviews.

### Cited Findings
- Required: `name` and `address` (PostalAddress). Recommended: `geo` (5+ decimals), `openingHoursSpecification` (hh:mm:ss, dayOfWeek, validFrom/validThrough for seasonal closures), `telephone` with country code, `url`, `priceRange` (under 100 characters), `image` (16:9, 4:3 and 1:1), `servesCuisine` and `menu` URL for restaurants, and `department` for multiple departments. Use the most specific subtype, and an array for multiple types (`["Electrician","Plumber"]`); `additionalType` is not supported. — [Google Search Central](https://developers.google.com/search/docs/appearance/structured-data/local-business)
- Google still leads review platforms, at 71% in 2026, but Apple Maps (27%) and AI assistants (45%) are growing. — [BrightLocal 2026](https://www.brightlocal.com/research/local-consumer-review-survey/)

### Inferences (rules)
- R-SEO-1: Name, address and phone are identical across the footer, contact page, schema and Google Business Profile (same formatting and phone number). QA: diff the three.
- R-SEO-2: The title tag pattern is "{Service} in {Town} | {Business}" at 50–60 characters, with a unique title and meta description per service and location page (common practice; not sourced here).
- R-SEO-3: Service-area businesses without a public premises hide the address in GBP. The site should still state the service area, and legal disclosure of the registered office still applies.
- R-SEO-4: Keep listings consistent on Apple Business Connect / Apple Maps too, given its rising usage.

### Gaps
- Google Business Profile ranking factors (relevance, distance, prominence) and NAP-citation evidence were not fetched. Use Google's "Tips to improve your local ranking" help page.

---

## 8. Benchmarks: conversion rates for service-business landing pages

### Takeaway
Unbounce 2024 gives an all-industry median landing-page conversion of 6.6%. Legal is 6.3% and commercial and professional services 6.1%, with repair and maintenance pages converting about 3x better than home and renovation. Whole-site small-business conversion is much lower than landing-page rates, so benchmark against the right page type.

### Cited Findings
- All-industry median 6.6%. Nine industries range from 3.8% to 12.3% (2024 report). — [Unbounce 2024](https://unbounce.com/conversion-benchmark-report/)
- Legal median 6.3%; family and disability law 6.3%; immigration 5.6%. Google-ads traffic median 8.6% (as reported on the legal page). — [Unbounce legal](https://unbounce.com/conversion-benchmark-report/legal-conversion-rate/)
- Commercial and professional services median 6.1%. Repair and maintenance pages convert about 3x better than home and renovation. — [Unbounce professional services](https://unbounce.com/conversion-benchmark-report/professional-services-conversion-rate/)
- The 2020 report's all-industry median was 3.2%. Methodology changed, so compare only within the same report year. — [Unbounce 2020](https://unbounce.com/conversion-benchmark-report-2020/)
- Home services call handling: 52% of calls answered by a person, 38% of answered calls are leads and 45% of leads convert on the call (vendor). — [Invoca 2026](https://invoca.com/reports/the-invoca-home-services-lead-conversion-benchmarks-report-2026)

### Inferences
- Targets for agency QA and reporting: dedicated paid landing pages for trades and local services should aim for at least 6% (Unbounce median). Whole-site visitor-to-lead rates will be lower; the 1.8–3% range comes from a second-hand Ruler figure. Count calls, WhatsApp clicks and bookings as conversions, not just forms.
- Unbounce figures are global (mostly US) and include only Unbounce-hosted pages, so they are optimistic for UK small-business whole sites.

### Gaps
- No UK-specific restaurant or trades website conversion benchmark from a neutral source was found.
- The Unbounce chart values for the other industries (health, education and others) were image-only and not extracted.
