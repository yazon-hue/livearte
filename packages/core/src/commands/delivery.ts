import { and, desc, eq, sql } from "drizzle-orm";
import { schema, type Db, type Executor } from "@livearte/db";
import { NotFoundError } from "../errors";
import { audit } from "../ops/audit";
import { enqueueTask } from "../ops/tasks";
import { BriefSchema, validateBrief, type Brief, type BriefIssue } from "../delivery/brief";
import { checkRequirements, RequirementsSchema, type Requirements, type RequirementsCheck } from "../delivery/requirements";
import { raiseEscalation } from "../ops/escalations";
import { enqueueOutbox } from "../ops/outbox";
import { ackSendTime, firstDraftDay } from "../policy/pacing";
import { transitionProject } from "./projects";
import { startClientReview } from "./review";

/**
 * Delivery commands: the only way requirements, briefs, builds and QA results are written.
 * Each one validates its input, records it, and queues the next agent's task. Agents never
 * decide what happens next; the project's state does.
 */

export class ValidationError extends Error {
  constructor(
    message: string,
    readonly issues: { path?: string; ruleId?: string; message: string }[],
  ) {
    super(message);
    this.name = "ValidationError";
  }
}

export const TASK_TYPES = {
  writeBrief: "strategist.write_brief",
  build: "builder.build",
  runQa: "qa.run",
  publish: "delivery.publish",
  connectDomain: "delivery.connect_domain",
  checkDomain: "delivery.check_domain",
  answerTicket: "delivery.answer_ticket",
  researchProspect: "bd.research",
  draftOutreach: "sales.draft",
  classifyReply: "sales.classify_reply",
  answerReply: "sales.answer_reply",
} as const;

async function projectRow(db: Executor, projectId: string) {
  const [p] = await db.select().from(schema.projects).where(eq(schema.projects.id, projectId));
  if (!p) throw new NotFoundError("project", projectId);
  return p;
}

async function nextVersion(db: Executor, table: typeof schema.requirements | typeof schema.briefs, projectId: string): Promise<number> {
  const [row] = await db.select({ v: sql<number>`coalesce(max(${table.version}), 0)` }).from(table).where(eq(table.projectId, projectId));
  return Number(row?.v ?? 0) + 1;
}

export async function latestRequirements(db: Executor, projectId: string) {
  const [r] = await db.select().from(schema.requirements).where(eq(schema.requirements.projectId, projectId)).orderBy(desc(schema.requirements.version)).limit(1);
  if (!r) return undefined;
  // Re-parse so fields added since this version was saved get their defaults (e.g. voice.answers).
  const parsed = RequirementsSchema.safeParse(r.data);
  return { ...r, data: parsed.success ? parsed.data : (r.data as Requirements) };
}

export async function latestBrief(db: Executor, projectId: string) {
  const [b] = await db.select().from(schema.briefs).where(eq(schema.briefs.projectId, projectId)).orderBy(desc(schema.briefs.version)).limit(1);
  return b ? { ...b, data: b.data as Brief } : undefined;
}

/**
 * Save the customer's requirements. When they pass the brief gate (D6) and the project is
 * waiting for them, the project moves to "brief" and the Strategist is queued.
 */
export async function saveRequirements(db: Db, projectId: string, input: unknown, actor: string): Promise<RequirementsCheck & { id: string; version: number }> {
  const parsed = RequirementsSchema.safeParse(input);
  if (!parsed.success)
    throw new ValidationError("Requirements are not valid", parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })));
  const check = checkRequirements(parsed.data);

  const saved = await db.transaction(async (tx) => {
    await tx.select({ id: schema.projects.id }).from(schema.projects).where(eq(schema.projects.id, projectId)).for("update");
    await projectRow(tx, projectId);
    const version = await nextVersion(tx, schema.requirements, projectId);
    const [row] = await tx
      .insert(schema.requirements)
      .values({ projectId, version, data: parsed.data, complete: check.complete, missing: check.missing, createdBy: actor })
      .returning({ id: schema.requirements.id });
    await audit(tx, { actor, action: "requirements.saved", entityType: "project", entityId: projectId, data: { version, complete: check.complete, missing: check.missing } });
    return { id: row!.id, version };
  });

  const p = await projectRow(db, projectId);
  if (check.complete && p.status === "requirements") {
    await transitionProject(db, projectId, "brief", actor);
    const now = new Date();
    await enqueueOutbox(db, {
      kind: "email.details_received",
      idempotencyKey: `details-received:${projectId}`,
      payload: { projectId, firstDraft: firstDraftDay(now) },
      sendAt: ackSendTime(now),
    });
    await enqueueTask(db, {
      type: TASK_TYPES.writeBrief,
      agent: "strategist",
      entityType: "project",
      entityId: projectId,
      payload: { requirementsId: saved.id },
      idempotencyKey: `brief:${saved.id}`,
    });
  }
  return { ...check, ...saved };
}

/**
 * Save the Strategist's brief. It must parse, pass the provenance and default checks, and be
 * built from the current requirements. A valid brief starts the build when the policy gate
 * and deposit allow it (transitionProject enforces both, as does the database).
 */
export async function saveBrief(db: Db, projectId: string, requirementsId: string, input: unknown, actor: string): Promise<{ id: string; version: number }> {
  const parsed = BriefSchema.safeParse(input);
  if (!parsed.success) throw new ValidationError("Brief is not valid", parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })));

  const req = await latestRequirements(db, projectId);
  if (!req) throw new ValidationError("No requirements saved for this project", []);
  if (req.id !== requirementsId) throw new ValidationError("The requirements changed while the brief was being written; write it again from the latest version", []);
  if (!req.complete) throw new ValidationError("Requirements are incomplete", (req.missing as string[]).map((m) => ({ message: m })));

  const issues: BriefIssue[] = validateBrief(parsed.data, req.data);
  if (issues.length) throw new ValidationError(`Brief has ${issues.length} issue(s)`, issues);

  const p = await projectRow(db, projectId);
  if (p.status !== "brief") throw new ValidationError(`Project is in "${p.status}", not "brief"`, []);

  const saved = await db.transaction(async (tx) => {
    const version = await nextVersion(tx, schema.briefs, projectId);
    const [row] = await tx.insert(schema.briefs).values({ projectId, requirementsId, version, data: parsed.data, createdBy: actor }).returning({ id: schema.briefs.id });
    await audit(tx, { actor, action: "brief.saved", entityType: "project", entityId: projectId, data: { version } });
    return { id: row!.id, version };
  });

  await transitionProject(db, projectId, "building", actor);
  await enqueueTask(db, { type: TASK_TYPES.build, agent: "builder", entityType: "project", entityId: projectId, payload: { briefId: saved.id }, idempotencyKey: `build:${saved.id}:1` });
  return saved;
}

/** Record that a Builder session has started. Attempt numbers are per project. */
/**
 * Whether a queued build may still run. Every build is queued with the project at "building";
 * if the owner has since held (escalated) or cancelled it, the build is skipped before anything
 * is spent. Resuming the project to "building" queues a fresh one.
 */
export async function buildMayRun(db: Executor, projectId: string, taskId: string, actor: string): Promise<boolean> {
  const [p] = await db.select({ status: schema.projects.status }).from(schema.projects).where(eq(schema.projects.id, projectId));
  if (p?.status === "building") return true;
  await audit(db, { actor, action: "build.skipped", entityType: "project", entityId: projectId, data: { taskId, status: p?.status ?? null } });
  return false;
}

export async function startBuild(
  db: Executor,
  projectId: string,
  briefId: string,
  sessionId: string | null,
  actor: string,
  revisionId: string | null = null,
): Promise<{ id: string; attempt: number }> {
  const [row] = await db.select({ n: sql<number>`coalesce(max(${schema.builds.attempt}), 0)` }).from(schema.builds).where(eq(schema.builds.projectId, projectId));
  const attempt = Number(row?.n ?? 0) + 1;
  const [b] = await db.insert(schema.builds).values({ projectId, briefId, attempt, sessionId, revisionId }).returning({ id: schema.builds.id });
  await audit(db, { actor, action: "build.started", entityType: "project", entityId: projectId, data: { buildId: b!.id, attempt, sessionId } });
  return { id: b!.id, attempt };
}

export async function attachBuildSession(db: Executor, buildId: string, sessionId: string): Promise<void> {
  await db.update(schema.builds).set({ sessionId }).where(eq(schema.builds.id, buildId));
}

/** A build attempt hit a transient error (network, API outage); the task will retry with a new attempt. */
export async function abandonBuild(db: Executor, buildId: string, error: string, actor: string): Promise<void> {
  const [b] = await db
    .update(schema.builds)
    .set({ status: "abandoned", error: error.slice(0, 2000), finishedAt: new Date() })
    .where(and(eq(schema.builds.id, buildId), eq(schema.builds.status, "running")))
    .returning({ projectId: schema.builds.projectId });
  if (b) await audit(db, { actor, action: "build.abandoned", entityType: "project", entityId: b.projectId, data: { buildId, error: error.slice(0, 500) } });
}

/**
 * Before a build task (re)starts: any build of this project still marked running belongs to a
 * worker that died mid-build (its task lease ran out and was reclaimed). Close it, so the
 * dashboard never shows a ghost build. Its remote session stops at its own iteration limit.
 */
export async function abandonStaleBuilds(db: Executor, projectId: string, actor: string): Promise<number> {
  const stale = await db
    .select({ id: schema.builds.id })
    .from(schema.builds)
    .where(and(eq(schema.builds.projectId, projectId), eq(schema.builds.status, "running")));
  for (const b of stale) await abandonBuild(db, b.id, "The worker stopped during this build; it was restarted", actor);
  return stale.length;
}

export async function buildRow(db: Executor, buildId: string) {
  const [b] = await db.select().from(schema.builds).where(eq(schema.builds.id, buildId));
  if (!b) throw new NotFoundError("build", buildId);
  return b;
}

/** A build produced a preview: the project moves to preview, then QA is queued. */
export async function finishBuild(
  db: Db,
  buildId: string,
  result: { ok: true; repo?: string; commitSha?: string; previewUrl: string; artifactKey?: string; outOfScope?: string[] } | { ok: false; error: string },
  actor: string,
): Promise<void> {
  const [b] = await db.select().from(schema.builds).where(eq(schema.builds.id, buildId));
  if (!b) throw new NotFoundError("build", buildId);
  if (b.status !== "running") return;

  if (!result.ok) {
    await db.update(schema.builds).set({ status: "failed", error: result.error, finishedAt: new Date() }).where(eq(schema.builds.id, buildId));
    await audit(db, { actor, action: "build.failed", entityType: "project", entityId: b.projectId, data: { buildId, error: result.error } });
    await transitionProject(db, b.projectId, "escalated", actor);
    return;
  }

  await db
    .update(schema.builds)
    .set({
      status: "succeeded",
      repo: result.repo ?? null,
      commitSha: result.commitSha ?? null,
      previewUrl: result.previewUrl,
      artifactKey: result.artifactKey ?? null,
      outOfScope: result.outOfScope?.length ? result.outOfScope : null,
      finishedAt: new Date(),
    })
    .where(eq(schema.builds.id, buildId));
  if (result.outOfScope?.length) {
    await raiseEscalation(db, {
      kind: "out_of_scope",
      summary: `The customer asked for ${result.outOfScope.length} change(s) outside what they paid for: ${result.outOfScope.join("; ").slice(0, 400)}. Quote a variation if they want them.`,
      dedupeKey: `out_of_scope:${buildId}`,
      entityType: "project",
      entityId: b.projectId,
    });
  }
  await audit(db, { actor, action: "build.succeeded", entityType: "project", entityId: b.projectId, data: { buildId, previewUrl: result.previewUrl } });
  await transitionProject(db, b.projectId, "preview", actor);
  await transitionProject(db, b.projectId, "qa", actor);
  await enqueueTask(db, { type: TASK_TYPES.runQa, agent: "qa", entityType: "project", entityId: b.projectId, payload: { buildId }, idempotencyKey: `qa:${buildId}` });
}

export interface QaFindingInput {
  ruleId: string;
  severity: "blocker" | "standard";
  level: "fail" | "warn";
  source: "static" | "browser" | "review" | "brief";
  page?: string;
  viewport?: string;
  message: string;
  evidence?: string;
  selector?: string;
  screenshotKey?: string;
}

/**
 * Record a QA run against a build. The verdict is recomputed here from the findings, never
 * taken from the agent: zero blocker fails and at most 5 distinct standard fails per page (D3).
 * Passing moves the project to qa_passed; failing sends it back to the Builder with the
 * findings, and the fifth failure escalates (transitionProject counts the loops).
 */
export async function recordQaRun(
  db: Db,
  buildId: string,
  input: { rubricVersion: string; findings: QaFindingInput[]; report: unknown; maxStandardPerPage?: number },
  actor: string,
): Promise<{ id: string; verdict: "pass" | "fail"; projectStatus: string }> {
  const [b] = await db.select().from(schema.builds).where(eq(schema.builds.id, buildId));
  if (!b) throw new NotFoundError("build", buildId);

  const verdict = qaVerdict(input.findings, input.maxStandardPerPage ?? 5);

  const id = await db.transaction(async (tx) => {
    const [run] = await tx
      .insert(schema.qaRuns)
      .values({ buildId, verdict: verdict.verdict, blockers: verdict.blockers, standardFailures: verdict.standard, rubricVersion: input.rubricVersion, report: input.report as object })
      .returning({ id: schema.qaRuns.id });
    if (input.findings.length) {
      await tx.insert(schema.qaFindings).values(
        input.findings.map((f) => ({
          qaRunId: run!.id,
          ruleId: f.ruleId,
          severity: f.severity,
          level: f.level,
          source: f.source,
          page: f.page ?? null,
          viewport: f.viewport ?? null,
          message: f.message,
          evidence: f.evidence ?? null,
          selector: f.selector ?? null,
          screenshotKey: f.screenshotKey ?? null,
        })),
      );
    }
    await audit(tx, { actor, action: "qa.recorded", entityType: "project", entityId: b.projectId, data: { buildId, ...verdict } });
    return run!.id;
  });

  let status: string;
  if (verdict.verdict === "pass") {
    status = await transitionProject(db, b.projectId, "qa_passed", actor);
    if (status === "qa_passed") status = await startClientReview(db, b.projectId, buildId, actor);
  } else {
    await transitionProject(db, b.projectId, "qa_failed", actor);
    status = await transitionProject(db, b.projectId, "building", actor);
    if (status === "building") {
      await enqueueTask(db, {
        type: TASK_TYPES.build,
        agent: "builder",
        entityType: "project",
        entityId: b.projectId,
        payload: { briefId: b.briefId, fixQaRunId: id },
        idempotencyKey: `build:fix:${id}`,
      });
    }
  }
  return { id, verdict: verdict.verdict, projectStatus: status };
}

export function qaVerdict(findings: Pick<QaFindingInput, "ruleId" | "severity" | "level" | "page">[], maxStandardPerPage: number) {
  const fails = findings.filter((f) => f.level === "fail");
  const blockers = new Set(fails.filter((f) => f.severity === "blocker").map((f) => `${f.page ?? "*"}|${f.ruleId}`)).size;
  const perPage = new Map<string, Set<string>>();
  for (const f of fails.filter((x) => x.severity === "standard")) {
    const k = f.page ?? "*";
    if (!perPage.has(k)) perPage.set(k, new Set());
    perPage.get(k)!.add(f.ruleId);
  }
  const standard = [...perPage.values()].reduce((n, s) => n + s.size, 0);
  const worstPage = Math.max(0, ...[...perPage.values()].map((s) => s.size));
  return { verdict: (blockers === 0 && worstPage <= maxStandardPerPage ? "pass" : "fail") as "pass" | "fail", blockers, standard };
}

/** The findings of a QA run, for the Builder's fix pass. */
export async function qaFindingsFor(db: Executor, qaRunId: string) {
  return db.select().from(schema.qaFindings).where(and(eq(schema.qaFindings.qaRunId, qaRunId), eq(schema.qaFindings.level, "fail")));
}
