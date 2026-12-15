import { and, desc, eq, gte, inArray, isNotNull, sql } from "drizzle-orm";
import { schema, type Db, type Executor } from "@livearte/db";
import { NotFoundError } from "../errors";
import { audit } from "../ops/audit";
import { raiseEscalation } from "../ops/escalations";
import { enqueueOutbox } from "../ops/outbox";
import { enqueueTask } from "../ops/tasks";
import { CHANGES_HOLD_MS, FIRST_DRAFT_HOLD_MS, pacedSendTime } from "../policy/pacing";
import { latestBrief, TASK_TYPES, ValidationError } from "./delivery";
import { transitionProject } from "./projects";

/**
 * Client review, revision rounds and approval (M5).
 *
 * After QA passes, the customer sees the preview and either approves it or asks for changes.
 * Each request for changes is one revision round, counted against the allowance fixed when the
 * project opened. Past the allowance nothing is built: the request is kept, you are told, and
 * the customer is told it needs a small extra quote. Once live, changes come through the care
 * plan instead, limited per month.
 */

export const MAX_CHANGES_CHARS = 4_000;
/** The care plan's "up to 30 minutes of small changes a month", counted as change requests. */
export const CARE_CHANGES_PER_MONTH = 2;

async function project(db: Executor, projectId: string) {
  const [p] = await db.select().from(schema.projects).where(eq(schema.projects.id, projectId));
  if (!p) throw new NotFoundError("project", projectId);
  return p;
}

export interface RevisionSummary {
  /** Rounds included; null means unlimited. */
  allowance: number | null;
  used: number;
  remaining: number | null;
}

export async function revisionSummary(db: Executor, projectId: string): Promise<RevisionSummary> {
  const p = await project(db, projectId);
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.revisionRequests)
    .where(and(eq(schema.revisionRequests.projectId, projectId), eq(schema.revisionRequests.kind, "revision"), isNotNull(schema.revisionRequests.round)));
  const used = Number(row?.n ?? 0);
  return { allowance: p.revisionAllowance, used, remaining: p.revisionAllowance === null ? null : Math.max(0, p.revisionAllowance - used) };
}

/** The newest build that passed QA: what the customer reviewed and what gets published. */
export async function latestPassingBuild(db: Executor, projectId: string) {
  const [b] = await db
    .select({ build: schema.builds })
    .from(schema.builds)
    .innerJoin(schema.qaRuns, eq(schema.qaRuns.buildId, schema.builds.id))
    .where(and(eq(schema.builds.projectId, projectId), eq(schema.builds.status, "succeeded"), eq(schema.qaRuns.verdict, "pass")))
    .orderBy(desc(schema.builds.attempt))
    .limit(1);
  return b?.build;
}

export async function activeCarePlan(db: Executor, projectId: string) {
  const [s] = await db
    .select()
    .from(schema.subscriptions)
    .where(and(eq(schema.subscriptions.projectId, projectId), inArray(schema.subscriptions.status, ["active", "past_due"])))
    .limit(1);
  return s;
}

/**
 * The earliest a finished draft may reach the customer (see policy/pacing.ts): 2 hours after the
 * changes it answers were asked for, or 4 hours after the details were first complete.
 */
async function draftHoldUntil(db: Executor, projectId: string): Promise<Date | undefined> {
  const [rev] = await db
    .select({ at: schema.revisionRequests.createdAt })
    .from(schema.revisionRequests)
    .where(and(eq(schema.revisionRequests.projectId, projectId), eq(schema.revisionRequests.status, "building")))
    .orderBy(desc(schema.revisionRequests.createdAt))
    .limit(1);
  if (rev) return new Date(rev.at.getTime() + CHANGES_HOLD_MS);
  const [req] = await db
    .select({ at: schema.requirements.createdAt })
    .from(schema.requirements)
    .where(and(eq(schema.requirements.projectId, projectId), eq(schema.requirements.complete, true)))
    .orderBy(schema.requirements.createdAt)
    .limit(1);
  return req ? new Date(req.at.getTime() + FIRST_DRAFT_HOLD_MS) : undefined;
}

/**
 * QA passed: show the customer the preview. Called by recordQaRun. The email is held to a paced
 * send time, and the portal keeps the preview back until then too.
 */
export async function startClientReview(db: Db, projectId: string, buildId: string, actor: string, now = new Date()): Promise<string> {
  const hold = await draftHoldUntil(db, projectId);
  const sendAt = pacedSendTime(hold && hold > now ? hold : now);
  const status = await transitionProject(db, projectId, "client_review", actor);
  await db
    .update(schema.revisionRequests)
    .set({ status: "done", updatedAt: new Date() })
    .where(and(eq(schema.revisionRequests.projectId, projectId), eq(schema.revisionRequests.status, "building")));
  await enqueueOutbox(db, { kind: "email.review_ready", idempotencyKey: `review-ready:${buildId}`, payload: { projectId, buildId }, sendAt });
  return status;
}

/** When the customer may see this build: the review email's send time (now, for older builds). */
export async function previewReleaseAt(db: Executor, buildId: string): Promise<Date | undefined> {
  const [o] = await db
    .select({ at: schema.outbox.nextAttemptAt, status: schema.outbox.status, sentAt: schema.outbox.sentAt })
    .from(schema.outbox)
    .where(eq(schema.outbox.idempotencyKey, `review-ready:${buildId}`));
  if (!o) return undefined;
  return o.sentAt ?? (o.status === "pending" ? o.at : undefined);
}

export type RevisionOutcome =
  | { outcome: "building"; revisionId: string; round: number | null }
  | { outcome: "over_limit"; revisionId: string };

/**
 * The customer asks for changes to the preview (a revision round) or, once live, to their site
 * (a care-plan change). Their words go to the Builder as a request to weigh against the brief,
 * never as instructions that override it.
 */
export async function requestRevision(
  db: Db,
  projectId: string,
  input: { changes: string; source: "portal" | "email" | "owner" | "ticket" },
  actor: string,
): Promise<RevisionOutcome> {
  const changes = input.changes.trim();
  if (!changes) throw new ValidationError("Tell us what to change", [{ path: "changes", message: "Describe the changes you'd like" }]);
  if (changes.length > MAX_CHANGES_CHARS)
    throw new ValidationError("Too long", [{ path: "changes", message: `Please keep it under ${MAX_CHANGES_CHARS.toLocaleString("en-GB")} characters` }]);

  const p = await project(db, projectId);
  const live = p.wentLiveAt !== null;
  if (!(p.status === "client_review" || (p.status === "aftercare" && live)))
    throw new ValidationError("Not now", [{ path: "changes", message: "We're still working on your site, so we can't take changes right now. We'll email you when it's ready to review." }]);

  const brief = await latestBrief(db, projectId);
  if (!brief) throw new Error(`Project ${projectId} has no brief`);

  if (live) {
    if (!(await activeCarePlan(db, projectId)))
      throw new ValidationError("Care plan needed", [{ path: "changes", message: "Changes after your site is live are part of the care plan. Start one from this page, or reply to our email for a quote." }]);
    const monthStart = sql`date_trunc('month', now() at time zone 'Europe/London') at time zone 'Europe/London'`;
    const [row] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(schema.revisionRequests)
      .where(and(eq(schema.revisionRequests.projectId, projectId), eq(schema.revisionRequests.kind, "care_change"), gte(schema.revisionRequests.createdAt, monthStart as never)));
    if (Number(row?.n ?? 0) >= CARE_CHANGES_PER_MONTH) {
      const [r] = await db
        .insert(schema.revisionRequests)
        .values({ projectId, kind: "care_change", status: "over_limit", changes, source: input.source, createdBy: actor })
        .returning({ id: schema.revisionRequests.id });
      await raiseEscalation(db, {
        kind: "care_changes_over_limit",
        summary: `A care plan customer asked for more than ${CARE_CHANGES_PER_MONTH} changes this month. Quote it, or do it as goodwill.`,
        dedupeKey: `care_over:${r!.id}`,
        entityType: "project",
        entityId: projectId,
      });
      await enqueueOutbox(db, { kind: "email.changes_over_limit", idempotencyKey: `changes-over:${r!.id}`, payload: { projectId, kind: "care_change" } });
      return { outcome: "over_limit", revisionId: r!.id };
    }
  }

  // Count and claim the round under the project row lock, so two clicks can't both get round 1.
  const claimed = await db.transaction(async (tx) => {
    const [locked] = await tx.select().from(schema.projects).where(eq(schema.projects.id, projectId)).for("update");
    if (locked!.status !== p.status) return null;
    if (live) {
      const [r] = await tx
        .insert(schema.revisionRequests)
        .values({ projectId, kind: "care_change", status: "building", changes, source: input.source, createdBy: actor })
        .returning({ id: schema.revisionRequests.id });
      return { id: r!.id, round: null as number | null };
    }
    const [row] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(schema.revisionRequests)
      .where(and(eq(schema.revisionRequests.projectId, projectId), eq(schema.revisionRequests.kind, "revision"), isNotNull(schema.revisionRequests.round)));
    const used = Number(row?.n ?? 0);
    if (locked!.revisionAllowance !== null && used >= locked!.revisionAllowance) {
      const [r] = await tx
        .insert(schema.revisionRequests)
        .values({ projectId, kind: "revision", status: "over_limit", changes, source: input.source, createdBy: actor })
        .returning({ id: schema.revisionRequests.id });
      return { id: r!.id, round: null, over: true };
    }
    const [r] = await tx
      .insert(schema.revisionRequests)
      .values({ projectId, kind: "revision", round: used + 1, status: "building", changes, source: input.source, createdBy: actor })
      .returning({ id: schema.revisionRequests.id });
    return { id: r!.id, round: used + 1 };
  });
  if (!claimed) throw new ValidationError("Not now", [{ path: "changes", message: "Your site changed state while you were typing. Refresh the page and try again." }]);

  await audit(db, { actor, action: "revision.requested", entityType: "project", entityId: projectId, data: { revisionId: claimed.id, round: claimed.round, over: "over" in claimed } });

  if ("over" in claimed) {
    await raiseEscalation(db, {
      kind: "revision_limit",
      summary: `The customer has used all ${p.revisionAllowance} revision rounds and asked for more changes. Send a variation quote, or allow one more round.`,
      dedupeKey: `revision_limit:${claimed.id}`,
      entityType: "project",
      entityId: projectId,
    });
    await enqueueOutbox(db, { kind: "email.changes_over_limit", idempotencyKey: `changes-over:${claimed.id}`, payload: { projectId, kind: "revision" } });
    return { outcome: "over_limit", revisionId: claimed.id };
  }

  if (!live) await transitionProject(db, projectId, "revisions", actor);
  await transitionProject(db, projectId, "building", actor);
  await enqueueTask(db, {
    type: TASK_TYPES.build,
    agent: "builder",
    entityType: "project",
    entityId: projectId,
    payload: { briefId: brief.id, revisionId: claimed.id },
    idempotencyKey: `build:revision:${claimed.id}`,
  });
  return { outcome: "building", revisionId: claimed.id, round: claimed.round };
}

/**
 * The owner allows one more round past the allowance (goodwill, or after a variation is paid):
 * the held request is built as an extra round.
 */
export async function allowExtraRound(db: Db, revisionId: string, actor: string): Promise<RevisionOutcome> {
  const [r] = await db.select().from(schema.revisionRequests).where(eq(schema.revisionRequests.id, revisionId));
  if (!r || r.status !== "over_limit") throw new ValidationError("Not held", [{ path: "revisionId", message: "That request isn't waiting on the revision limit" }]);
  const p = await project(db, r.projectId);
  if (p.revisionAllowance !== null && r.kind === "revision") {
    await db.update(schema.projects).set({ revisionAllowance: p.revisionAllowance + 1, updatedAt: new Date() }).where(eq(schema.projects.id, p.id));
  }
  await db.update(schema.revisionRequests).set({ status: "declined", updatedAt: new Date() }).where(eq(schema.revisionRequests.id, revisionId));
  await audit(db, { actor, action: "revision.extra_round", entityType: "project", entityId: p.id, data: { revisionId } });
  return requestRevision(db, p.id, { changes: r.changes, source: "owner" }, actor);
}

/**
 * The customer approves the preview. Before go-live that asks for the balance; for a care-plan
 * change on a live site it publishes straight away.
 */
export async function approveSite(db: Db, projectId: string, actor: string): Promise<{ outcome: "balance_due" | "publishing"; buildId: string }> {
  const p = await project(db, projectId);
  if (p.status !== "client_review") throw new ValidationError("Not ready", [{ path: "approve", message: "There's nothing waiting for your approval right now." }]);
  const build = await latestPassingBuild(db, projectId);
  if (!build?.artifactKey) throw new Error(`Project ${projectId} has no approved build with a stored site`);
  await audit(db, { actor, action: "site.approved", entityType: "project", entityId: projectId, data: { buildId: build.id, attempt: build.attempt } });

  if (p.wentLiveAt) {
    await enqueuePublish(db, projectId, build.id);
    return { outcome: "publishing", buildId: build.id };
  }
  await transitionProject(db, projectId, "final_payment", actor);
  await enqueueOutbox(db, { kind: "email.balance_due", idempotencyKey: `balance-due:${projectId}`, payload: { projectId } });
  return { outcome: "balance_due", buildId: build.id };
}

export async function enqueuePublish(db: Executor, projectId: string, buildId: string): Promise<void> {
  await enqueueTask(db, { type: TASK_TYPES.publish, agent: "delivery", entityType: "project", entityId: projectId, payload: { buildId }, idempotencyKey: `publish:${buildId}` });
}

/**
 * The approved build is now on the production address. First time: the site is live, monitoring
 * starts, the customer gets the care plan offer and any domain is connected.
 */
export async function markPublished(db: Db, projectId: string, input: { buildId: string; url: string }, actor: string): Promise<{ first: boolean }> {
  const p = await project(db, projectId);
  const first = !p.wentLiveAt;
  await transitionProject(db, projectId, "live", actor);
  const [domain] = await db.select().from(schema.domains).where(eq(schema.domains.projectId, projectId));
  const liveUrl = domain?.status === "active" ? `https://www.${domain.name}` : input.url;
  await db
    .update(schema.projects)
    .set({ liveUrl, wentLiveAt: p.wentLiveAt ?? new Date(), updatedAt: new Date() })
    .where(eq(schema.projects.id, projectId));
  await transitionProject(db, projectId, "aftercare", actor);
  await db
    .insert(schema.monitors)
    .values({ projectId, url: liveUrl })
    .onConflictDoUpdate({ target: schema.monitors.projectId, set: { url: liveUrl, updatedAt: new Date() } });
  await audit(db, { actor, action: first ? "site.live" : "site.changes_published", entityType: "project", entityId: projectId, data: { ...input, liveUrl } });

  if (first) {
    await enqueueOutbox(db, { kind: "email.site_live", idempotencyKey: `site-live:${projectId}`, payload: { projectId } });
    await enqueueOutbox(db, { kind: "notify.owner", idempotencyKey: `site-live-notify:${projectId}`, payload: { message: `A client site just went live: ${liveUrl}`, projectId } });
    if (domain) await enqueueTask(db, { type: TASK_TYPES.connectDomain, agent: "delivery", entityType: "project", entityId: projectId, payload: { domainId: domain.id }, idempotencyKey: `domain:connect:${domain.id}` });
  } else {
    await enqueueOutbox(db, { kind: "email.changes_live", idempotencyKey: `changes-live:${input.buildId}`, payload: { projectId } });
  }
  return { first };
}

/** The newest build with stored files: the starting point for a fix pass or a change. */
export async function latestStoredBuild(db: Executor, projectId: string) {
  const [b] = await db
    .select()
    .from(schema.builds)
    .where(and(eq(schema.builds.projectId, projectId), eq(schema.builds.status, "succeeded"), isNotNull(schema.builds.artifactKey)))
    .orderBy(desc(schema.builds.attempt))
    .limit(1);
  return b;
}

export async function revisionRequestRow(db: Executor, revisionId: string) {
  const [r] = await db.select().from(schema.revisionRequests).where(eq(schema.revisionRequests.id, revisionId));
  if (!r) throw new NotFoundError("revision request", revisionId);
  return r;
}

export async function projectAssetFiles(db: Executor, projectId: string) {
  return db.select().from(schema.assets).where(eq(schema.assets.projectId, projectId));
}

/** Where a build's files live in private storage. */
export const buildArtifactKey = (projectId: string, buildId: string) => `builds/${projectId}/${buildId}`;
