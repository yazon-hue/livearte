import type { PgBoss } from "pg-boss";

/** Every scheduled job, in one place. UK time so "07:00" means 07:00 for the business. */
export const TIMEZONE = "Europe/London";

export interface ScheduledJob {
  name: string;
  cron: string;
  description: string;
}

export const SCHEDULES: ScheduledJob[] = [
  { name: "system.heartbeat", cron: "* * * * *", description: "Record worker liveness and ping the external monitor" },
  { name: "system.outbox", cron: "* * * * *", description: "Deliver pending external effects (emails, notifications)" },
  {
    name: "system.watchdog",
    cron: "*/5 * * * *",
    description: "Reclaim tasks from dead workers, lapse expired approvals, escalate stuck projects",
  },
  { name: "aftercare.sweep", cron: "*/5 * * * *", description: "Uptime checks on live client sites; watch connected domains go active" },
  { name: "prospecting.discover", cron: "0 7 * * *", description: "Find new local businesses in the target sectors and research them" },
  { name: "outreach.plan", cron: "0 8 * * *", description: "Ask for today's first-contact drafts and due follow-ups" },
  { name: "outreach.send", cron: "30 9,13 * * 1-5", description: "Send queued outreach within the warm-up cap (live mode only)" },
  { name: "outreach.inbox", cron: "*/5 * * * *", description: "Read replies, bounces and opt-outs in the outreach mailbox" },
  { name: "outreach.replies", cron: "*/5 * * * *", description: "Send answers to prospects that are due (agent answers in office hours)" },
  { name: "customers.chase", cron: "0 10 * * *", description: "Remind customers who've gone quiet; tell the owner when it's gone on too long" },
  { name: "report.daily", cron: "30 7 * * *", description: "Morning report to Telegram, kept on the Reports page" },
  { name: "report.weekly", cron: "35 7 * * 1", description: "Weekly insights: best sectors, openings, channels and packages" },
  { name: "agents.charge", cron: "*/15 * * * *", description: "Charge any Builder session that ran but was never recorded, so budgets see it" },
  { name: "report.reconcile", cron: "0 3 * * *", description: "Compare the last week's payments with Stripe and alert on any difference" },
];

export async function registerSchedules(boss: PgBoss): Promise<void> {
  for (const job of SCHEDULES) {
    await boss.createQueue(job.name);
    await boss.schedule(job.name, job.cron, {}, { tz: TIMEZONE });
  }
}
