import { TransitionError } from "./errors";

/**
 * Workflow state machines. Every status change in the system goes through
 * assertTransition(); there is no other way to move an entity between states.
 */

type Machine<S extends string> = Record<S, readonly S[]>;

export const PROSPECT = {
  discovered: ["researched", "qualified", "disqualified", "opted_out"],
  researched: ["qualified", "disqualified", "opted_out"],
  qualified: ["contacted", "disqualified", "opted_out"],
  contacted: ["follow_up_1", "replied", "opted_out", "bounced", "closed_no_reply"],
  follow_up_1: ["follow_up_2", "replied", "opted_out", "bounced"],
  follow_up_2: ["closed_no_reply", "replied", "opted_out", "bounced"],
  replied: ["interested", "closed_not_interested", "opted_out"],
  interested: ["converted", "closed_not_interested", "opted_out"],
  converted: [],
  closed_no_reply: ["replied", "opted_out"],
  closed_not_interested: ["replied", "opted_out"],
  disqualified: ["researched"],
  bounced: ["opted_out"],
  opted_out: [],
} as const satisfies Machine<string>;
export type ProspectStatus = keyof typeof PROSPECT;

export const QUOTE = {
  draft: ["awaiting_approval", "sent", "withdrawn", "superseded"],
  awaiting_approval: ["approved", "rejected", "expired", "withdrawn"],
  approved: ["sent", "withdrawn"],
  sent: ["accepted", "declined", "superseded", "expired"],
  accepted: [],
  declined: [],
  rejected: [],
  expired: [],
  withdrawn: [],
  superseded: [],
} as const satisfies Machine<string>;
export type QuoteStatusMachine = keyof typeof QUOTE;

export const ENGAGEMENT = {
  open: ["won", "lost", "cancelled"],
  won: ["complete", "cancelled"],
  complete: [],
  lost: ["open"],
  cancelled: [],
} as const satisfies Machine<string>;
export type EngagementStatus = keyof typeof ENGAGEMENT;

export const PROJECT = {
  requirements: ["brief", "awaiting_customer", "cancelled", "escalated"],
  awaiting_customer: ["requirements", "brief", "client_review", "final_payment", "dormant", "cancelled"],
  dormant: ["requirements", "cancelled"],
  brief: ["building", "requirements", "cancelled", "escalated"],
  building: ["preview", "escalated", "cancelled"],
  preview: ["qa", "building", "escalated"],
  qa: ["qa_passed", "qa_failed", "escalated"],
  qa_failed: ["building", "escalated"],
  qa_passed: ["client_review"],
  // "live" from client_review publishes an approved care-plan change to a site that is already live.
  client_review: ["revisions", "final_payment", "awaiting_customer", "escalated", "live"],
  revisions: ["building", "escalated"],
  final_payment: ["live", "awaiting_customer", "escalated"],
  live: ["aftercare"],
  // A care-plan change is rebuilt, QA'd and reviewed like a revision; the live site is untouched until approved.
  aftercare: ["building"],
  escalated: ["requirements", "brief", "building", "qa", "client_review", "final_payment", "cancelled"],
  cancelled: [],
} as const satisfies Machine<string>;
export type ProjectStatus = keyof typeof PROJECT;

export const MACHINES = { prospect: PROSPECT, quote: QUOTE, engagement: ENGAGEMENT, project: PROJECT } as const;
export type MachineName = keyof typeof MACHINES;

export function canTransition(machine: MachineName, from: string, to: string): boolean {
  const table = MACHINES[machine] as Record<string, readonly string[]>;
  return table[from]?.includes(to) ?? false;
}

export function assertTransition(machine: MachineName, from: string, to: string): void {
  if (!canTransition(machine, from, to)) throw new TransitionError(machine, from, to);
}

/** Max time a project may sit in a state before the watchdog escalates it (minutes). */
export const PROJECT_SLA_MINUTES: Partial<Record<ProjectStatus, number>> = {
  brief: 120,
  building: 360,
  preview: 30,
  qa: 60,
  qa_failed: 30,
  revisions: 60 * 24,
  final_payment: 60 * 24 * 14,
};

/** QA→build loops allowed before a human looks at it. */
export const MAX_QA_LOOPS = 4;
