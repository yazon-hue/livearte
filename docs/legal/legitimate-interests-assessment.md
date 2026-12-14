---
version: 2026-12-14
---

# Legitimate interests assessment: contacting local businesses

> **Draft for the owner and a solicitor to review.** UK GDPR Article 6(1)(f) needs this assessment written down before prospecting starts. The code records the version above (`LIA_VERSION`) against every business it contacts. If you change this document, change the version and `LIA_VERSION` in `packages/core/src/legal.ts` together.

## 1. Purpose test: what's the interest?

Livearte is a one-person web agency in Bournemouth. To get customers it finds local tradespeople and independent shops whose websites are missing, outdated or hard to use on a phone, and offers to build a better one at a fixed price. Finding customers is a legitimate commercial interest, and Recital 47 of UK GDPR recognises direct marketing as one. The recipient also benefits: the message tells them something specific and true about their website.

## 2. Necessity test: is the processing needed, and is it the least we can do?

| What we use | Why it's needed | How we keep it to the minimum |
|---|---|---|
| Google Maps listing reference and website address | To find local businesses in the chosen sectors, and not contact anyone twice | Nothing else from Google is stored. Name and postal address are looked up only to print a letter and aren't kept |
| What's on their homepage and contact page | The message is about their website, so it must be accurate | One visit, robots.txt respected. Only fixed facts are kept (phone-ready, secure, footer year, enquiry form, business emails, company number), not the page text |
| Companies House record | PECR only allows cold email to companies and LLPs, so we must confirm the legal form | Public register; name, type, status and town only |
| The business email published on their own site | To send the email | Only addresses on their own domain. Gmail-style and other personal addresses are never used |
| What we sent, and replies | To honour opt-outs, stop follow-ups and answer people | Kept 12 months, then deleted |

Less intrusive alternatives were considered. Advertising reaches businesses that already know they need a website. The ones we're trying to help mostly don't, and one letter or email is the least intrusive direct approach.

## 3. Balancing test: does it override their interests?

**Who:** businesses, not consumers. For a company the data is mostly corporate. For a sole trader or partnership the business is the person, so we treat their data with more care: they get letters only, never email (PECR regulation 22), and their name and address aren't stored.

**Reasonable expectations:** a business that publishes its website, email and address and is listed on Google Maps can reasonably expect to be approached by suppliers now and then. One clear, honest message about their own website is within that expectation. A stream of messages is not.

**Safeguards that tip the balance:**
- Email goes only to active limited companies and LLPs, at a business address on their own domain. Everyone else gets a letter.
- Contact is limited to one email and at most two short follow-ups, five and seven days apart, then nothing. Letters are sent once, with no follow-up. The system closes the record after that.
- Every email names Vincent Reineke, Livearte and the trading address, says where we found the business, and has a one-click unsubscribe (RFC 8058) and a link to stop all contact. Every letter has a stop code to enter at our website. An opt-out takes effect before the next send and suppresses the email address, the website, the company number and the Maps listing, so they won't be found and contacted again.
- What a message may say is limited by code: it can only state facts from our own audit and approved claims, with no invented numbers, reviews, discounts, "free" offers, urgency or pretended earlier contact.
- Sending volumes are small: at most 25 emails a day once the mailbox has warmed up, and fewer at first. Sending stops on its own if more than 5% bounce.
- Before live sending, two weeks of drafts are reviewed by the owner and nothing is sent.
- When someone replies, an AI assistant drafts the answer on the owner's behalf, from the same approved facts and price list, and the same code checks apply. It never claims to be a person. Anyone who asks whether they're talking to a person, complains, raises a legal or data matter, or wants a call is answered by the owner. Until the owner switches it on, every answer is checked by the owner before it's sent.
- The privacy notice explains all of this, including where the data came from (Article 14).

**Conclusion:** with these safeguards, Livearte's interest in finding customers isn't overridden by the businesses' interests, rights and freedoms. The processing can go ahead on legitimate interests.

## 4. Review

Review this assessment:
- if the sectors or area change substantially;
- if the follow-up rules or the data collected change;
- after any complaint;
- in any case by December 2027.

| Date | Change |
|---|---|
| 14 Dec 2026 | First version, for M6 prospecting. Amended the same day, before anyone was contacted, to cover replies answered by an assistant (M7) |
