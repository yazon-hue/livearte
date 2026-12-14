import type { PgBoss } from "pg-boss";

/** Every scheduled job, in one place. UK time so "07:00" means 07:00 for the business. */
export const TIMEZONE = "Europe/London";

export interface ScheduledJob {
  name: string;
  cron: string;
  description: string;
}

/**
 * Later milestones add discovery (07:00), outreach windows, follow-ups and the
 * daily report here.
 */
export const SCHEDULES: ScheduledJob[] = [
  { name: "system.heartbeat", cron: "* * * * *", description: "Record worker liveness and ping the external monitor" },
  { name: "system.outbox", cron: "* * * * *", description: "Deliver pending external effects (emails, notifications)" },
  {
    name: "system.watchdog",
    cron: "*/5 * * * *",
    description: "Reclaim tasks from dead workers, lapse expired approvals, escalate stuck projects",
  },
  { name: "aftercare.sweep", cron: "*/5 * * * *", description: "Uptime checks on live client sites; watch connected domains go active" },
];

export async function registerSchedules(boss: PgBoss): Promise<void> {
  for (const job of SCHEDULES) {
    await boss.createQueue(job.name);
    await boss.schedule(job.name, job.cron, {}, { tz: TIMEZONE });
  }
}
