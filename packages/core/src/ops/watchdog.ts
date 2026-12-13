import type { Db } from "@livearte/db";
import { expireApprovals } from "../commands/commercial";
import { escalateStuckProjects } from "../commands/projects";
import { reclaimExpiredLeases } from "./tasks";

export interface WatchdogReport {
  requeued: number;
  deadLettered: number;
  approvalsExpired: number;
  projectsEscalated: number;
}

/** Runs every 5 minutes: nothing may silently disappear or stay stuck. */
export async function runWatchdog(db: Db): Promise<WatchdogReport> {
  const leases = await reclaimExpiredLeases(db);
  const approvalsExpired = await expireApprovals(db);
  const projectsEscalated = await escalateStuckProjects(db);
  return { ...leases, approvalsExpired, projectsEscalated };
}
