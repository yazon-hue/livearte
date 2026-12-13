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
     | `DASHBOARD_USER` = `owner`, `DASHBOARD_PASSWORD` = 24+ random characters, stored in your password manager | — | — | ✓ |

   - **Networking:** generate a public domain for `api` and for `dashboard`. The worker needs no public domain.
3. **Sentry** (free). Create a Node.js project and copy its DSN into `SENTRY_DSN`.
4. **Better Stack** (free):
   - Create a **Heartbeat** monitor with a 1-minute period and 2-minute grace. Copy its URL into `HEARTBEAT_URL_WORKER`.
   - Create **Uptime** monitors for `https://<api-domain>/ready` and `https://<dashboard-domain>/api/health`.
   - Install the Better Stack app on your phone and turn on alerts.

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
| Better Stack | Phone alert if the worker stops reporting for more than 3 minutes, or if the api or dashboard is down |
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

## 5. Updating the system

1. Make changes on this PC (with Claude Code) and run `pnpm lint; pnpm typecheck; pnpm test; pnpm build`.
2. For a schema change, edit `packages/db/src/schema.ts`, run `pnpm db:generate`, and commit the new file in `packages/db/migrations/`.
3. Push to `main`. CI checks the change and Railway deploys it.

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
| Email | On livearte.net@gmail.com, turn on 2-Step Verification, then myaccount.google.com/apppasswords → create an app password | `GMAIL_USER`, `GMAIL_APP_PASSWORD` | worker |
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

## 11. Known limits at this stage

- Until M7, the dashboard uses a single password (HTTP Basic over HTTPS). M7 replaces it with passkey sign-in.
- QA runs inside the worker. A separate QA runner service is only worth adding if builds queue behind QA.
- Page speed (P5) is measured in the lab on a throttled phone. Responsiveness to taps (INP) needs real visitors, so it's measured after launch.
- Customers can now upload photos (checked by their contents and stored privately in R2), but the Builder can't read them yet. Until it can, a photo-led brief is escalated to you before any build money is spent, and type-led briefs build normally.
- Replies from customers arrive in your Gmail inbox as normal. The system doesn't read them yet: that comes with the CRM agent, which needs revenue to run under the funding rule.
- The balance payment (before go-live) uses the same Checkout and webhook code, but nothing requests it yet. That arrives with launch in M5.
- The privacy notice promises retention periods (unaccepted quotes 2 years, records 6 years, uploads 12 months after launch). Nothing deletes data automatically yet, so until an automatic clean-up is built, deleting on time is a manual job.
- When Livearte becomes a limited company, update section 1 of the terms and "Who we are" in the privacy notice, the portal footer in `apps/api/src/html.ts`, and both versions.
- The Railway build now installs Chromium (`playwright install --with-deps chromium`). This is unverified on Railway until the first deploy.
