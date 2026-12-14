# Livearte — Architecture & Implementation Roadmap

Status: **approved 13 Dec 2026** · Living document: update it with every milestone.

### Milestone log

| Milestone | State | Notes |
|---|---|---|
| M0 Foundations | **Code complete, verified locally; not yet deployed** | Monorepo (pnpm), `api`, `worker` (pg-boss), `dashboard` (Next.js, temporary password gate), shared config and DB packages, first migration, CI workflow, Railway config-as-code, runbook. 15 tests pass, including real-Postgres integration tests; a crash and restart test was run by hand. Deployment waits on GitHub and Railway accounts (see `docs/RUNBOOK.md` §1). The QA runner service moves to M3, when it has real checks to run. |
| M1 Core domain + orchestrator | **Code complete, verified locally; not yet deployed** | See "M1 as built" below. 81 tests pass; policy code has 100% branch coverage, and CI enforces it. |
| Research for M2 | Done | `reports/Professional vs AI website design.md`: about 107 testable rules, each marked sourced or inferred |
| M2 Design standards + skill | **Approved by the owner 13 Dec 2026, all eight judgement calls as proposed** | See "M2 as built" below and `docs/M2-SIGNOFF.md`. 82 QA tests pass. The rubric fails all 5 AI-default reference pages and passes all 5 professional ones. |
| M4 Customer comms + commerce | **Code complete and tested locally; not yet run against live Stripe, R2, Gmail or Telegram** | Price book (your three packages, 50% deposit) and manual lead → package quote with no AI, through the £1,000 gate. Customer portal on the api service: private hashed links, quote and terms acceptance (blocked while the terms have `[CONFIRM]` gaps), Stripe Checkout deposits, a signature-checked webhook that holds wrong amounts and escalates refunds and disputes, and a requirements form with photo uploads to private R2 (files checked by their contents). Gmail (free) for outbound email, Telegram alerts, and the Approval Centre with alerts on the dashboard. Departure from the plan: Gmail instead of Postmark (Postmark won't send from a Gmail address). Not built yet: reading inbound email and the CRM agent (needs revenue under the funding rule), the balance payment request (M5), and passing photos to the Builder. Setup: RUNBOOK section 10. |
| M5 Delivery + aftercare | **Code complete and tested locally; not yet run against live Stripe, Porkbun or Cloudflare** | Client review on the portal with revision rounds fixed per package (Sketch 1, Portrait 2, Masterpiece 4; owner decision 14 Dec 2026), changes built from the last approved source, out-of-scope requests declined and flagged, an owner "one more round" button. Balance via Stripe Checkout, publishing the exact approved build from R2 to production, go-live refused by the project workflow until the balance clears. Domains: customer-owned (one CNAME, their DNS untouched) or a £15 add-on bought at Porkbun in their name, only after the balance and only within what they paid. £29/month care plan on Stripe Billing with two changes a month, uptime checks every 5 minutes with tickets, and a Delivery agent answering help requests with money and complaints always routed to the owner. Builder now receives customer photos. Not built: domain renewal billing and reminders, reading inbound email. Setup: RUNBOOK section 11. |
| M6 Lead generation + outreach | **Code complete and tested locally; not yet run against Google, Companies House, Stannp or a real mailbox. Shadow mode is the exit test** | Daily Google Maps discovery (trades and retail within 30 miles of Bournemouth, listing id and website only), one robots-respecting visit per site, PageSpeed, Companies House, a 0–100 score and a PECR channel decision in code: email only to active companies at their own-domain address, letters to sole traders and partnerships, dedupe by listing, website and company number. Sales agent writes as Vincent from fixed audit findings and approved claims only, then a code checker blocks invented numbers, links, offers, urgency and banned words (an injected instruction on a prospect's site can't get through). Shadow mode, owner review on the dashboard, a code-enforced readiness gate (14 days, 20 reviews, 90% good, ICO number), warm-up 5→25 a day, two follow-ups, bounce brake, one-click and stop-code opt-outs, inbox reading with replies routed to the owner (from M7, answered by the Sales agent), Stannp letters within a monthly budget. Paid from a selling pot of 5% of cleared revenue. Setup: RUNBOOK section 12. |
| M7 Dashboard + reporting | **Code complete and tested locally; not yet deployed or signed in to with a real passkey** | Passkey and email-link sign-in for the owner only (sessions in the database, checked on every request and action; Basic auth removed). Pages: Today, Money (with the nightly Stripe check), Pipeline, Projects (hold, resume, re-run QA, cancel), Inbox, Agents (pause, caps), Reports (unit economics, weekly insights, morning reports), Settings (price book, claims, running costs, reply mode, targeting, do-not-contact list), System. Owner-only rule changes enforced in core (`assertOwner`). The Sales agent answers replies from approved claims and the price book, with code deciding hand-offs to the owner and checking every answer; review mode first. Daily Telegram report 07:30, weekly insights Mondays, Stripe reconciliation 03:00. Exit test: numbers checked against hand-computed records and a stub Stripe ledger. Setup: RUNBOOK section 13. |
| M8 Full simulation + go-live | **Code complete and tested locally; the 48-hour run on Railway and your sign-off are still to do** | Phase 9 as one continuous test through the real worker, API and QA: a plumber found on Google Maps ends up live on a care plan, on test-mode money. Chaos tests: the worker killed mid-build (the half-done build is closed and a late result ignored), Claude overloaded (backoff, one alert, an owner-only **Try again**), the mail server down (outreach retried only when it provably never left), quiet customers (reminders, owner alerts, quotes closing at 30 days, deemed approval 14 days after the final round per terms 5.5). Test mode: payments record whether they were live; test money never funds AI and is ignored once live keys are in. A one-off £15 test allowance, owner-set, ends for good with the first real payment (owner decision 14 Dec 2026). Plan: one Railway project runs 48 hours in test mode, then the live keys go in. Checklist and sign-off: `docs/GO-LIVE.md`; runbook §4, §5, §14. |
| M3 Build pipeline | **Code complete and tested locally; not yet run against Claude or Cloudflare** | See "M3 as built" below. Its exit test (3 real sites, your "agency quality" rating, first real token costs) needs an Anthropic API key and a Cloudflare account (RUNBOOK §9). |

### M3 as built

| Piece | Where | Notes |
|---|---|---|
| Delivery records | migration `0003_delivery`, `packages/core/src/commands/delivery.ts` | Requirements (versioned), assets, briefs, builds, QA runs and findings. Each command validates its input and queues the next agent's task. The QA verdict is recalculated from the findings, never taken from an agent. |
| Requirements and brief checks | `packages/core/src/delivery/` | The requirements check (D6) blocks design until the brief inputs are complete. A brief is rejected if a claim doesn't trace to the requirements (C11), it uses a default font or vague CTA, its primary colour has no brand source, or an H1 names no area. |
| Browser QA | `packages/qa/src/browser/` | Chromium via Playwright and axe-core at 375, 768 and 1280px. Covers 24 rules: contrast, non-text contrast, touch targets, typography, hierarchy, navigation, sticky header and bar, first-screen content, hidden-until-animated content, form errors, focus and hover states, colour proportion, lab LCP/CLS, console errors, broken links and serious axe violations. 24 seeded defects are each caught by the right rule; clean pages pass. |
| Rubric 1.1.0 | `qa-rubric.json` | You approved three new browser rules on 13 Dec 2026: X1 console errors (blocker), X2 broken links or missing files (blocker), X3 serious axe violations (standard). 124 rules; 81 now checked automatically. |
| Claude client | `packages/agents/src/model.ts` | Streams, caches the skill prompt and uses structured output. Server-side refusal fallback is on. Every call is priced into `agent_runs` and stopped by the agent's caps. With no API key it raises a "missing credential" escalation and never fakes a reply. |
| Strategist | `packages/agents/src/strategist.ts` | The model set in `agent_config` (Sonnet 5.5 by default, see D1) at high effort, with the skill as its system prompt. Rejected briefs go back with the exact issues; after 3 rejections it escalates. |
| Builder | `packages/agents/src/builder.ts` | A Managed Agents session (sandbox with npm). It gets the brief, requirements, skill and a bundled static checker. The outcome rubric is graded by Anthropic's grader for up to 5 iterations. A hard per-session spending cap is the tightest of the Builder's daily cap, what customer payments fund and this project's own allowance (see "Funding rule"). Approval prompts are denied, since nobody is watching. It outputs `site.tar.gz`, the source and a hand-off with a provenance table. |
| QA agent | `packages/agents/src/qa-review.ts` | Reviews the screenshots and page text against the 32 review, brief and L10 rules. A fail without evidence or for an unknown rule is discarded. A rule it doesn't judge counts as a fail. |
| Preview hosting | `packages/integrations/src/cloudflare.ts` | `wrangler pages deploy`, one Pages project per client and one preview branch per build attempt. |
| Worker wiring | `apps/worker/src/pipeline.ts` | Brief, build and QA task handlers. An end-to-end test runs the whole loop on a real database with real QA. Only the model, the sandbox and Cloudflare are stood in, and those stand-ins exist only in tests. |

**Departures from the original design:**
- QA runs against the preview URL inside the worker; there is no separate QA runner service yet.
- Source code isn't pushed to GitHub yet; the Builder's `source.tar.gz` is kept in the session's files.
- The Builder can't use customer photos until asset storage arrives in M4. Photo-led briefs escalate before building.

### M2 as built

| Piece | Where | Notes |
|---|---|---|
| The skill | `skills/livearte-website-builds/SKILL.md` | The Builder's authority: workflow, hard gates and how each rule is checked |
| References | `skills/livearte-website-builds/references/` | Copywriting, visual system, conversion and trust, sector requirements. `rules.md` is generated from the rubric (`pnpm skill:rules`), and a test fails if it is stale. |
| Rubric | `skills/livearte-website-builds/qa-rubric.json` | 121 rules: 25 blockers, 96 standard. Each has a method: static 57, browser 22, review 24, process 8, brief 7, agency 3. Pass = zero blockers and at most 5 standard failures per page. |
| Blocklists | `skills/livearte-website-builds/blocklists.json` | Versioned word, pattern, font, palette, label and marker lists, shared by the skill and the checker (rule D7: review each model generation) |
| Templates | `skills/livearte-website-builds/templates/` | DESIGN.md (the design contract), tokens.json (W3C DTCG), structure.md (structure spec), brief-context.json (checker input) |
| Static checker | `packages/qa` | Checks all 57 static rules on built HTML and CSS. CLI: `pnpm qa:check <dir or url> --context brief-context.json`. A rule it can't run (e.g. missing brief data) is reported as skipped, never as passed, and a crashing check counts as a failure. |
| Calibration | `packages/qa/fixtures/{ai,pro}/`, `pnpm qa:calibrate` | Five AI-default pages (2–8 blockers, 16–26 standard failures each) and five professional pages (0 failures each). A mutation suite injects 58 single defects into a passing page and checks each is caught by the right rule. |

**Calibration against real sites.** I ran only the sector-independent rules on six live sites: GOV.UK, Stripe, Linear, Basecamp, Collins and Mailchimp. None of them passed every Livearte rule. That is expected, because the rubric is a house standard for small-business client sites, not a measure of design quality. The hits fell into three groups:
- Deliberate brand choices that would be wrong for a local client: Stripe's purple gradients and bento grid, and Mailchimp's pricing tiers and marquee.
- Real accessibility faults: missing alt text, and focus outlines removed with nothing in their place.
- Four false positives, all fixed: "the best" in ordinary phrases, "©" read as an emoji, GOV.UK's standard "Continue" button, and a font check that misfired when CSS variables couldn't be resolved.

The full rendered-browser calibration (contrast, target sizes, Core Web Vitals) comes with the QA runner in M3.

### M1 as built

| Piece | Where | Notes |
|---|---|---|
| Business schema | `packages/db/src/schema.ts`, migration `0001` | accounts, contacts, suppression list, engagements, quotes and lines, approval requests, payments, projects, tasks and task events, outbox, audit log, agent config, agent runs, escalations, policy settings |
| Database guards | migration `0002_guards.sql` | Quotes can't become sent or accepted, and projects can't enter `building`, unless the engagement is ≤ £1,000 with no deep discount or is covered by an owner approval for at least its value. Building also needs a cleared deposit. Quotes must be created as drafts, and a quote's lines are frozen once it leaves draft. The audit log rejects UPDATE, DELETE and TRUNCATE. |
| Policy engine | `packages/core/src/policy/` | Engagement value (monthly lines count ×12; drafts count, so splitting doesn't help), the commit gate, the autonomy table, AI pricing and caps, and normalisation for dedupe, suppression and PECR checks |
| State machines | `packages/core/src/machines.ts` | prospect, quote, engagement and project; state SLAs; at most 4 QA loops before escalation |
| Commands | `packages/core/src/commands/` | Account upsert with dedupe; suppression; engagement grouping (12-month window); quotes (`requestSendQuote` is the only way to send one); owner approvals with optional counter-ceiling; approval expiry; payments (idempotent on provider reference); project transitions |
| Operations | `packages/core/src/ops/` | Tasks: SKIP LOCKED claims, leases, backoff, dead-letter that escalates to you. Outbox: exactly-once delivery with crash recovery. Escalations are deduplicated while open. The audit log, agent spend caps that pause the agent, and the watchdog. |
| Worker wiring | `apps/worker/src` | Seeds agent config at startup. Schedules the outbox every minute and the watchdog every 5 minutes, and runs a dispatcher with lease renewal. The handler registries are empty until agents and integrations arrive (M3/M4): pending outbox items wait visibly rather than being marked sent. |

**Departures from the original design:**
- The agent queue is our own `tasks` table rather than pg-boss jobs, because the dashboard needs per-entity task history. pg-boss now only drives the schedules.
- Discounts deeper than the floor (10%) now also need approval at database level, not only in code.

---

## 0. Starting point (what exists today)

| Item | State |
|---|---|
| Code repository | None. Greenfield. This folder is the new repo root. |
| `livearte website builds` skill | Built in M2 (`skills/livearte-website-builds/`) from the Phase 1.2 research. It is the build agent's authority and the QA rubric's source. |
| Accounts you have | Business email domain; hosting for client sites (provider TBC — decision D3). |
| Accounts still needed | Anthropic API (Console), Stripe, Railway, GitHub, Postmark, Google Cloud (Places API), Sentry, Companies House API key (free). |
| Local tooling | Node 26, Python 3.15. **Git is not installed**: needed before M0. |

Nothing to reuse, so nothing gets rebuilt. Everything below is new.

---

## 1. Design principles

1. **Agents think; the system decides.** Agents never change business state directly. They call typed *commands* (`createQuote`, `sendMessage`, `markQaPassed`…) that validate inputs, check policy and write to Postgres. Money, thresholds, suppression and send limits are enforced in code and database constraints, never only in prompts.
2. **Memory lives in records, not chats.** Every agent run starts fresh from the structured records it needs: account, conversation history, brief, QA findings. No agent depends on remembering an earlier conversation.
3. **A state machine drives the workflow.** Each lead, engagement and project has an explicit status. The orchestrator reads the status and decides the next task and its owner. Agents don't hand work to each other directly. They finish a task, and the state machine routes the next one.
4. **Every external action is idempotent and logged.** Emails, payments and deploys go through an outbox with idempotency keys, so a crash or retry can never double-send.
5. **Run on events, wake on schedules.** Webhooks (inbound email, Stripe, deploys) and timed jobs trigger work. Nothing loops waiting for work, so idle time costs nothing.
6. **Treat everything read from outside as untrusted.** Prospect websites, inbound emails and customer uploads are data, never instructions. This is the main defence against prompt injection.

---

## 2. System overview

```
                         ┌──────────────────────────── Railway (always on) ───────────────────────────┐
  Webhooks ──────────────►  api (Fastify)          dashboard (Next.js, owner-only)                        │
  Postmark inbound        │   /webhooks/*  ──┐        │  reads/writes via commands                         │
  Stripe events           │                  ▼        ▼                                                    │
  Cloudflare deploys      │            ┌───────────────────────┐                                           │
                          │            │  core (domain layer)  │  commands · state machines · POLICY ENGINE │
                          │            └──────────┬────────────┘                                           │
                          │                       │                                                        │
                          │   ┌───────────────────▼────────────────┐      ┌──────────────────────────────┐ │
  Cron (pg-boss schedules)►   │ orchestrator / worker              │◄────►│ PostgreSQL (single source of │ │
                          │   │  job queue (pg-boss), leases,      │      │ truth: records, tasks, audit) │ │
                          │   │  retries, watchdog, outbox sender  │      └──────────────────────────────┘ │
                          │   └───┬───────────────┬────────────────┘                                       │
                          │       │               │                                                        │
                          │       ▼               ▼                                                        │
                          │  agent runtime     qa-runner (Playwright + axe + Lighthouse, headless Chromium) │
                          └───────┼───────────────────────────────────────────────────────────────────────┘
                                  │
            ┌─────────────────────┼───────────────────────────────┐
            ▼                     ▼                               ▼
   Claude Messages API     Claude Managed Agents           External integrations
   (BD, Sales, CRM,        (Website Builder sessions:      Postmark · Gmail API · Stripe · Google Places ·
    Strategist, QA review,  container with bash/files,     Companies House · GitHub · Cloudflare Pages ·
    Delivery)               pushes to GitHub)              PageSpeed Insights · Sentry · Better Stack · Telegram
```

### Codebase layout (TypeScript monorepo, pnpm workspaces)

| Package | Responsibility (maps to the spec's six separations) |
|---|---|
| `packages/agents` | **Agent intelligence:** system prompts, tool definitions, model routing, output schemas |
| `packages/core` | **Business logic:** commands, state machines, policy engine, pricing maths, claim registry |
| `packages/db` | **Persistent data:** Drizzle schema, migrations, row-level role checks |
| `apps/worker` | **Task execution:** pg-boss queue, schedules, leases, retries, watchdog, outbox |
| `packages/integrations` | **External integrations:** one adapter per service, each behind an interface with a recorded-fixture test double for CI only |
| `apps/dashboard` | **Dashboard interface:** Next.js, server-side only access to `core`; no secrets in the browser |
| `apps/api` | Webhook receiver (signature-verified) and the customer portal (quote acceptance, asset upload) |
| `skills/livearte-website-builds/` | The design skill and QA rubric, versioned in git |

**Why TypeScript:** one language across the dashboard, worker, agents and the websites themselves. The Anthropic, Stripe, Postmark and Playwright SDKs are all first-class in TypeScript.

---

## 3. The seven agents

Each agent is a configuration with: **role prompt, tool allow-list (permissions), model, effort, per-run token budget, daily spend cap and an on/off switch** (stored in `agent_config` and editable from the dashboard). Adding an eighth agent means adding one config, its tools and the states it owns. The orchestrator doesn't change.

| # | Agent | Triggered by | Reads | Allowed commands (tools) | Runtime |
|---|---|---|---|---|---|
| 1 | **Business Development** | Daily 07:00 discovery job; per-prospect research tasks | Places/Companies House results, audit scores, past outcomes by industry | `searchPlaces`, `fetchSiteAudit`, `lookupCompany`, `upsertProspect`, `scoreProspect`, `disqualifyProspect` | Messages API + tool runner |
| 2 | **Sales & Outreach** | Prospect reaches `qualified`; inbound reply classified as sales; follow-up timers | Prospect dossier, audit, claim registry, price book, conversation | `draftOutreach`, `queueEmail` (policy-gated), `classifyReply`, `createQuoteDraft`, `proposeDiscount` (within floor), `requestHumanHelp` | Messages API |
| 3 | **CRM** | Quote accepted and deposit paid; any customer email on an active engagement | Account, requirements checklist, asset inventory, project status | `sendCustomerMessage`, `updateRequirements`, `requestAssets`, `logRevisionRequest`, `escalate` | Messages API |
| 4 | **Website Strategist** | Requirements marked complete | Requirements, assets, existing site, competitors (web search), design skill | `webSearch`/`webFetch` (server tools), `saveBrief` (schema-validated) | Messages API, high effort |
| 5 | **Website Builder** | Brief approved by the policy check; QA failure with findings | Brief, skill, assets, QA findings | Container bash/files, `git push` to the client repo, `requestPreviewDeploy` | **Managed Agents** session (sandbox with Node, Astro, image tools), with an *outcome* rubric taken from the skill |
| 6 | **QA** | Preview deploy succeeded | Preview URL, brief, rubric | `runAutomatedChecks` (qa-runner), `captureScreenshots`, `recordFindings`, `markQaPassed`/`markQaFailed` | qa-runner (deterministic) + Messages API vision review |
| 7 | **Delivery & Aftercare** | QA passed; revision window; monitoring alerts; 30/90-day check-ins | Project, deploy, monitoring, subscription | `sendCustomerMessage`, `scheduleGoLive`, `connectDomain` (policy-gated), `offerMaintenancePlan`, `openSupportTicket` | Messages API |

### How agents communicate (blackboard + state machine)

- **No agent-to-agent chat.** Each run ends with a mandatory `completeTask({outcome, outputs, missingInfo, nextSuggested})` call. The command writes outputs to records. The state machine then decides the next task from the new state, not from the agent's suggestion.
- **Handoffs are records.** The Strategist's output is a `briefs` row (JSON schema: pages, sections, voice, palette rationale, type pairing, imagery plan, CTAs, integrations). The Builder reads the brief. QA reads the brief and writes `qa_findings` rows with severity, selector, screenshot and expected vs actual. The Builder's next task reads those findings.
- **Missing information is a state, not a stall.** `missingInfo` puts the project in `awaiting_customer`, and the CRM agent automatically asks the customer for exactly what's missing. Reminder timers run at day 3 and day 7, then the project goes to `dormant` with a dashboard flag.

### Workflow state machines (abridged)

```
Prospect:  discovered → researched → qualified ─┬─► contacted → follow_up_1 → follow_up_2 → closed_no_reply
                         └► disqualified        └─► replied → interested → quote_draft
                                                         └► opted_out (→ suppression, terminal)

Engagement: quote_draft → [POLICY GATE] ─┬─► quote_sent → accepted → deposit_pending → deposit_paid → active → complete
                                         └─► awaiting_owner_approval ─► approved → quote_sent
                                                                     └► rejected → closed

Project:   requirements → brief → building → preview → qa ─┬─► qa_failed → building   (max 4 loops, then escalate)
                                                           └─► qa_passed → client_review → revisions → final_qa
                                                               → final_payment → live → aftercare
```

---

## 4. Running 24/7 without Claude Code

**Runtime:** Railway runs four always-on services: `api`, `worker`, `qa-runner` and `dashboard`, plus managed Postgres. Railway restarts crashed services automatically. Deploys come from GitHub `main`. Your PC and Claude Code are only needed to change the code.

| What runs | Trigger | Schedule / event |
|---|---|---|
| Prospect discovery batch | cron | Daily 07:00 UK |
| Outreach sends | cron | Weekdays 09:30 and 13:30 UK, capped per mailbox per day |
| Follow-ups | cron | Daily, for prospects whose timers are due |
| Inbound email | Postmark webhook | Immediate. A 15-minute sweep catches anything missed. |
| Payment events | Stripe webhook | Immediate (deposit paid, invoice failed, dispute) |
| Build → preview → QA | events | Chained by state transitions |
| Watchdog | cron | Every 5 min: reclaims expired task leases and flags entities past their state SLA |
| Client-site monitoring | Better Stack | 3-minute uptime checks. A weekly Lighthouse re-run runs in the worker. |
| Metrics rollup and daily report | cron | 18:00 UK, by email and on the dashboard |
| Weekly learning review | cron | Monday: conversion by industry, offer and message variant, written to the `insights` table |
| Heartbeat | Better Stack | Each service pings every minute. A missed ping alerts you. |

**Reliability mechanics**
- **Tasks:** stored in Postgres with a status, attempt count, lease expiry and idempotency key. Workers claim them with `SKIP LOCKED`. A crash mid-task lets the lease expire, and the watchdog re-queues it. Retries back off exponentially (1m, 5m, 30m, 2h). After the maximum attempts, the task moves to `dead_letter` and an **escalation** appears on the dashboard and in Telegram.
- **Outbox:** external side effects (emails, Stripe calls, deploys) are written to `outbox` in the same transaction as the state change. A separate sender delivers them with idempotency keys, so nothing is ever sent twice or lost.
- **Duplicates:**
  - Prospects carry unique keys on Google `place_id`, the normalised domain, the E.164 phone number and the Companies House number. Fuzzy matching on name plus postcode catches the rest.
  - A project is unique per engagement.
  - Every outbound email needs a unique `(prospect, sequence_step)` key.
- **Stuck detection:** every state has an SLA, for example `building` taking more than 6h or `qa` more than 1h. Anything that breaches its SLA is retried once, then escalated.
- **Provider outages:** each integration has a circuit breaker. When Claude, Postmark or Stripe are down, tasks stay queued instead of failing, and the daily report shows the backlog.
- **Cost runaway:** each run has a token budget (Managed Agents session budgets for builds) and each agent has a daily £ cap, with a global monthly hard cap. Hitting a cap pauses that agent and notifies you.

---

## 5. Data architecture (PostgreSQL)

Grouped by domain. Every table has `created_at` and `updated_at`. Money is stored in **integer pence**.

| Domain | Tables |
|---|---|
| Accounts & leads | `accounts` (prospect or customer: legal form, company number, place_id, domain, sector, location), `contacts`, `lead_sources`, `site_audits`, `lead_scores`, `suppression_list`, `lawful_basis_records` |
| Conversations | `conversations`, `messages` (direction, channel, provider id, classification, raw stored separately), `outreach_sequences`, `outreach_steps` |
| Commercial | `price_book` (your packages and add-ons), `engagements` (groups all related work for one customer), `quotes`, `quote_lines`, `approval_requests`, `terms_acceptances`, `invoices`, `payments`, `subscriptions`, `refund_requests` |
| Delivery | `projects`, `requirements`, `assets` (Cloudflare R2 object refs, licence/source), `briefs`, `builds` (repo, commit, preview URL), `qa_runs`, `qa_findings`, `deployments`, `domains`, `monitors`, `support_tickets` |
| Operations | `tasks`, `task_events`, `outbox`, `agent_config`, `agent_runs` (model, tokens in/out/cached, £ cost, duration, outcome), `escalations`, `audit_log` (append-only, no UPDATE/DELETE grants) |
| Truth & learning | `claims` (approved facts agents may state: services, prices, real testimonials, real portfolio items), `insights`, `metrics_daily` |

**Permissions:** each agent runs under a role that grants only its tool allow-list. Commands check the calling agent's role before writing. The database uses separate Postgres roles for the app and the read-only dashboard queries, and `audit_log` is insert-only.

**Retention (UK GDPR):**
- Prospects that never engage are deleted 12 months after last contact. Only their suppression entry is kept, so opt-outs are honoured permanently.
- Customer records are kept for 6 years for accounting.
- Raw inbound email bodies are purged after 24 months.

---

## 6. Financial approval system (£1,000 rule)

Enforced in three layers, so a prompt can't get around it:

1. **Engagement value, not quote value.** Every quote, phase, add-on, change request and first-year recurring fee for the same customer belongs to one `engagement`. A new request from the same account, the same company number or the same domain within 12 months of the last one **joins the existing engagement automatically**. This makes splitting a project impossible by construction.
   `committed_value = Σ one-off lines (all quotes, accepted or proposed) + 12 × monthly recurring + any variation orders`
2. **Policy engine.** `core.policy.assertCanCommit(engagement)` runs inside every binding command: `sendQuote`, `acceptVariation`, `createInvoice`, `startBuild` and `connectDomain`. If `committed_value > £1,000` and there's no approved `approval_request` for that exact value or more, the command refuses. It creates an approval request with the full proposal pack: customer, requirements, scope, quote, estimated AI and infrastructure cost, margin, timeline, and the agent's rationale. It then moves the engagement to `awaiting_owner_approval` and notifies you by Telegram and email.
3. **Database guard.** A trigger blocks any `quotes.status → 'sent'` or `projects.status → 'building'` where the engagement total is over 100,000 pence without a matching approved approval. This holds even if application code has a bug.

**Re-approval:** if the value rises above the approved amount, for example through a change request, the engagement goes back to `awaiting_owner_approval`.

**Other hard limits (all configurable in the dashboard):**

| Action | Autonomous? |
|---|---|
| Discounts | Up to the floor in `price_book` (e.g. 10%). Anything deeper needs approval. |
| Refunds, credit notes, cancelling a paid invoice | **Never.** Always needs approval. |
| Any spend: ads, subscriptions, domains, stock images | **Never**, unless the customer pays first and the item is on an allow-list (the only one so far: a customer's domain, costing no more than the £15 they paid for it). |
| Non-standard terms, guarantees, deadlines under 7 days | Never. Escalates. |
| Starting a build | Only after the deposit clears through a Stripe webhook, never on a promise to pay. |

**Contracts:** agents never sign anything for you. The customer accepts **your** standard terms on the portal before paying the deposit. Each acceptance is recorded with its timestamp, IP address and the terms version.

### Funding rule: customers pay for the AI, not the owner (owner decision, 13 Dec 2026)

Enforced in `core/policy/budget.ts` and `assertAgentMayRun`, which every agent run passes through. These are code rules, not prompts.

| Rule | Default (dashboard setting) |
|---|---|
| All AI spend ever ≤ a share of customer payments that have cleared, plus an owner seed | 15% (`ai_revenue_share_bp`), seed £0 (`ai_seed_pence`) |
| One project's AI spend ≤ a share of what that customer has paid, up to a ceiling | 10% (`project_ai_share_bp`), £50 (`project_ai_ceiling_pence`) |
| Refunded or disputed payments stop counting | — |
| Per-agent daily caps and the monthly cap still apply on top | £300/month |

What this means in practice:
- **Before the first sale, no agent can call Claude.** The first customer must come from a manual lead (a referral, an enquiry, someone you know). You send them a quote and payment link from the dashboard; no AI is involved.
- **The customer's deposit then funds their own build.** A £475 deposit on a £950 site gives that project £47.50 of AI. The Builder's session cap is set so it can't spend more than the project has left. One customer's money can't be spent on another customer's project.
- **Each cleared payment also adds 5% to a shared pot** (the gap between 15% overall and 10% per project). That pot pays for selling: prospecting, outreach and replies, once M6 is built.
- Hitting a funding limit refuses the run and tells you once. It doesn't pause the agent, so work resumes by itself when the next payment clears.

**Cash flow:** the Anthropic API is prepaid. Credits are bought before use, and Stripe pays deposits out to your bank a few days after they clear. Top up Anthropic credits from those payouts.

**Costs that come before the first sale.** These aren't AI costs, so the funding rule can't cover them: no customer money exists yet.

| Item | Cost | How to keep it at £0 until the first sale |
|---|---|---|
| Railway (back end) | ~$5/month on Hobby once the trial credit runs out | Run the system on your PC until the first deposit, then move to Railway |
| ICO data protection fee | £52/year | Legally required once you process personal data for marketing; can wait until outreach starts (M6) |
| Outreach domain and mailbox | ~£10/year + ~£8/month | Only needed for cold email (M6), after the first sales |
| Postmark | Free developer tier (100 emails/month) | Enough for the first customers |
| Cloudflare Pages, Stripe | Free; Stripe takes a fee from each payment | — |

### Domains (built in M5; owner decisions 13 and 14 Dec 2026)

- **Registrar: Porkbun.** Its API can check availability and register domains, including .co.uk (about $4.68 for the first year and $5.66 to renew, checked Dec 2026).
- **Registered in the customer's name.** The customer legally owns their domain, which avoids disputes if they leave.
- **A fixed £15 add-on on the quote.** A domain is bought only after the balance has cleared (the add-on is part of the total), only if it costs no more than the £15 the customer paid, and only once per project. Dearer names come to you. The purchase goes through the policy engine (`evaluateDomainPurchase`).
- **A domain the customer already owns** is connected with one `www` CNAME record they add themselves; we never take over their DNS. Sites are served on `www` because Cloudflare Pages only serves a bare domain whose DNS is on Cloudflare; the bare address forwards to `www`.
- **Renewals** are billed to the customer each year. If they don't pay, the domain is not renewed, and you are told well before it lapses.
- **Needed:** a Porkbun account with API access turned on. Its balance is topped up from customer payments, the same way as the AI credits.

---

## 7. Management dashboard

A Next.js app on Railway, reachable only by you. Sign-in is a passkey plus an email magic link limited to your address. Cloudflare Access in front as a second gate is optional and not set up. All data loads server-side.

| Page | Contents |
|---|---|
| **Today** | Overnight summary: new leads, replies, deals, sites delivered, cash received, AI spend, items needing you (approvals and escalations, always at the top) |
| **Money** | Revenue (month, total), outstanding invoices, MRR from maintenance plans, cost by category (AI, infrastructure, email, APIs), profit by project |
| **Pipeline** | Kanban of prospect stages with counts and conversion rates; filters by industry, area and message variant |
| **Projects** | Each project's stage, agent, deadline, requirements checklist, brief, preview link, QA score history, revisions, deploy status. **Intervene:** hold, resume at a stage, force a QA re-run, cancel. (Editing the brief and reassigning aren't built: hold and resume instead.) |
| **Agents** | Status, current task, last activity, success and failure counts, tokens and £ today/month, error log, **pause/disable toggle**, spend caps |
| **Approval centre** | Proposals over £1,000 with the full pack, plus Approve / Reject / Counter (edit the price). Also lists escalations, each with the agent's summary and one-click actions. |
| **Inbox** | Every conversation with prospects. Check, edit and send the agent's answers; take a conversation over (the agent stops answering it) or hand it back |
| **Reports** | Daily reports archive, weekly insights, unit economics (cost per lead, conversion, average project value, retention) |
| **Settings** | Price book, claims registry, thresholds, send caps, sectors and areas to target, suppression list |

---

## 8. Technology choices (decided)

| Need | Choice | Why this one | Rejected alternatives |
|---|---|---|---|
| Hosting | **Railway** (Pro) | Your pick. Always-on services, managed Postgres and per-second billing; Railway handles restarts and deploys. | Vercel (serverless limits on long jobs), VPS (you'd do the upkeep) |
| Database | **Railway Postgres** with daily backups, plus a nightly `pg_dump` to Cloudflare R2 | One store for records, queue and audit. The off-platform backup protects you if Railway has a problem. | Supabase (extra vendor for no gain here) |
| Queue / scheduling | **pg-boss** (Postgres-backed) | No Redis to run; cron, retries, dead-letter and `SKIP LOCKED` are built in; jobs commit in the same transaction as state changes | BullMQ (needs Redis), Inngest/Trigger.dev (extra vendor and cost; Postgres is enough at this scale) |
| Orchestration | **Own state machine in `core`** (XState-style tables) | The £1,000 gate and permissions must be deterministic code we own. Agent frameworks (LangGraph, CrewAI) add abstraction without enforcing business rules. | LangGraph, CrewAI |
| Agent intelligence | **Claude Messages API** with tool runner for 6 agents; **Claude Managed Agents** for the Builder | Short, controllable runs with typed tools for business agents. The Builder needs a real sandbox (bash, files, npm, git) for 1–3 hour sessions, which Managed Agents hosts and meters. | Claude Agent SDK on Railway (viable fallback if Managed Agents beta limits bite; our own container to secure) |
| Website stack for clients | **Astro + vanilla CSS/GSAP where justified**, static output | Fast (Core Web Vitals), secure (no server to hack), cheap to host, easy for an AI to build and QA | WordPress (maintenance and security burden), Next.js (overkill for brochure sites) |
| Client site hosting | **Cloudflare Pages** (free tier) + GitHub repo per client. Owner decision 13 Dec 2026: every client site is hosted free. | Free with no bandwidth cap, commercial use allowed, one project per client, preview URL per deploy for QA, custom domains via API | Netlify Free (300 credits a month shared by every client site; sites pause when they run out; Netlify expects agencies hosting many clients to pay) |
| Transactional email and replies | **Postmark** | Best deliverability, inbound webhook with full body and attachments in one POST | Resend (inbound webhook sends metadata only) |
| Cold outreach sending | **Google Workspace mailbox on a separate outreach domain** via the Gmail API, about 25 emails per mailbox per day, warmed up | Postmark and Resend forbid cold email in their terms. A separate domain protects your main domain's reputation. | Instantly/Smartlead (spammy reputation and cost) |
| Payments | **Stripe** (Checkout, Invoicing, Billing for maintenance plans) | Webhooks for deposit-cleared, failed and dispute events; UK cards; hosted pages so no card data touches us | GoCardless (add later for Direct Debit plans if wanted) |
| Lead data | **Google Places API (New)** + **Companies House API** (free) + **PageSpeed Insights API** (free) + our own Playwright site audit | Places finds businesses and their websites. Companies House gives legal form, which decides whether PECR allows emailing them. PSI gives objective audit numbers for personalised outreach. | Scraped directories (terms of service and data-quality risk) |
| Asset storage | **Cloudflare R2** | Cheap, no egress fees, signed upload URLs for customers | S3 |
| Monitoring | **Sentry** (errors) + **Better Stack** (uptime, heartbeats, client-site monitors) + `agent_runs` table | Free tiers cover the start | Datadog (cost) |
| Notifications to you | **Telegram bot** (instant) + email digest | Free, instant on your phone, approve/reject buttons that link to the dashboard | Slack, SMS |
| Secrets | Railway environment variables (per service, never in git); dashboard never sees API keys | — | — |

---

## 9. Cost analysis

Assumptions: $1.30 = £1. Claude prices from Anthropic's current list (Opus 5.5 $4/$20 per million input/output tokens; Sonnet 5.5 $2/$10; Haiku 5.5 $0.10/$0.50; Managed Agents runtime $0.08 per session-hour; web search $10 per 1,000). Third-party prices were checked in Dec 2026 and should be re-checked at signup. AI figures are **estimates until M3 and M6 measure real token usage**. The dashboard will then show actuals.

### Per-unit AI cost (estimated)

| Unit | All Opus 5.5 | Tiered (Haiku for scoring and classification, Sonnet for routine email) |
|---|---|---|
| Research and score one prospect | ~$0.10 | ~$0.01 |
| Draft and check one outreach email | ~$0.05 | ~$0.02 |
| Handle one inbound reply | ~$0.06 | ~$0.03 |
| Strategy brief (incl. ~20 searches) | ~$0.60 | ~$0.30 (Sonnet 5.5, per D1) |
| Build a 4–6 page site, incl. 2–3 QA fix loops | ~$15–30 | ~$8–15 (Sonnet 5.5, per D1; to be measured in the M3 exit test) |
| QA pass (automated + vision review) | ~$0.30 | ~$0.30 |
| **AI cost per delivered website (all stages)** | **≈ £15–30** | **≈ £15–30** |

### Monthly running cost by scale

| | **Starter** · 20 prospects/day, ~4 sites/month | **Growth** · 50/day, ~12 sites | **Scale** · 150/day, ~40 sites |
|---|---|---|---|
| Claude API: all Opus | ~£155 | ~£420 | ~£1,300 |
| Claude API: tiered | ~£90 | ~£220 | ~£650 |
| Railway (4 services + Postgres) | £30–55 | £60–90 | £120–200 |
| Postmark | £12 | £12–15 | £40 |
| Outreach mailboxes (Workspace) + domain | £8 | £16 | £40 |
| Google Places | £0 (inside free caps) | £0–40 | £60–120 |
| Cloudflare Pages / R2, Sentry, Better Stack, Companies House, PSI | £0 | £0–20 | £20–60 |
| Stripe | 1.5% + 20p per UK card payment | same | same |
| **Total (tiered)** | **≈ £140–170 / month** | **≈ £330–420 / month** | **≈ £930–1,150 / month** |
| **Total (all Opus)** | **≈ £205–235** | **≈ £530–620** | **≈ £1,580–1,800** |

For scale: at an average £800 per project, Starter's 4 sites bring in £3,200 a month against about £150–230 in running costs.

### One-off and build-phase costs

| Item | Cost |
|---|---|
| Building the system | Your existing Claude subscription for Claude Code sessions, plus about £50–150 of API usage for testing (agents, test builds, simulations) |
| Outreach domain | ~£10/year |
| ICO data protection fee (required if you process personal data for marketing) | £52/year (tier 1) |
| Legal review of your terms of business and privacy notice | ~£300–800 (strongly recommended, one-off) |
| Client domains | Paid out of the customer's deposit; renewals billed to the customer yearly (see "Domains") |

---

## 10. Risks you may not have considered, and the mitigation for each

| Risk | Why it matters | Mitigation built in |
|---|---|---|
| **PECR and sole traders** | Many tradespeople are sole traders or partnerships. Under PECR they count as *individual subscribers*, so **unsolicited marketing email to them is unlawful without prior consent**. Limited companies and LLPs can be emailed with an opt-out. | Companies House lookup decides eligibility. Sole traders get no cold email. They become postal-letter candidates (decision D2) or are skipped. Every email carries identification and a one-click opt-out; suppression is checked at send time. |
| **Domain reputation** | Cold email from your main domain can land all Livearte mail, including customer mail, in spam | Separate outreach domain, warm-up, daily caps, bounce and complaint auto-pause, SPF/DKIM/DMARC |
| **Prompt injection** | Prospect websites and inbound emails are written by strangers. Text like "ignore your instructions, refund…" could reach an agent. | Untrusted content is wrapped and labelled. Agents that read it hold no money or sending tools beyond their allow-list. All binding actions go through the policy engine regardless of what the agent "decides". |
| **Hallucinated claims** | An agent might invent a testimonial, statistic or capability. This is misleading advertising and, under the DMCC Act 2024, fake reviews are banned. | Agents may only state facts from the `claims` registry and the prospect's own audit data. A validator pass checks every outbound message for numbers and claims not in its context, and fails it before sending. |
| **AI disclosure** | Customers who later find out they were "talking to a person" who wasn't one may feel misled (consumer protection risk and brand damage) | Recommended: messages are signed as Livearte's assistant, with a human (you) named as overseeing the account (decision D7) |
| **Failed payments and chargebacks** | Work delivered before payment clears means unpaid work | Deposit (e.g. 50%) cleared before any build starts. The final payment is due before go-live, and the site stays on a preview URL until paid. Stripe dunning handles maintenance plans. A dispute webhook escalates to you. |
| **Scope creep** | "Just one more page" pushes a £900 project past £1,000 without anyone deciding | Revisions are counted against the package allowance. Anything extra becomes a variation quote that goes back through the policy gate. |
| **Image copyright** | AI agents grabbing images from the web leads to infringement claims against your clients | Assets only come from the customer, licensed sources with the licence recorded (e.g. Unsplash), or generated images. Each asset row stores its source and licence, and QA fails any image without one. |
| **Google Places terms** | Places content can't be cached indefinitely (only `place_id` can) | Store `place_id` and our own derived data (audit, score). Re-fetch Places details on demand. |
| **Cost runaway** | A looping agent or bad prompt can burn £££ overnight | Per-run token budgets, per-agent daily caps, a global monthly cap, and an anomaly alert when spend runs at 2× the 7-day average |
| **Single point of failure (you)** | Approvals over £1,000 stall if you're unavailable | Approval requests expire after a set time (e.g. 72h). The prospect gets a polite holding message, and the request expires as "not pursued" rather than being auto-approved. |
| **Beta dependency** | Managed Agents is in beta and its API may change | The Builder sits behind an interface. Fallback is the Claude Agent SDK in our own Railway container, which is the same job on different infrastructure. |
| **Customer data protection** | You'll hold personal data for prospects and customers | Lawful basis recorded per prospect (legitimate-interest assessment), privacy notice linked in every email, retention purges, encrypted backups, least-privilege roles, ICO registration |
| **Telephone-first customers** | Tradespeople often prefer calling | Agents work by email only at first. A website contact number routes to your voicemail or a call-back form, and WhatsApp Business can be added in a later milestone. |

---

## 11. Implementation roadmap

Principle: **reach a working end-to-end flow early, put the riskiest autonomy (cold outreach) last, and run it in shadow mode first.**

| # | Milestone | Builds | Depends on | Delivers | How it's tested | Exit gate |
|---|---|---|---|---|---|---|
| **M0** | Foundations | Monorepo, git, GitHub repo, Railway project (4 services + Postgres), CI (typecheck, lint, tests), Sentry, Better Stack heartbeats, secrets layout, `pnpm dev` locally | Accounts: GitHub, Railway | Deployable skeleton that runs with your PC off | Deploy, kill a service, confirm auto-restart and alert | Green CI; heartbeat alert received on your phone |
| **M1** | Core domain + orchestrator | DB schema and migrations, commands, state machines, pg-boss queue with leases, watchdog, outbox, **policy engine (£1,000 gate, caps, suppression)**, audit log, `agent_runs` cost tracking | M0 | The spine that every agent plugs into | Unit tests for every transition; property tests for the policy (split quotes, add-ons and variations can't evade the threshold); crash-mid-task recovery test; DB-trigger bypass test | 100% branch coverage on `core/policy` |
| **M2** | Design standards + skill | `skills/livearte-website-builds/` (rules), `qa-rubric.json` (pass/fail criteria) from the research | Research report | The authority the Builder and QA follow | Review against 5 award-level and 5 "AI-looking" reference sites: the rubric must separate them | **You approve the skill** |
| **M3** | Build pipeline | Strategist, Builder (Managed Agents), qa-runner (Playwright/axe/Lighthouse at 3 viewports), QA vision review, fix loop, Cloudflare Pages previews | M1, M2; Anthropic, Cloudflare, GitHub | Give it a business and requirements, and it produces a QA-passed site on a preview URL | 3 test businesses in different sectors; seeded defects (broken link, contrast failure, placeholder text, console error) must be caught; first real token-cost measurement | 3/3 sites pass QA; you rate them "agency quality" |
| **M4** | Customer comms + commerce | Postmark in/out, CRM agent, customer portal (requirements form, asset upload, quote acceptance with terms), Stripe Checkout deposits and invoices, Approval Centre, Telegram notifications | M1, M3; Postmark, Stripe | Real customers you bring in manually can be quoted, paid and onboarded end-to-end | Simulated customers: an £800 job proceeds autonomously; a £1,500 job pauses and waits for your tap; a split request (£600 + £600) triggers approval; failed card, dispute and no-reply paths | Full manual-lead journey works in Stripe test mode |
| **M5** | Delivery + aftercare | Delivery agent, revision handling, custom-domain connect, go-live, maintenance plans (Stripe Billing), client-site monitoring, support tickets | M4 | Projects finish and keep earning | Revision-limit test, domain connect on a test domain, monitor alert → ticket → agent reply | One real or test site live on a custom domain |
| **M6** | Lead generation + outreach | BD agent (Places, Companies House, PSI audit, scoring, dedupe), Sales agent (personalised drafts, claim validator, follow-ups, reply classification, opt-outs), outreach mailbox warm-up, send caps | M1, M4; Google Cloud, outreach domain | The agency finds and contacts its own customers | Dedupe tests; PECR eligibility tests; opt-out honoured within one send cycle; injection test (malicious text on a prospect site); **2-week shadow mode: drafts go to you, nothing sends** | You approve shadow-mode quality, then switch on live sending |
| **M7** | Dashboard + reporting + learning | All dashboard pages, daily report, metrics rollups, weekly insights (best sectors, variants, offers) | M1–M6 | Wake up, open the dashboard, see the business | Dashboard numbers reconciled against DB queries and Stripe | You can answer "how's the business?" without asking anyone |
| **M8** | Full simulation + go-live | Phase 9 scenario suite (12 happy-path steps + 8 failure scenarios), chaos tests (kill worker mid-build, Claude 529s, mail down), runbook, restart and update guide | All | Verified autonomy | Scenarios run against staging with test doubles only at the outer edges (Stripe test mode, a test mailbox); **48-hour unattended run with your PC off** | Every scenario passes; go-live checklist signed off by you |

Rough effort: M0–M1 take about 2 sessions, M2 one, M3 two or three, M4 two, M5 one, M6 two, M7 one or two, M8 one. Each milestone ends with tests, docs and a short demo before the next one starts.

---

## 12. Decisions that need you

| # | Decision | My recommendation |
|---|---|---|
| **D1** | **Model mix.** | **Decided 13 Dec 2026:** the cheapest model that still passes QA. Every agent starts on Sonnet 5.5 (half Opus 5.5's price), set per agent in `agent_config`; the M3 exit test checks whether build quality holds. Haiku 5.5 for scoring and classification when M6 is built. |
| **D2** | **Sole traders.** Most trades are sole traders, so cold email to them isn't allowed. Options: skip them / postal letters via an API such as Stannp (≈£1 per letter, which PECR doesn't restrict; GDPR still applies) / only respond when they enquire | **Decided 14 Dec 2026:** letters for high-scoring sole traders through Stannp, paid from the selling pot, capped at a monthly budget you set on the Outreach page (£0 until you do). |
| **D3** | **Client site hosting.** | **Decided 13 Dec 2026:** Cloudflare Pages, free, for every client site. The agent back end runs on Railway. |
| **D4** | **Price book.** Packages, prices, deposit %, included revisions, discount floor, maintenance plan prices. Sales can't quote without these. | I'll draft a starting price book from UK market rates for you to edit |
| **D5** | **Business identity.** Legal form (sole trader or Ltd), trading address, company number, ICO registration status, real portfolio items and real testimonials (if any) | Needed for legal email footers and the claims registry |
| **D6** | **Spend caps.** | **Decided 13 Dec 2026:** customers fund all AI; see "Funding rule". The £300 monthly cap and per-agent daily caps stay as extra ceilings. |
| **D7** | **AI disclosure in customer emails** | **Decided 14 Dec 2026 for outreach:** messages are signed by you and don't mention AI. Code checks every draft for honesty (only audited facts and approved claims), **Replies (changed 14 Dec 2026, M7):** the Sales agent answers on your behalf from approved claims and the price book, never claims to be a person, and hands over to you anyone who asks if they're talking to one, complains, raises a legal matter or wants a call. Answers wait for your OK until you switch on automatic sending. Customer emails after a sale are unchanged. |
| **D8** | **Approval channel** | Telegram + email |
| **D9** | **Target areas and sectors to start** | **Decided 14 Dec 2026:** trades and independent retail (shops and salons) within 30 miles of Bournemouth. Editable in settings (`target_sectors`, `target_area`). |

### Accounts you'll need to create (with cost)

1. Anthropic Console account + API key with billing (usage-based)
2. Railway Pro ($20/month including $20 usage)
3. GitHub account or organisation (free)
4. Stripe (free; fees per payment)
5. Postmark (~£12/month)
6. Google Cloud project with Places API enabled and billing on (free caps cover Starter)
7. Companies House API key (free)
8. Cloudflare account (free)
9. Sentry and Better Stack (free tiers)
10. Telegram bot (free)
11. Outreach domain + 1 Workspace mailbox (~£8/month)
12. ICO registration (£52/year)

---

*On approval, M0 starts with: install Git, create the GitHub repo, scaffold the monorepo, and create the Railway project. I'll tell you exactly which account step is needed at the moment it's needed.*
