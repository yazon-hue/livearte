# Livearte

The operating system for Livearte, an autonomous web agency. Architecture, agents, the £1,000 approval rule and the roadmap are in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). How to run, deploy and look after the system is in [docs/RUNBOOK.md](docs/RUNBOOK.md).

## Layout

| Path | What it is |
|---|---|
| `apps/api` | Public HTTP service: health now; webhooks and the customer portal from M4 |
| `apps/worker` | Job queue (pg-boss), schedules, and, from M1, the orchestrator and agents |
| `apps/dashboard` | Your private dashboard (Next.js) |
| `packages/config` | Environment validation, logging, Sentry, heartbeats |
| `packages/db` | Database schema, migrations, queries |
| `packages/core` | Business rules: £1,000 policy engine, state machines, commands, task queue, outbox, watchdog |
| `packages/qa` | Website QA checker: static rules on HTML/CSS, plus browser rules in Chromium at three viewports (`pnpm qa:check <dir> --browser`) |
| `packages/agents` | Claude agents: Strategist (brief), Builder (Managed Agents session), QA reviewer |
| `packages/integrations` | External services, one adapter each (Cloudflare Pages previews so far) |
| `skills/livearte-website-builds` | The design and build standard the website agents follow, with its QA rubric |
| `tests/` | Integration tests against a real Postgres |
| `research_notes/`, `reports/` | Design research behind the Livearte website standards |

## Quick start (local)

Install once: Node 22+ and pnpm (`npm install -g pnpm`).

```powershell
pnpm install
Copy-Item .env.example .env   # then set DASHBOARD_PASSWORD to a long random value
pnpm db:local                 # terminal 1: local Postgres on port 54329
pnpm db:migrate               # terminal 2
pnpm dev:api                  # http://localhost:3000/health
pnpm dev:worker
pnpm dev:dashboard            # http://localhost:3001 (user "owner" + your password)
```

Before pushing: `pnpm lint; pnpm typecheck; pnpm test; pnpm build`. CI runs the same steps.
