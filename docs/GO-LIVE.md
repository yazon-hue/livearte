# Go-live checklist (M8)

**Status: not signed off yet.** The code side is done; the setup, the 48-hour test run and your sign-off are still to do.

Going live means Stripe's live keys go in and real customers can pay. Before that, the whole system runs on Railway for 48 hours in test mode with your PC off, and you check the results below. Tick each box as it's done.

## 1. What the tests already prove

Every Phase 9 step and failure scenario has an automated test that runs on a real database, through the real worker, API and QA (Chromium). Only the outside services are stood in: Google, Companies House, the mailbox, Stripe's servers, Cloudflare and the model's replies.

**The happy path** runs as one continuous story in `tests/phase9.integration.test.ts`: a plumber found on Google Maps ends up with a live site on a care plan.

| # | Step | Where it's tested |
|---|---|---|
| 1 | A prospect is discovered | phase9 step 1 (listed twice on Google, added once) |
| 2 | A personalised outreach message is written and sent | phase9 step 2 |
| 3 | The customer replies | phase9 step 3 (read from the mailbox, matched to our email, classified) |
| 4 | The customer asks for a website | phase9 step 3 (the Sales agent answers with a package) |
| 5 | A quote is created | phase9 step 5 (from the price book once the answer goes) |
| 6 | An £800 project goes ahead on its own | phase9 step 5 (£950) and `commercial` "sends the quote, takes the deposit…" (£800) |
| 7 | A £1,500 project waits for you | phase9 step 7 (£1,850) and `commercial` "holds the quote, asks the owner…" |
| 8 | The site is planned and built | phase9 step 8 |
| 9 | QA finds a problem | phase9 step 8 (a text contrast failure, rule K9) |
| 10 | Development fixes it | phase9 step 8 (the fix build passes QA) |
| 11 | The site is delivered | phase9 step 11 (approval, balance, published, monitored) |
| 12 | Aftercare takes over | phase9 step 12 (care plan, uptime check) |

**The failure scenarios:**

| Scenario | What happens | Where it's tested |
|---|---|---|
| An agent crashes | The task's lease runs out after 5 minutes, the watchdog gives it to another worker, and the half-done build is closed. The dead worker's late result changes nothing. | `chaos` "the worker is killed in the middle of a build", `ops` |
| An API is unavailable | Claude overloaded: the task retries with growing gaps, then stops and tells you once, with the project untouched; **Try again** on the project restarts it. Mail server down: outreach waits for the next window and is sent exactly once. A missing key: one alert, and work resumes when it's added. | `chaos` "Claude is overloaded", "the mail server is down", `pipeline` |
| A customer doesn't reply | Prospects: two follow-ups, then closed. Customers: reminders, then you're told. A quote closes after 30 days. A quiet review after the last round counts as approved after 14 days, as the terms say. | `chaos` "a customer stops replying", `outreach` |
| A task gets stuck | Projects past their time limit are escalated once. Tasks with no live worker are taken back. | `ops` |
| A duplicate lead | The same business found by its listing, website or company number is one account. | phase9 step 1, `ops`, `outreach` |
| A site fails QA | It goes back to the Builder with the findings, up to 4 times, then to you. | phase9 step 8, `pipeline` |
| A project goes over budget | Each project's AI is capped by what its customer paid; each agent has daily caps; everything has a monthly cap. | `funding`, `ops`, `testmode` |
| A project needs your approval | Anything over £1,000 waits, even against a direct database edit. Unanswered approvals lapse, never approve themselves. | `commercial`, phase9 step 7 |

## 2. Accounts and keys

I'll do these with you in the browser pane: you sign in, I click through, and I stop for anything only you should do (card details, approvals, copying keys you'd rather handle yourself). Full details for each are in the runbook section shown.

- [x] GitHub repository (`yazon-hue/livearte`)
- [x] Railway: project, Postgres, the `api`, `worker` and `dashboard` services, public domains (§1)
- [x] Sentry DSN and Better Stack heartbeat and uptime monitors (§1)
- [x] Anthropic API key with billing on, then `pnpm agents:provision` for the Builder (§9)
- [x] Cloudflare: API token with Pages: Edit, account id, a private R2 bucket (§9, §10)
- [x] Stripe **test** keys and a test-mode webhook to `https://<api>/webhooks/stripe` (§10)
- [x] Gmail API (OAuth refresh token), Telegram bot token and chat id (§10)
- [x] Dashboard: `DASHBOARD_ORIGIN`, `OWNER_EMAIL`; sign in by email link and add a passkey on your phone (§13)
- [x] Google Places and PageSpeed key with a £1 budget alert, Companies House key (§12)
- [ ] Domain for the website (for example livearte.co.uk) on the api, with `PUBLIC_URL` and `PUBLIC_PORTAL_URL` updated, and the Stripe webhook and Better Stack monitor moved to it (§16)
- [ ] Cloudflare Turnstile site key and secret key on the api (§16)
- [ ] A separate outreach mailbox (§12). Outreach stays in **shadow mode** for the test run. Deferred until after the first sale (owner, 15 Dec 2026); it also needs Railway Pro or a move to the Gmail API before live sending.
- [ ] Optional: Porkbun (sandbox key first), Stannp

## 3. The 48-hour test run

Settings → **Test run** → allow up to **£15** of AI. That's a one-off, shown on the Agents page, and it ends for good with the first real payment. Then turn your PC off.

During the 48 hours, from your phone:

- [ ] On the landing page, type a business name and start: use your own address, choose Portrait, and check the quote email arrives with a working link
- [ ] Accept a test quote on the portal and pay with Stripe's test card `4242 4242 4242 4242`
- [ ] Fill in the details form, then wait for the preview email
- [ ] Ask for one round of changes, then approve the site and pay the balance with the test card
- [ ] Start the care plan with the test card
- [ ] Ask for a quote over £1,000 (a Masterpiece) and approve it from the Approval Centre
- [ ] In Railway, restart the worker once while a build is running

**Pass criteria at the end:**

- [ ] Better Stack shows no gap in the worker heartbeat longer than the restart
- [ ] The test site is live on its `pages.dev` address, QA passed, and its monitor is green
- [ ] The morning report arrived both days at 07:30
- [ ] The Money page shows the test payments as test payments, and cash in as £0
- [ ] AI spent is under £15 (Agents page) and each agent's spend looks sensible
- [ ] The nightly Stripe check found no differences
- [ ] Shadow outreach drafts appeared for review, and nothing was emailed to a prospect
- [ ] No open alerts you can't explain (Today page)
- [ ] Sentry shows no unhandled errors, or each one has been fixed and redeployed

## 4. Going live

- [ ] Cancel the test projects on the Projects page, and the test care plan in Stripe's test mode
- [ ] Stripe: switch to live mode, copy the live secret key, and add a **live** webhook to the same address with the same events. Its signing secret is different from the test one.
- [ ] Railway, api and worker: replace `STRIPE_SECRET_KEY` with `sk_live_…` and `STRIPE_WEBHOOK_SECRET` with the live secret
- [ ] Check a live webhook arrives (Stripe → Webhooks → send a test event shows 200)
- [ ] The first real deposit ends the test allowance. From then on AI is paid only from real money under the funding rule.
- [ ] Outreach moves to live only when its readiness gate opens (two weeks of shadow drafts, 20 reviewed, 9 in 10 good, ICO number)

Once live keys are in, any test-mode Stripe event is ignored, so an old test payment can never count as real money.

## 5. Sign-off

| | |
|---|---|
| 48-hour run finished | date: |
| All pass criteria met | yes / no (notes): |
| Signed off by | |
| Date | |
