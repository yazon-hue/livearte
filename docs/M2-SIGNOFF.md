# M2 sign-off: the Livearte website standard

**Status: approved by the owner on 13 December 2026, with all eight judgement calls as proposed.**

M2 turns the design research into the standard every Livearte site is built to and checked against. It needs your approval before M3 (the build pipeline) uses it, because it decides what "good enough to launch" means.

## What you're approving

1. **The skill:** `skills/livearte-website-builds/SKILL.md` plus its references. This is how the build agent works: it checks the brief first, then writes the design contract and the structure, then the copy, then builds and checks its own work.
2. **The rubric:** `skills/livearte-website-builds/qa-rubric.json`, readable as `references/rules.md`. It has 121 rules: 25 blockers and 96 standard.
3. **The pass mark:** zero blockers and at most 5 standard failures per page.

## Evidence it works

- **Five AI-default pages** (a plumber, an Italian restaurant, an accountant, a dog groomer and an electrician, built the way AI site builders typically make them) all fail, each by a wide margin: 2 to 8 blockers and 16 to 26 standard failures.
- **Five professional pages** for the same kinds of business all pass with zero failures.
- **Defect tests:** 58 single defects injected into a passing page are each caught by the right rule.
- **Six real public sites** (GOV.UK, Stripe, Linear, Basecamp, Collins, Mailchimp), checked against the sector-independent rules. This exposed four false positives, which I fixed. It also confirmed that the rubric is a standard for local business sites, not a general design score: Stripe's purple gradients are fine for Stripe and wrong for a Leeds plumber.

## Judgement calls to confirm or change

These are Livearte decisions rather than direct findings from the research. Each is easy to change later.

| # | Decision | Why | Alternative |
|---|---|---|---|
| 1 | Pass = 0 blockers and ≤ 5 standard failures per page | Taken from the research's tell scanner (D3) | Stricter: ≤ 2 |
| 2 | Inventing a claim (C11) and leaving placeholder text (C13) are **blockers** | Both create legal or embarrassment risk | Keep them as standard |
| 3 | Never use Inter, Roboto, Open Sans, Lato, Poppins, Montserrat or system fonts as the main font | These are the most common defaults | Allow them with a written reason |
| 4 | Reading grade ≤ 8 on home and service pages (professional services exempt) | Plain copy converted about twice as well in Unbounce's data | Grade ≤ 9 |
| 5 | Sites built with Astro and plain CSS tokens: no Tailwind default palette, no animation libraries | Removes the source of the default look and keeps pages fast | Allow Tailwind with a custom theme |
| 6 | No pricing grids, client logo strips or bento grids unless the business can evidence them | They are SaaS-template modules | Allow them for B2B clients |
| 7 | No AI-generated people for a real business. AI images of objects aren't banned outright but go through review. | Visitors who suspect AI rate the site lower (NN/g 2026) | Ban all AI imagery |
| 8 | Spacing only on the 4/8 scale (4, 8, 12, 16, 24, 32, 48, 64, 96, 128px) | Professional systems use it; AI output drifts off it | Allow 20, 40 and 80 as well |

## Not covered until later

- **M3 (QA runner):** the rules that need a real browser: contrast, touch target sizes, Core Web Vitals, focus order and what shows on the first mobile screen.
- **M3 (QA agent):** the judgement rules, such as the swap test and section order, and the provenance check against the brief.
- **Once there are live clients:** the cross-client uniqueness checks.
