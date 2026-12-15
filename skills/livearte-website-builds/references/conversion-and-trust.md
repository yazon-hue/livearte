# Conversion, trust and the law

For a local business, the website's job is to confirm what a visitor has half-decided after reading the reviews. They need to see straight away who you are, where you work, that you're real, and how to get hold of you.

## Calls to action

- **Primary button (B2).** One style used only for the main action, the same on every page. The secondary is an outline or tonal button; the tertiary is a text link.
- **Hero (B5).** At most one primary and one secondary CTA in the hero. For trades, the secondary is the phone call.
- **Repetition (F11).** Repeat the primary CTA after each major section and at the end of the page.
- **Mark-up.** Mark the primary CTA with `data-cta="primary"` so QA can check its wording matches everywhere (B4).
- **States (B8, B9).** Every control has distinct hover, focus and active states. Submit buttons show a loading state and block double submission. Nothing should be reachable only by hovering.

## Navigation

- **Desktop (N1).** Navigation is visible at 1024px and up, with no hamburger and at most 7 top-level items.
- **Mobile (N2).** The main action (Call, Book or Quote) stays visible outside the menu.
- **Labels (N3).** Use concrete labels from the offer: "Boiler repair", "Menu", "Areas we cover". Never "Solutions", "Explore" or "Resources".
- **Sticky header (N4, B7).** It must be opaque, at most 72px tall on mobile, and paired with `scroll-padding-top` so it can't hide focused elements.
- **Phone (N5).** Trades show a visible, tappable number in the header on every page.

## Forms

- **Length (F1).** At most 6 visible inputs on a lead form; 3 to 5 is better.
- **Labels (F2, blocker).** Every field has a visible `<label>`. A placeholder is not a label.
- **Required and optional (F3).** Mark required fields with "*" plus a legend and the `required` attribute. Label optional fields "(optional)".
- **Errors (F4).** Validate when the visitor leaves a field. Show the error next to it, linked with `aria-describedby`. Keep what they typed, and move focus to the first error.
- **Input types (F5).** Use `type="tel"` and `type="email"`, with `autocomplete` set to name, tel, email or postal-code.
- **Steps (F6).** Split a form into steps only when it has 10 or more fields.
- **After sending (F7).** Confirm the enquiry was received, say what happens next and when, repeat the phone number, and fire an analytics event.
- **Privacy (F8, blocker).** Put a privacy notice link by the submit button. Any marketing opt-in is separate, unticked and optional.
- **Consent (F9).** Never require a consent tick just to send an enquiry. Answering an enquiry doesn't need consent.
- **Phone links (F12).** Write them as `tel:+44…` (E.164). Calls, WhatsApp taps and booking clicks fire analytics events.
- **WhatsApp (F13).** It is never the only contact method, and the hours it's watched are shown.
- **Emergency trades (F14).** Put a callback form or a stated reply time next to the phone button. Many calls go unanswered.
- **Restaurants (F15).** Book, Menu (as HTML, not only a PDF), Hours and Directions are each one tap from the home page on mobile.
- **Mobile sticky bar (F16).** One or two actions, 44px targets, and it never covers content or cookie controls. A/B test it before treating it as fixed.
- **First screen (F10).** At 375×667: the H1 (service plus location), the primary CTA and the phone number are visible.

## Reviews and proof (legal: DMCC Act 2024, CMA208, ASA)

- **Real reviews only (R1, blocker).** Quote reviews word for word from a source the client supplied. Record the source and date in the brief. Never invent names, towns, star ratings, averages or counts. With fewer than 5 supplied reviews, leave the testimonials section out entirely rather than padding it. Show an overall rating only when the requirements give its value, count, source and link.
- **Honest presentation (R2, blocker).** Don't filter to show only 5-star reviews. Aggregates show their source and count ("4.9 on Google from 212 reviews"), carry a date or a live link, and link to the full profile.
- **No incentives (R3, blocker).** Nothing may reward a customer for leaving a review. A neutral "leave us a review" link is fine.
- **No review markup (R4).** Never add `aggregateRating` or `review` structured data for the business's own testimonials. Google ignores it and it looks manipulative.
- **Accreditations (R6, blocker).** Show a logo (Gas Safe, NICEIC, FCA, ACCA…) only with a verified registration number, linked to the register. Store the evidence in the brief.
- **Concrete trust details (R10).** Show these where the brief supplies them: a real team or premises photo, the service area, years trading, insurance level and a named guarantee.

## Statutory disclosures

- **Limited companies, LLPs and PLCs (R5, blocker).** The footer of every page shows:
  - the registered name
  - the company number
  - where it is registered ("Registered in England and Wales")
  - the registered office address, which can't be a PO Box

  Check them against Companies House.
- **Restaurants (R7).** If rated 4 or 5, show the food hygiene rating badge or link to ratings.food.gov.uk.

## Local SEO

- **Consistent details (R8).** Name, address, phone and hours match in the header, footer, contact page, structured data and the Google Business Profile.
- **Structured data (R9).** Add LocalBusiness JSON-LD on the home page with:
  - the most specific subtype (Plumber, Electrician, Restaurant, AccountingService; use an array if more than one applies)
  - `telephone` with +44
  - `geo` to 5+ decimal places
  - `openingHoursSpecification`
  - for restaurants, `servesCuisine` and `menu`
