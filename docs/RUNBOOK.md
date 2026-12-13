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

## 9. Known limits at this stage

- Until M7, the dashboard uses a single password (HTTP Basic over HTTPS). M7 replaces it with passkey sign-in.
- The QA runner service arrives with M3. Until then, only the 57 static rules are automated. The browser rules (contrast, target sizes, Core Web Vitals) and the agent's review rules are written down but not yet run.
