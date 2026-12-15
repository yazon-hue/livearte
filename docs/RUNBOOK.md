# Livearte runbook

How to deploy, check, restart and update the system. Keep this current with every milestone.

## 1. One-time production setup (M0)

You need these accounts. Each step says exactly what to copy where.

1. **GitHub.** Create a **private** repository called `livearte`. Push this folder to it (I can do this once you've signed in to GitHub on this PC).
2. **Railway (Pro plan).** New project → "Deploy from GitHub repo" → pick `livearte`. Then:
   - Add a **PostgreSQL** database to the project.
   - Create three services from the same repo: `api`, `worker` and `dashboard`. In each service's **Settings → Config-as-code**, set the file path:
     - `api` → `apps/api/railway.json`
     - `worker` → `apps/worker/railway.json`
     - `dashboard` → `apps/dashboard/railway.json`
   - **Variables** for each service:

     | Variable | api | worker | dashboard |
     |---|---|---|---|
     | `DATABASE_URL` = `${{Postgres.DATABASE_URL}}` | ✓ | ✓ | ✓ |
     | `NODE_ENV` = `production` | ✓ | ✓ | ✓ |
     | `SENTRY_DSN` (step 3) | ✓ | ✓ | — |
     | `HEARTBEAT_URL_WORKER` (step 4) | — | ✓ | — |
     | `DASHBOARD_ORIGIN` = `https://<dashboard-domain>`, `OWNER_EMAIL` = the address sign-in links go to, plus the four Gmail variables (as for the worker) to send them (M7, §13) | — | — | ✓ |

   - **Networking:** generate a public domain for `api` and for `dashboard`. The worker needs no public domain.
3. **Sentry** (free). Create a Node.js project ("Vanilla", error monitoring only) and copy its DSN into `SENTRY_DSN`. Set it on the worker and reference it from the api with `${{worker.SENTRY_DSN}}`. The DSN only lets services send errors in, so it is not a secret.
4. **Better Stack** (free: 10 monitors and 10 heartbeats, checks every 3 minutes, **email alerts only**; calls, SMS and push need a paid plan):
   - Create a **Heartbeat** monitor with a 1-minute period and 2-minute grace. Copy its URL into `HEARTBEAT_URL_WORKER` on the worker.
   - Create **Uptime** monitors ("URL becomes unavailable") for `https://<api-domain>/ready` and `https://<dashboard-domain>/api/health`.
   - Alerts go by email to the Better Stack account address. Telegram alerts come from the worker itself, so they cannot report a dead worker: Better Stack covers that case.

## 2. How deploys work

- Pushing to `main` runs CI (lint, typecheck, tests, build). Railway then redeploys only the services whose files changed (`watchPatterns`).
- The worker's **pre-deploy step runs the database migrations**. If a migration fails, the new version doesn't go live and the old one keeps running.
- Each service exposes its version (the short git commit) on its heartbeat. The dashboard shows which version is live.

## 3. Checking health

| Where | What it tells you |
|---|---|
| Dashboard home | Each service, its state (Running / Silent), when it last reported, and its version |
| `https://<api-domain>/health` | The api process is up |
| `https://<api-domain>/ready` | The api can reach the database (returns 503 if not) |
| Better Stack | Email alert if the worker stops reporting for more than 3 minutes, or if the api or dashboard is down |
| Sentry | Any unhandled error, by service |
| Railway → service → Logs | Structured JSON logs; filter by `"level":50` for errors |

## 4. Restarting and recovering

- **Crashes:** Railway restarts any crashed service automatically (`restartPolicyType: ALWAYS`).
- **Manual restart:** Railway → service → ⋮ → Restart. This is safe at any time:
  - Scheduled jobs live in Postgres, not in memory, so nothing is lost.
  - On shutdown the worker finishes in-flight jobs (up to 30 seconds) first.
- **Roll back a bad deploy:** Railway → service → Deployments → pick the previous one → Redeploy.
- **Database:** Railway takes automatic backups. The nightly off-site backup to Cloudflare R2 arrives in M1.
- **Tested locally in M0:** the worker was force-killed mid-run and restarted, and its schedule carried on by itself.
- **What a restart does to work in progress (tested in M8):**
  - A task whose worker died is taken back by the watchdog within 5 minutes and run again. A build that was running is marked "abandoned" so it doesn't show as a ghost, and the new attempt starts fresh. If the dead worker's build somehow finishes late, its result is ignored.
  - An email that was mid-send when the worker died is never sent again (it might have gone). One that never reached the mail server is retried in the next window.
  - Daily jobs that were missed (reports, reminders) run at their next scheduled time. A customer gets one reminder, not a pile, however long the worker was down.
- **If Claude is down or overloaded:** each call is retried twice by Anthropic's client, then the task backs off and retries (up to its attempts) before you get one alert. Nothing is lost: the project waits where it was. When Claude is back, open the project and press **Try again** under "Stopped work". Only you can do this.
- **If the mail server is down:** customer emails wait in the outbox and retry with growing gaps; after 6 failed tries you get an alert. Outreach waits for the next sending window.

## 5. Updating the system

1. Make changes on this PC (with Claude Code) and run `pnpm lint; pnpm typecheck; pnpm test; pnpm build`. The tests need the local database (`pnpm db:local`) and take a few minutes, because QA runs a real browser.
2. For a schema change, edit `packages/db/src/schema.ts`, run `pnpm db:generate`, and commit the new file in `packages/db/migrations/`. Migrations must only add things (new tables, new columns with defaults): the old version keeps running against the new database until the deploy finishes.
3. Push to `main`. CI checks the change and Railway deploys it. The worker runs the migrations first; if they fail, nothing changes.
4. Watch the dashboard's System page until each service shows the new version, then check Sentry for new errors over the next hour.
5. If it's wrong, roll back in Railway (section 4). A rolled-back worker can run against a newer database, because migrations only add.

Deploying while a build is running is safe: the worker finishes in-flight jobs for up to 30 seconds, and anything longer is picked up again after the restart, as above.

## 6. Secrets

- Secrets live only in Railway variables and your password manager. **Never in git.** `.env` is git-ignored, and a lint rule rejects hardcoded API keys.
- To rotate a secret: change it in Railway; the service restarts with the new value.

## 7. Business rules and safety nets (M1)

- **Changing a rule** (threshold, discount floor, approval expiry, AI cap, exchange rate): until the dashboard Settings page exists (M7), edit the `policy_settings` table with Railway's database query tab, e.g.

  ```sql
  update policy_settings set value = '150000', updated_at = now() where key = 'approval_threshold_pence';
  ```

  The application and the database trigger both read the new value straight away.
- **Pausing an agent:** `update agent_config set enabled = false, paused_reason = 'owner' where agent = 'sales';`. An agent that hits its daily spend cap pauses itself and opens an escalation.
- **Escalations** (`escalations` table, status `open`) are the things waiting for you: dead-lettered tasks, failed deliveries, stuck projects, paused agents. While one is open, it is never raised a second time.
- **Lapsed approvals:** requests over £1,000 that you don't answer within 72 hours lapse as "not pursued". They are never auto-approved.
- **The audit log is permanent.** The database refuses any edit or deletion.

## 8. Website standards (M2)

- **Checking a built site:**

  ```powershell
  pnpm qa:check <folder> --context brief-context.json
  ```

  Exit code 0 means it passes the static rules. Add `--json` for machine-readable output.
- **Changing a rule:**
  1. Edit `skills/livearte-website-builds/qa-rubric.json`.
  2. Run `pnpm skill:rules` to regenerate `references/rules.md`.
  3. Run `pnpm test`. The tests fail if the rubric, the checker and the readable rules disagree.
- **Updating blocklists** (rule D7, at each new model generation): edit `blocklists.json`, then run `pnpm qa:calibrate`. All AI fixtures must still fail and all professional fixtures still pass.
- **A false positive on a real client site:** don't weaken the rule. Add a small fixture or mutation test showing the case, fix the check, and confirm calibration still holds.

## 9. Build pipeline (M3)

**What it does:** complete requirements → the Strategist writes the brief → the Builder builds the site in a Managed Agents sandbox → the site is deployed to a Cloudflare Pages preview → QA checks it (static rules, Chromium at 375/768/1280px, then the QA agent's review of copy, provenance and screenshots). A fail sends the findings back to the Builder. The fifth fail, a build the grader never accepts, or a brief rejected three times escalates to you.

**To switch it on (one time):**
1. Anthropic: create an API key in the Console (billing on) and set `ANTHROPIC_API_KEY` on the worker in Railway.
2. Run the following on this PC with the key in `.env`, and copy the two IDs it prints into Railway:

   ```powershell
   pnpm agents:provision
   ```

   The two IDs are `BUILDER_AGENT_ID` and `BUILDER_ENVIRONMENT_ID`.
3. Cloudflare: create an API token with *Cloudflare Pages: Edit*, then set `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` on the worker.

Until each one is set, the matching tasks raise one "missing credential" escalation and retry with backoff. They never pretend to succeed.

**Spending limits (customers pay for the AI; see ARCHITECTURE "Funding rule"):**
- No agent can call Claude until a customer payment has cleared. Before your first sale, the system escalates "AI unfunded" once and waits. Make the first sale yourself from a manual lead.
- A project's agents spend at most 10% of what that customer paid, and never more than £50. All AI spend ever stays under 15% of cleared payments.
- Each Builder session has a hard spending cap, enforced by Anthropic: the tightest of the Builder's daily cap, the funded amount and the project's remaining allowance, at most $30.
- Every model call and session is priced into `agent_runs`, with its project.
- The Anthropic API is prepaid: top up credits from Stripe payouts, never ahead of them.
- To change a share or ceiling, edit `ai_revenue_share_bp`, `ai_seed_pence`, `project_ai_share_bp` or `project_ai_ceiling_pence` in `policy_settings` (a dashboard page arrives in M7).

**Checking a built site yourself:**

```powershell
pnpm qa:check <folder> --context brief-context.json --browser --screenshots shots
```

**Changing the Builder's instructions:** edit `BUILDER_SYSTEM` in `packages/agents/src/builder.ts`, then run `pnpm agents:provision` again and update the two IDs.

## 10. Customers, quotes and payments (M4)

**The journey, with no AI until money has cleared:**
1. You add a customer you found yourself (`registerManualLead`) and quote a package from the price book (`quotePackage`). Prices come only from the price book: Sketch £395, Portrait £950 and Masterpiece £1,850, each with a 50% deposit. Edit them in the `price_book` table.
2. Up to £1,000, the quote is emailed straight away. Over £1,000, or two quotes for one customer that add up to more, it waits in the **Approval Centre** (`/approvals` on the dashboard) and your phone gets a Telegram alert. Nothing reaches the customer until you approve. Undecided requests lapse after their expiry, and the customer gets a polite email. Nothing is ever approved by default.
3. The quote email holds a private portal link (valid for 30 days; only a hash is stored). The customer accepts the quote and your terms, typing their name, and pays the deposit through Stripe Checkout. We never see card details.
4. Stripe's signed webhook is the only thing that records money. A deposit that matches the quote opens the project, emails the customer the details form, and alerts you. A wrong amount is held as pending and escalated. Refunds and disputes are recorded and escalated. A replayed event changes nothing.
5. The customer fills in their details and uploads photos in the portal. Once nothing is missing, the Strategist starts, paid for by their deposit.

**To switch it on (one time).** Set each variable on the Railway service named:

| What | Where to get it | Variables | Service |
|---|---|---|---|
| Your terms and privacy notice | Done on 13 Dec 2026: `docs/legal/terms-of-business.md` and `docs/legal/privacy-notice.md` (served at `/privacy`), both version 2026-12-13, trading as Vincent Reineke (sole trader, so no "Ltd"). Still recommended: a solicitor's review. After any edit, change the file's `version`: each acceptance records the version the customer agreed to. A `[CONFIRM: …]` marker blocks online acceptance again. | — | — |
| Public addresses | Generate a domain for the api service in Railway (Settings → Networking) | `PUBLIC_URL` on api, and the same value as `PUBLIC_PORTAL_URL` on the worker | api, worker |
| Stripe | dashboard.stripe.com → Developers → API keys. Start with the test key (`sk_test_…`). Then Developers → Webhooks → add endpoint `https://<api domain>/webhooks/stripe` with events `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `charge.refunded` and `charge.dispute.created`, and copy its signing secret | `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | api |
| Photo storage | Cloudflare dashboard → R2 → create a private bucket, then *Manage R2 API tokens* → create a token with Object Read & Write on that bucket | `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | api |
| Email | Sent through the Gmail API over HTTPS, because Railway blocks outgoing SMTP (ports 25, 465, 587) on its Trial and Hobby plans, so an app password can't connect. Once, signed in as livearte.net@gmail.com: in console.cloud.google.com create a project, enable the **Gmail API**, set up the OAuth consent screen (External, then **Publish app** so the token doesn't expire after 7 days; Google's "unverified app" warning is expected for your own account), and create an **OAuth client ID** of type *Desktop app*. Then, on your own computer, run `pnpm gmail:authorize` (where Windows blocks pnpm: `node node_modules/tsx/dist/cli.mjs packages/integrations/src/gmail-authorize.ts`). It asks for the client ID and secret, opens Google's consent page (send-only access), and copies the refresh token to your clipboard. If sending ever fails with "Gmail access has expired", run it again. | `GMAIL_USER`, `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN` | worker, dashboard |
| Phone alerts | In Telegram, message @BotFather → `/newbot` for the token. Send your new bot a message, then open `https://api.telegram.org/bot<token>/getUpdates` and copy `chat.id` | `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | worker |

Stripe, R2, Gmail and Telegram are free to set up. Stripe takes its standard fee per card payment (from the payment itself), and R2 is free up to 10 GB.

Until each one is set, nothing pretends to work. A missing Stripe key shows the customer "online payment isn't available right now; your acceptance is saved" and escalates. Missing R2 settings ask the customer to email files instead, and escalate. Missing Gmail or Telegram settings leave those messages waiting in the outbox, and the worker raises one escalation on start.

**Trying it locally:** start the local database, add two simulated customers (it refuses anything but a local database), then open the printed portal links with `pnpm dev:api` running:

```powershell
pnpm db:local
```

```powershell
pnpm exec tsx --env-file=.env scripts/demo-customer.ts
```

## 11. Review, go-live and aftercare (M5)

**The journey after the build passes QA:**
1. The customer gets an email with the preview link, and their portal page shows it with **Approve** and **Request changes**. Each list of changes is one revision round. The allowance is copied from the package when the project opens (Sketch 1, Portrait 2, Masterpiece 4), so later price book edits never change a deal already made.
2. A change request goes to the Builder with the last approved source, so it edits the site rather than starting again. The customer's words are treated as a request, not as instructions: anything outside the brief (new pages or features, invented facts) is declined and listed, and you get an alert to quote a variation.
3. Past the allowance nothing is built. The request is saved, the customer is told a short quote follows, and the Approval Centre shows **Allow one more round** next to the alert, for goodwill or once a variation is paid.
4. Approval asks for the balance (Stripe Checkout, same webhook as the deposit). The site can't go live until a balance matching the quote has cleared: the project workflow refuses it otherwise. A wrong amount is held and escalated.
5. The balance triggers publishing: the exact build the customer approved is taken from storage and deployed to the project's production address (`<project>.pages.dev`). Monitoring starts, the customer gets the live link with the care plan offer, and any domain is connected.
6. **Domains.** The customer enters their address on their page. If they own it, they get an email with the one DNS record to add (`www` CNAME) and how to forward the bare address; their email is never touched. If they paid the £15 add-on, it's registered at Porkbun after the balance clears, only if it costs no more than the £15 they paid (about $19.48), and only once; then it's put in their name, `www` is pointed at the site and the bare address forwards to `www`. Anything else (taken, too dear, no credit) comes to you as an alert. Every 15 minutes the worker checks Cloudflare until the domain is active, then moves the site and its monitoring to `https://www.<domain>`. If a customer hasn't added their record after 7 days, you're told.
7. **Care plan, £29 a month.** Offered on the live page and email; started through Stripe Checkout and billed monthly by Stripe, which retries failed cards. On the plan, the customer can ask for up to two changes a month; each is built, checked and shown as a preview, and their live site doesn't change until they approve it. They can cancel from their page; it stops at the end of the paid month.
8. **Monitoring.** Every 5 minutes the worker loads each live site. Two failures in a row open a ticket, alert you and tell the customer you're on it; recovery closes the ticket and tells them.
9. **Help requests.** Customers with a live site can send one from their page. The Delivery agent (Claude, paid from that project's allowance) replies to plain questions, turns change requests from care plan customers into a change, and passes anything about money, complaints, cancelling or anything it's unsure of to you. Code checks its answer: a reply that mentions money, a billing or complaint matter, or a change request without the plan always comes to you.

**To switch it on (one time):**

| What | Where to get it | Variables | Service |
|---|---|---|---|
| Stripe events for the balance and care plan | Developers → Webhooks → your endpoint → add `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.paid` and `invoice.payment_failed` to the events already there | — | — |
| Storage for builds | The same R2 bucket and variables as photos, now also needed on the **worker**: it keeps every build so the approved one is published unchanged | `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | worker |
| Porkbun (only for the £15 domain add-on) | porkbun.com: create an account, verify its email and phone, then Account → API Access → create a key. Test first with a sandbox key (starts `pk1_sb_`), which uses fake credit. For live registrations, top up the account credit from customer payments; nothing is bought on credit. | `PORKBUN_API_KEY`, `PORKBUN_SECRET_API_KEY` | api, worker |
| Cloudflare custom domains | The existing Cloudflare API token needs **Pages: Edit** (it already has it if previews deploy) | `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` | worker |
| Builder instructions | The Builder's stored instructions changed (start from the last source, customer files, declined requests). Re-run the provisioning step from section 9 and update `BUILDER_AGENT_ID`. Until then the same instructions are sent with each session, so builds still work. | `BUILDER_AGENT_ID` | worker |

Until each one is set, nothing pretends to work: a missing Porkbun key leaves the domain waiting with an alert to you; missing R2 settings stop a build before any money is spent.

**Trying it locally:** `scripts/demo-customer.ts` now also adds "Poole Joinery (demo)", whose first build has passed QA, so you can see the review page, send changes and approve.

## 12. Finding customers (M6)

**What runs, and when (UK time):**

| When | Job | What it does | Costs |
|---|---|---|---|
| 07:00 daily | `prospecting.discover` | Searches Google Maps for your sectors (trades: plumbers, electricians, builders and so on; retail: florists, salons, boutiques and so on) within 30 miles of Bournemouth, up to 20 new businesses a day. Keeps only the listing's id and website. Skips anyone already known, anyone who opted out, closed businesses and anything out of area. | Free within Google's 1,000 searches a month; capped at 900 |
| as found | `bd.research` | Visits the homepage and contact page once (robots.txt respected), runs Google's PageSpeed test, looks up the company number on Companies House, scores 0–100 and decides: **email** (active Ltd/LLP/PLC with an address on their own domain), **letter** (everyone else with a postal address) or **none**. Plain code, no AI. | £0 |
| 08:00 daily | `outreach.plan` | Asks the Sales agent for up to 10 drafts a day (best scores first), schedules follow-ups at +5 and +7 days, closes prospects after +10 days, and pauses selling if bounces pass 5%. | Sales agent, paid from the selling pot |
| 09:30 and 13:30 weekdays | `outreach.send` | Live mode only: sends queued emails within the day's cap and posts letters within the monthly letter budget. Every message is re-checked against the opt-out list just before it goes. | Letters about £1 each, from the selling pot |
| every 5 minutes | `outreach.inbox` | Reads the outreach mailbox: bounces and "stop" replies suppress at once; other replies are sorted by the Sales agent. Anything interested or a question goes to the Sales agent to answer (M7, §13); anything only a person should answer comes to you. | Small, from the selling pot |

**The Sales agent** writes as you, "Vincent", and never mentions AI (your decision, 14 Dec 2026). It sees only our fixed-wording audit findings and the approved claims, never the prospect's page text, so text planted on a website can't steer it. Code then checks every draft: no number, price, link or email address that isn't in our facts, no reviews, awards, discounts, "free", urgency, fake "Re:" or pretend earlier contact, the right length, and none of the banned words from the website standard. A failing draft gets one rewrite with the reasons; if that fails too, it's blocked and shown to you with why. Your signature, trading address, where we found them, the stop link and the privacy link are added by code.

**The selling pot.** 5% of every cleared customer payment (`sales_pot_share_bp`, default 500) pays for the Sales agent and letters. Before the first sale it's empty, so no drafting happens; finding and researching businesses still runs, because it costs nothing. When the pot is empty you get one alert and selling waits for the next payment.

**Shadow mode first (the M6 exit test).** Outreach starts in shadow mode: drafts appear on **Dashboard → Outreach** and nothing is sent. Mark each one "I'd send this" or "Not good enough" (with a note if you like). **Start live sending** unlocks only when all four are true:
1. at least 14 days since the first draft;
2. at least 20 drafts reviewed;
3. at least 90% of the latest 20 reviewed drafts were good;
4. your ICO registration number is entered on the Outreach page.

Going live starts the mailbox warm-up: 5 emails a day in week 1, 10 in week 2, 15 in week 3, 20 in week 4, then your cap (25 by default; changeable on the Outreach page). You can go back to shadow or turn outreach off at any time.

**Opt-outs.** Every email has a `List-Unsubscribe` header (one click in Gmail and Apple Mail) and a link to `/u/<message id>` on the portal; every letter carries an 8-character stop code for `/stop`. Either one cancels anything queued and suppresses the email, website, company number and Maps listing. If someone phones or tells you in person, enter their email or website under "Someone asked you not to contact them" on the Outreach page.

**To switch it on (one time):**

| What | Where to get it | Variables | Service |
|---|---|---|---|
| Google Places and PageSpeed | console.cloud.google.com: create a project, enable **Places API (New)** and **PageSpeed Insights API**, add a billing account (needed even for the free allowance), then APIs & Services → Credentials → Create API key. Restrict the key to those two APIs (enabling Places switches on about 30 other Maps APIs; untick them all on the key). Set a budget alert at £1 that counts usage after the free tier but before trial or promotional credit, so a mistake is noticed even while trial credit would pay. Google's spend caps don't cover Places, and a free-trial account can't change quotas; a trial account is never charged unless you press Upgrade. **If you upgrade, set Places API (New) → Quotas → SearchTextRequest per day to 30 first.** Set up 15 Dec 2026 in project `livearte-prospecting`. | `GOOGLE_PLACES_API_KEY`, and `PAGESPEED_API_KEY` = `${{GOOGLE_PLACES_API_KEY}}` (the same key; without one PageSpeed runs with a low shared quota) | worker |
| Companies House | developer.company-information.service.gov.uk: register, create a **Live** application (its description may contain only letters, spaces, hyphens and apostrophes), add a **REST** key. Free. Paste the key with no trailing space; the code trims it anyway. | `COMPANIES_HOUSE_API_KEY` | worker |
| ICO registration | ico.org.uk/fee: the data protection fee, £52 a year for a sole trader (tier 1, if paid by direct debit). Legally needed before you market to anyone. Enter the number on the Outreach page. | — | — |
| Outreach domain and mailbox (after the first sale) | Buy a separate domain such as `livearte-mail.co.uk` (about £10 a year) so a complaint can never hurt `livearte` email, then add it to Google Workspace (Business Starter, about £7 a month). In the domain's DNS add Google's MX records, SPF (`v=spf1 include:_spf.google.com ~all`), DKIM (Workspace admin → Apps → Gmail → Authenticate email), and DMARC (`v=DMARC1; p=none; rua=mailto:<your address>`). Create the mailbox, turn on 2-step verification, then create an app password. Note: outreach still uses SMTP and IMAP, which Railway blocks on Trial and Hobby; before outreach goes live it needs Railway Pro or the same Gmail API change as customer email. | `OUTREACH_SMTP_USER` (the mailbox address), `OUTREACH_SMTP_PASSWORD` (the app password), optionally `OUTREACH_SMTP_HOST` and `OUTREACH_IMAP_HOST` (defaults smtp.gmail.com and imap.gmail.com) and `OUTREACH_FROM_NAME` (default "Vincent Reineke") | worker |
| Stannp (letters) | stannp.com: create an account, verify it, add credit, then Settings → API → copy the key. Send a test letter first: the account's test mode is free and posts nothing. Then set a monthly letter budget on the Outreach page (it's £0 until you do, so no letters go). | `STANNP_API_KEY` | worker |
| Portal address for links | Already set for M4. The worker now needs it too, for the stop links in emails and letters. | `PUBLIC_PORTAL_URL` | worker |

Until each one is set, nothing pretends to work: a missing key stops that step and raises one alert naming the variable, and the rest carries on.

## 13. Dashboard, sign-in and reports (M7)

**Signing in.** The dashboard has one user: you. There are no passwords.
- **Passkey** (Face ID, fingerprint or device PIN): the normal way in.
- **Email link**: for a new device, or if you lose your passkey. The link goes only to `OWNER_EMAIL`, works once, lasts 15 minutes, and at most five can be sent an hour. It opens a page with a "Sign in" button, so a mail scanner opening the link can't use it up.

First time: open the dashboard, choose **Email me a sign-in link**, open the link, then on **Sign-in** add a passkey for that device. Repeat on each device you use. A sign-in lasts 30 days. **Sign out everywhere** on the Sign-in page ends every session if a phone is lost.

Every page and button re-checks the session against the database. If the database is down, nobody gets in. Passkeys are tied to the dashboard's domain: if `DASHBOARD_ORIGIN` changes, sign in with an email link and add the passkeys again.

**What's where:**

| Page | What it's for |
|---|---|
| Today | The last 24 hours, and at the top what needs you: quotes over £1,000, answers to check, outreach drafts, alerts. |
| Money | Cash in, profit, balances still to come and care plans a month. Also refunds, disputes and held payments, AI cost by agent, and profit per project. Shows the result of the nightly Stripe check. |
| Pipeline | Every business found, by stage. Reply and conversion rates by sector, by opening line and by channel, shown once 10 have been contacted. |
| Projects | Each project's stage, QA result, payments and AI cost. On a project: **Hold for me**, **Resume** to a stage, **Re-run QA**, **Cancel**. Refunds are made in Stripe. |
| Inbox | Conversations with prospects. Check, edit and send the agent's answers. Take a conversation over, write your own answer, or hand it back. |
| Approvals | As before: quotes over £1,000 and alerts. Only you can approve. |
| Agents | What each agent is doing, its spend today and this month, recent errors. **Pause**/**Restart** and its daily cap. |
| Outreach | As in M6. |
| Reports | Unit economics (cost per lead, per customer, average project, care plan retention), weekly insights and the morning reports. |
| Settings | Price book (new quotes only), what the agents may say, running costs, how answers are sent, where to look for customers, the do-not-contact list. The £1,000 approval rule and the AI funding limits are shown but can't be changed here. |
| System | Health of the database, queue and jobs. |

Only you can change rules: prices, claims, agent switches and caps, outreach settings, and approving answers or quotes. This is enforced in the core code, not just the pages, so an agent can't do it even if a message tricks it into trying.

**Answering replies (the agent answers; your decision, 14 Dec 2026).** When a prospect replies, code decides first who answers:
- **You** if they ask whether they're talking to a person or a bot, mention a legal or data protection matter, complain, ask for a call or meeting, or talk about money already paid or a contract.
- **You** once the agent has answered 4 times in one conversation.
- **The Sales agent** otherwise.

The agent answers as Vincent, using only the approved claims and the price book. It never says it's a person and never denies being AI, and it can hand the conversation to you itself. Its answer goes through the same checks as outreach: no number, price, link or address that isn't in our facts or their own message, no discounts or "free". An answer that breaks the rules twice is blocked and handed to you.

Answers start in **"I check every answer first"** mode: each waits on the Inbox for **Send this** (you can edit it first) or **Don't send; I'll answer**. In **"Let the agent send answers"** mode (Settings) they go automatically, weekdays 08:00–18:00 UK, at least 15 minutes after their message. Everything is re-checked just before sending: opted out, suppressed, or taken over by you means it doesn't go.

If the agent offered a package and they want it, the quote is sent once the answer goes, with the same £1,000 rule as every other quote. Your own answers go straight out, threaded under their email, with your signature and the opt-out footer.

**Reports (to Telegram):**

| When | Job | What |
|---|---|---|
| 07:30 daily | `report.daily` | Yesterday in numbers, what needs you, money this month. Sent once a day even if the job runs twice. |
| 07:35 Mondays | `report.weekly` | Last week: best sectors, opening lines and channels, offers, cost per customer. Plain code, no AI. |
| 03:00 daily | `report.reconcile` | Compares the last 7 days of Stripe payments with ours. Any payment missing on either side, a different amount or status: you get an alert and it shows on Money. |
| every 5 minutes | `outreach.replies` | Sends answers that are due. |

**To switch it on:**

| What | Variables | Service |
|---|---|---|
| Dashboard address (passkeys are bound to it) | `DASHBOARD_ORIGIN` = `https://<dashboard-domain>` | dashboard |
| Where sign-in links go | `OWNER_EMAIL` | dashboard |
| Sending sign-in links (the same Gmail API settings as M4) | `GMAIL_USER`, `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN` | dashboard |
| Links in the Telegram reports | `PUBLIC_DASHBOARD_URL` = the same address | worker |
| Stripe check (already set for M4) | `STRIPE_SECRET_KEY` | worker |

Remove `DASHBOARD_USER` and `DASHBOARD_PASSWORD` from the dashboard service: they're no longer used. Add your running costs (Railway, Workspace, domains, the ICO fee as £4.33 a month) in Settings so profit is real.

## 14. The test run and going live (M8)

The go-live checklist is `docs/GO-LIVE.md`. It lists what's tested, the accounts to set up, the 48-hour test run and its pass criteria, and the steps to go live, with a place for your sign-off.

**Test mode.** Until the live Stripe keys go in, the system runs on Stripe's test keys. Test payments are recorded as test payments: they show separately on Money, count as £0 cash, and never fund AI. Once a live key (`sk_live_…`) is set, any test-mode event Stripe sends is ignored.

**The test allowance.** With no real revenue the funding rule would stop every agent, so the test run would prove nothing. Settings → **Test run** lets you allow up to £15 of AI, once. It's shown on the Agents page while it lasts. It works only until the first real payment arrives; after that it's gone for good, the setting can't be changed, and spending in the test period doesn't count against real money. Only you can set it.

**Chasing quiet customers.** At 10:00 every day (`customers.chase`):

| Waiting on the customer for | Reminder emails | You're told | Then |
|---|---|---|---|
| Accepting a quote | day 7 | — | The quote closes on day 30 (terms 3.1) |
| Their details | days 3 and 10 | day 21 | It waits; the terms allow closing after 60 days, which is your call |
| Reviewing their preview | days 5 and 12 | day 30 | After the last round of changes, the site counts as approved on day 14 and the balance is due (terms 5.5). With rounds left it just waits. |
| Paying the balance | days 3 and 10 | day 14 (the watchdog) | — |

Each reminder is sent once per wait. A change to a live site under the care plan is never approved on the customer's behalf.

## 15. Known limits at this stage

- Passkey sign-in has been tested in code (challenges, sessions, expiry, limits) but not yet with a real phone against the deployed domain. The first sign-in on Railway is the proof; the email link always works as a fallback.
- QA runs inside the worker. A separate QA runner service is only worth adding if builds queue behind QA.
- Page speed (P5) is measured in the lab on a throttled phone. Responsiveness to taps (INP) needs real visitors, so it's measured after launch.
- The Builder now receives the customer's photos and logo. A photo-led brief with no usable photos still stops before any money is spent.
- Replies from customers arrive in your Gmail inbox as normal. The system doesn't read them yet: that comes with the CRM agent, which needs revenue to run under the funding rule.
- Domain renewals: the registration date and expiry are recorded, but renewal billing and the reminder email aren't built yet. Porkbun's own renewal settings apply in the meantime, so check them in your Porkbun account before the first anniversary (December 2027 at the earliest).
- The care plan's "30 minutes of changes a month" is enforced as two change requests a month; there's no time tracking.
- A help request outside the portal (a reply to an email) still lands in your Gmail rather than becoming a ticket, until the CRM agent reads email.
- **Outreach (M6)** hasn't run against Google, Companies House, Stannp or a real mailbox: it's tested locally with stand-ins for all of them. Shadow mode is the first real test.
- The agent's answers to prospects have been tested with a scripted model, not yet with real replies. Keep "I check every answer first" on until you've seen enough real ones.
- The Stripe check compares the last 7 days each night; older differences aren't looked for again.
- "Edit the brief" and "reassign to another agent" aren't dashboard actions: hold the project and resume it at the right stage instead.
- We keep the website address from Google Maps listings to avoid contacting a business twice. Google's terms allow keeping only the listing id indefinitely; the website is the business's own public address, but a strict reading could object, so ask your solicitor when they review the legitimate interests assessment.
- Letters aren't screened against the Mailing Preference Service. MPS covers consumers rather than businesses, so this is probably fine for trades and shops, but it isn't checked.
- Stannp's clear zone (the 62 mm left blank at the top of the letter for their address) and its per-letter price came from their documentation and haven't been checked with a real letter. Each letter's cost is read back from Stannp, and anything over £1.50 raises an alert.
- The 12-month retention for prospects who didn't become customers isn't automated yet, like the other retention periods above.
- None of M5 has run against live Stripe, Porkbun or Cloudflare yet: all of it is tested locally with stand-ins for those three services. The first real go-live is the proof.
- The privacy notice promises retention periods (unaccepted quotes 2 years, records 6 years, uploads 12 months after launch). Nothing deletes data automatically yet, so until an automatic clean-up is built, deleting on time is a manual job.
- When Livearte becomes a limited company, update section 1 of the terms and "Who we are" in the privacy notice, the portal footer in `apps/api/src/html.ts`, and both versions.
- The Railway build now installs Chromium (`playwright install --with-deps chromium`). This is unverified on Railway until the first deploy.
- Phase 9 and the chaos tests run locally with stand-ins for the outside services. The 48-hour test run on Railway (`docs/GO-LIVE.md`) is the first time they all meet the real ones.
- If a worker dies during a build, the abandoned Managed Agents session keeps running until it reaches its own limit, and is paid for. The Builder's per-session spending cap still applies.
- Projects waiting on details for more than 60 days aren't closed automatically: you're told on day 21 and decide.

## 16. Our website and self-serve sign-up

The api serves Livearte's own site as well as the portal:

| Address | What it is |
|---|---|
| `/` | The landing page. Visitors type their business name and pick a trade, and a live preview draws a first sketch in three looks (Editorial, Bold, Warm) on a desktop and a phone. The packages and prices come straight from the price book, so they're always the ones quoted. |
| `/start` | The start form: business, trade, name, email, package (or "not sure yet") and an optional message, with Cloudflare Turnstile. |
| `/terms`, `/privacy` | The current terms of business and privacy notice. |

**What happens when someone starts** (`startFromWebsite`, actor `customer:website`):

- **Sketch or Portrait:** a new account (source `website`) and its quote go through the normal pipeline. The quote email goes out at once, and your phone gets a Telegram alert.
- **Masterpiece:** the quote waits in the Approval Centre as usual. The customer gets a holding email saying you'll reply within one working day.
- **Not sure yet:** no quote. The customer gets the same holding email; your alert includes their email and message so you can reply yourself.
- **An email we already deal with:** nothing new is created. They're sent a fresh portal link to what they already have, at most once a day.

The thank-you page is the same in every case, so it never reveals whether an email is already a customer.

**Safety nets:**
- Turnstile on every sign-up. A failed or unreachable check refuses it.
- A hidden field that only bots fill. They get the normal page and nothing is saved.
- Five sign-ups per connection per hour.
- At most 30 new businesses a day. After that the form asks people to email you, and you get one alert.
- Sign-ups never join an existing business's records. Every email a sign-up can trigger tells a reader who never asked that they can ignore it: nothing happens unless the quote is accepted, and it closes by itself after 30 days (one reminder goes on day 7). If someone writes to ask you to remove them, that's a deletion request under UK GDPR: answer it within a month. Sent quotes can't be deleted (the database freezes them), so record the request and handle it by hand. The system doesn't read replies yet (§15).
- Website accounts have no outreach channel, so outreach never contacts them.

**To switch it on (one time):**

| What | Where to get it | Variables | Service |
|---|---|---|---|
| Turnstile | Cloudflare dashboard → Turnstile → *Add widget*. Name it "Livearte start form". Add the hostnames the site is served from (the domain below, and the Railway `…up.railway.app` address while testing). Widget mode *Managed*, no pre-clearance. Copy the site key and the secret key. Free, with no paid add-ons. | `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | api |
| Domain | Buy the name you've chosen (for example livearte.co.uk) from a registrar that sells `.uk`, such as Porkbun; Cloudflare Registrar doesn't sell `.uk`. In Railway → api → Settings → Networking → *Custom domain*, add it, then create the DNS records Railway shows at the registrar. Then set `PUBLIC_URL` (api) and `PUBLIC_PORTAL_URL` (worker) to `https://<domain>`, so emails link to your own address. Update the Stripe webhook address and the Better Stack monitor to the new domain too. | `PUBLIC_URL`, `PUBLIC_PORTAL_URL` | api, worker |
| Old site | Retire livearte.netlify.app: replace it with a page linking to the new domain, or delete it in Netlify. Its enquiry form goes to Netlify, not to this system. | — | — |

**Fonts and privacy.** The site loads its fonts from Google Fonts, so visitors' browsers send Google their IP address; the privacy notice says so. To avoid that, self-host the font files under `apps/api/public/` and drop Google from the security policy.

**Changing the look.** Styles and the preview script are `apps/api/public/site.css` and `site.js`. The page itself is `apps/api/src/site.ts`. The trades and wording in the preview live in `site.js`; trades on the start form come from `WEB_TRADES` in `packages/core/src/commands/inbound.ts`. The mockup that led to it is `docs/mockups/landing-hero.html`.
