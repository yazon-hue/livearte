import { and, desc, eq, sql } from "drizzle-orm";
import { schema, type Db, type Executor } from "@livearte/db";
import { assertTransition, MAX_QA_LOOPS, PROJECT_SLA_MINUTES, type ProjectStatus } from "../machines";
import { NotFoundError, PolicyError } from "../errors";
import { audit } from "../ops/audit";
import { raiseEscalation, resolveEscalation } from "../ops/escalations";
import { evaluateEngagement } from "./commercial";

export async function createProject(db: Executor, engagementId: string, actor: string): Promise<string> {
  // The revision allowance is fixed by the package the customer accepted, so later price
  // book changes never alter a deal already made.
  const [pkg] = await db
    .select({ rounds: schema.priceBook.revisionRounds })
    .from(schema.quotes)
    .innerJoin(schema.priceBook, eq(schema.priceBook.code, schema.quotes.packageCode))
    .where(and(eq(schema.quotes.engagementId, engagementId), eq(schema.quotes.status, "accepted")))
    .orderBy(desc(schema.quotes.acceptedAt))
    .limit(1);
  const [p] = await db
    .insert(schema.projects)
    .values({ engagementId, revisionAllowance: pkg ? pkg.rounds : null })
    .onConflictDoNothing({ target: schema.projects.engagementId })
    .returning({ id: schema.projects.id });
  if (p) {
    await audit(db, { actor, action: "project.created", entityType: "project", entityId: p.id, data: { engagementId } });
    return p.id;
  }
  const [existing] = await db.select({ id: schema.projects.id }).from(schema.projects).where(eq(schema.projects.engagementId, engagementId));
  return existing!.id;
}

/**
 * Move a project through its workflow. Entering "building" requires the policy gate
 * and a cleared deposit (also enforced by the DB trigger). Too many QA loops escalate.
 */
export async function transitionProject(db: Db, projectId: string, to: ProjectStatus, actor: string): Promise<ProjectStatus> {
  return db.transaction(async (tx) => {
    const [p] = await tx.select().from(schema.projects).where(eq(schema.projects.id, projectId)).for("update");
    if (!p) throw new NotFoundError("project", projectId);
    assertTransition("project", p.status, to);

    let target: ProjectStatus = to;
    let qaLoops = p.qaLoops;

    if (to === "building") {
      const decision = await evaluateEngagement(tx, p.engagementId);
      if (!decision.allowed) throw new PolicyError("APPROVAL_REQUIRED", decision.reasons.join("; "));
      const [deposit] = await tx
        .select({ id: schema.payments.id })
        .from(schema.payments)
        .where(and(eq(schema.payments.engagementId, p.engagementId), eq(schema.payments.kind, "deposit"), eq(schema.payments.status, "succeeded")));
      if (!deposit) throw new PolicyError("DEPOSIT_REQUIRED", "Building can't start until the deposit has cleared");
      if (p.status === "qa_failed") {
        qaLoops += 1;
        if (qaLoops > MAX_QA_LOOPS) target = "escalated";
      }
    }

    if (to === "live") {
      if (p.status === "final_payment") {
        const [paid] = await tx
          .select({ id: schema.payments.id })
          .from(schema.payments)
          .where(and(eq(schema.payments.engagementId, p.engagementId), eq(schema.payments.kind, "final"), eq(schema.payments.status, "succeeded")));
        if (!paid) throw new PolicyError("BALANCE_REQUIRED", "A site can't go live until the balance has cleared");
      } else if (!p.wentLiveAt) {
        throw new PolicyError("BALANCE_REQUIRED", "Only a site that is already live can publish changes without the balance step");
      }
    }

    await tx
      .update(schema.projects)
      .set({ status: target, qaLoops, statusChangedAt: new Date(), updatedAt: new Date() })
      .where(eq(schema.projects.id, projectId));
    await audit(tx, { actor, action: "project.status", entityType: "project", entityId: projectId, data: { from: p.status, to: target } });

    if (target === "escalated") {
      await raiseEscalation(tx, {
        kind: "project_escalated",
        summary: to === "building" ? `Project failed QA ${MAX_QA_LOOPS} times; needs a human look` : `Project escalated from ${p.status}`,
        dedupeKey: `project:${projectId}:escalated`,
        entityType: "project",
        entityId: projectId,
      });
    }
    return target;
  });
}

/** Watchdog: projects sitting in a state longer than its SLA are escalated (once). */
export async function escalateStuckProjects(db: Db): Promise<number> {
  let count = 0;
  for (const [status, minutes] of Object.entries(PROJECT_SLA_MINUTES)) {
    const stuck = await db
      .select()
      .from(schema.projects)
      .where(and(eq(schema.projects.status, status), sql`${schema.projects.statusChangedAt} < now() - make_interval(mins => ${minutes})`));
    for (const p of stuck) {
      const created = await raiseEscalation(db, {
        kind: "project_stuck",
        summary: `Project has been in "${status}" for over ${minutes} minutes`,
        dedupeKey: `project:${p.id}:stuck:${status}`,
        entityType: "project",
        entityId: p.id,
      });
      if (created) count++;
    }
  }
  // A project that has since moved on no longer needs the alert: close it so it doesn't sit open.
  const open = await db
    .select({ key: schema.escalations.dedupeKey, projectId: schema.escalations.entityId })
    .from(schema.escalations)
    .where(and(eq(schema.escalations.kind, "project_stuck"), eq(schema.escalations.status, "open")));
  for (const e of open) {
    const status = e.key.split(":stuck:")[1];
    if (!e.projectId || !status) continue;
    const [p] = await db.select({ status: schema.projects.status }).from(schema.projects).where(eq(schema.projects.id, e.projectId));
    if (!p || p.status !== status) await resolveEscalation(db, e.key);
  }
  return count;
}
