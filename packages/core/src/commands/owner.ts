import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { latestBrief } from "./delivery";
import { schema, type Db, type Executor } from "@livearte/db";
import { NotFoundError, PolicyError } from "../errors";
import { ValidationError } from "./delivery";
import { AGENTS, fundingPhase, pauseAgent, resumeAgent, type AgentName } from "../ops/agents";
import { MAX_TEST_ALLOWANCE_PENCE } from "../policy/gate";
import { audit } from "../ops/audit";
import { enqueueTask, retryStoppedTask } from "../ops/tasks";
import { resolveEscalation } from "../ops/escalations";
import { assertOwner } from "../ops/roles";
import { TASK_TYPES } from "./delivery";
import { transitionProject } from "./projects";

/**
 * The owner's controls on the dashboard: prices, claims, running costs and agent switches.
 * Every one checks the actor is the owner, so no agent can change a rule or a price.
 */

const issue = (path: string, message: string) => ({ path, message });

/** Change a price book entry. Quotes already sent keep their own lines, so only new quotes change. */
export async function updatePriceBookEntry(
  db: Executor,
  code: string,
  input: { name?: string; description?: string; pricePence?: number; depositBp?: number; active?: boolean },
  actor: string,
): Promise<void> {
  assertOwner(actor, "change prices");
  const [current] = await db.select().from(schema.priceBook).where(eq(schema.priceBook.code, code));
  if (!current) throw new NotFoundError("price book entry", code);
  const issues = [];
  if (input.name !== undefined && !input.name.trim()) issues.push(issue("name", "Give it a name"));
  if (input.pricePence !== undefined && (!Number.isInteger(input.pricePence) || input.pricePence < 100 || input.pricePence > 2_000_000))
    issues.push(issue("pricePence", "Price must be between £1 and £20,000"));
  if (input.depositBp !== undefined && (!Number.isInteger(input.depositBp) || input.depositBp < 1000 || input.depositBp > 10_000))
    issues.push(issue("depositBp", "Deposit must be between 10% and 100%"));
  if (issues.length) throw new ValidationError("That price isn't valid", issues);
  const next = {
    name: input.name?.trim() ?? current.name,
    description: input.description?.trim() ?? current.description,
    pricePence: input.pricePence ?? current.pricePence,
    depositBp: input.depositBp ?? current.depositBp,
    active: input.active ?? current.active,
    updatedAt: new Date(),
  };
  await db.update(schema.priceBook).set(next).where(eq(schema.priceBook.code, code));
  await audit(db, { actor, action: "price_book.update", data: { code, from: { pricePence: current.pricePence, depositBp: current.depositBp, active: current.active }, to: next } });
}

/** Add or change a claim the Sales agent may make. Each must be true and checkable. */
export async function saveClaim(db: Executor, id: string, input: { text: string; active: boolean }, actor: string): Promise<void> {
  assertOwner(actor, "change what the agents may claim");
  if (id.startsWith("price:")) throw new ValidationError("Price claims come from the price book", [issue("id", "Change the price book instead")]);
  if (!/^[a-z][a-z0-9_]{1,40}$/.test(id)) throw new ValidationError("Bad claim name", [issue("id", "Use lower-case letters, numbers and _")]);
  const text = input.text.trim();
  if (text.length < 10 || text.length > 400) throw new ValidationError("Claim text must be 10–400 characters", [issue("text", "10–400 characters")]);
  await db
    .insert(schema.claims)
    .values({ id, text, active: input.active })
    .onConflictDoUpdate({ target: schema.claims.id, set: { text, active: input.active } });
  await audit(db, { actor, action: "claims.save", data: { id, text, active: input.active } });
}

export async function listClaims(db: Executor) {
  return db.select().from(schema.claims).orderBy(asc(schema.claims.id));
}

export const RUNNING_COST_CATEGORIES = ["infrastructure", "email", "apis", "software", "other"] as const;

/** A monthly cost the system can't see for itself (Railway, Workspace, domains). */
export async function saveRunningCost(
  db: Executor,
  input: { id?: string; label: string; category: (typeof RUNNING_COST_CATEGORIES)[number]; monthlyPence: number; active?: boolean },
  actor: string,
): Promise<string> {
  assertOwner(actor, "change running costs");
  const label = input.label.trim();
  const issues = [];
  if (!label || label.length > 80) issues.push(issue("label", "Name it (up to 80 characters)"));
  if (!RUNNING_COST_CATEGORIES.includes(input.category)) issues.push(issue("category", "Pick a category"));
  if (!Number.isInteger(input.monthlyPence) || input.monthlyPence < 0 || input.monthlyPence > 1_000_000) issues.push(issue("monthlyPence", "Between £0 and £10,000 a month"));
  if (issues.length) throw new ValidationError("That cost isn't valid", issues);
  const values = { label, category: input.category, monthlyPence: input.monthlyPence, active: input.active ?? true, updatedAt: new Date() };
  const [row] = input.id
    ? await db.update(schema.runningCosts).set(values).where(eq(schema.runningCosts.id, input.id)).returning()
    : await db.insert(schema.runningCosts).values(values).returning();
  if (!row) throw new NotFoundError("running cost", String(input.id));
  await audit(db, { actor, action: "running_costs.save", data: { id: row.id, ...values } });
  return row.id;
}

export async function listRunningCosts(db: Executor) {
  return db.select().from(schema.runningCosts).orderBy(desc(schema.runningCosts.active), asc(schema.runningCosts.label));
}

function agentName(agent: string): AgentName {
  if (!(AGENTS as readonly string[]).includes(agent)) throw new ValidationError("Unknown agent", [issue("agent", agent)]);
  return agent as AgentName;
}

/** Pause or restart an agent from the dashboard. */
export async function setAgentEnabled(db: Executor, agent: string, enabled: boolean, actor: string): Promise<void> {
  assertOwner(actor, "pause or restart agents");
  const a = agentName(agent);
  if (enabled) await resumeAgent(db, a, actor);
  else await pauseAgent(db, a, "paused by you", actor);
}

/**
 * An agent's daily spending cap. It can't exceed £100 a day; the funding rule (customers pay for
 * the AI) still applies on top, so a higher cap never spends money that hasn't come in.
 */
export async function setAgentDailyCap(db: Executor, agent: string, capPence: number, actor: string): Promise<void> {
  assertOwner(actor, "change agent spending caps");
  const a = agentName(agent);
  if (!Number.isInteger(capPence) || capPence < 0 || capPence > 10_000) throw new ValidationError("Cap must be between £0 and £100 a day", [issue("capPence", "£0–£100")]);
  await db.update(schema.agentConfig).set({ dailyCapPence: capPence, updatedAt: new Date() }).where(eq(schema.agentConfig.agent, a));
  await audit(db, { actor, action: "agent.cap", data: { agent: a, capPence } });
}

/**
 * The owner's AI allowance for the test run (owner decision, 14 Dec 2026: at most £15). It can
 * only be set before the first live payment; after that the business runs on customer money only.
 */
export async function setTestAllowance(db: Executor, pence: number, actor: string): Promise<void> {
  assertOwner(actor, "set the test run allowance");
  if (!Number.isInteger(pence) || pence < 0 || pence > MAX_TEST_ALLOWANCE_PENCE)
    throw new ValidationError("The test allowance must be between £0 and £15", [issue("testAllowancePence", "£0–£15")]);
  if ((await fundingPhase(db)).liveSince) throw new PolicyError("NOT_ALLOWED", "You're live: AI is paid only from customer money now");
  await db
    .insert(schema.policySettings)
    .values({ key: "test_allowance_pence", value: pence })
    .onConflictDoUpdate({ target: schema.policySettings.key, set: { value: pence, updatedAt: new Date() } });
  await audit(db, { actor, action: "funding.test_allowance", data: { pence } });
}

export async function listSuppressions(db: Executor, limit = 200) {
  return db.select().from(schema.suppressionList).orderBy(desc(schema.suppressionList.createdAt)).limit(limit);
}

/* ───────────────────────────── Project interventions ───────────────────────────── */

/** Stop a project for the owner to look at: it leaves the agents' hands until moved on. */
export async function holdProject(db: Db, projectId: string, actor: string): Promise<void> {
  assertOwner(actor, "hold a project");
  await transitionProject(db, projectId, "escalated", actor);
}

/** Close a project for good (the customer cancelled). Refunds are done in Stripe by the owner. */
export async function cancelProject(db: Db, projectId: string, actor: string): Promise<void> {
  assertOwner(actor, "cancel a project");
  await transitionProject(db, projectId, "cancelled", actor);
}

/** Send a held project back into the workflow at a stage the workflow allows from "escalated". */
export async function resumeProject(db: Db, projectId: string, to: "requirements" | "brief" | "building" | "qa" | "client_review" | "final_payment", actor: string): Promise<void> {
  assertOwner(actor, "resume a project");
  await transitionProject(db, projectId, to, actor);
  // A held project's queued builds were skipped, so sending it back to building starts a new one.
  if (to === "building") {
    const [waiting] = await db
      .select({ id: schema.tasks.id })
      .from(schema.tasks)
      .where(and(eq(schema.tasks.entityId, projectId), eq(schema.tasks.type, TASK_TYPES.build), inArray(schema.tasks.status, ["queued", "running"])))
      .limit(1);
    if (waiting) return; // that one runs now the project is building again; never two at once
    const brief = await latestBrief(db, projectId);
    if (!brief) throw new PolicyError("NOT_ALLOWED", "There's no brief to build from yet. Send it back to brief instead.");
    await enqueueTask(db, {
      type: TASK_TYPES.build,
      agent: "builder",
      entityType: "project",
      entityId: projectId,
      payload: { briefId: brief.id },
      idempotencyKey: `build:resume:${projectId}:${Date.now()}`,
    });
  }
}

/** Try a stopped task again (after an outage, say). Its alert is closed; a new failure raises a new one. */
export async function retryTask(db: Db, taskId: string, actor: string): Promise<void> {
  assertOwner(actor, "retry a task");
  const t = await retryStoppedTask(db, taskId);
  if (!t) throw new PolicyError("NOT_ALLOWED", "That task isn't stopped, so there's nothing to retry");
  await resolveEscalation(db, `task:${t.id}`);
  await audit(db, { actor, action: "task.retried", entityType: t.entityType ?? "task", entityId: t.entityId ?? t.id, data: { taskId: t.id, type: t.type, lastError: t.lastError } });
}

/**
 * Run QA again on the latest build, for example after a rubric change. The project must be held
 * (or already waiting for QA): it then goes back through QA and on as normal.
 */
export async function rerunQa(db: Db, projectId: string, actor: string): Promise<void> {
  assertOwner(actor, "re-run QA");
  const [p] = await db.select().from(schema.projects).where(eq(schema.projects.id, projectId));
  if (!p) throw new NotFoundError("project", projectId);
  if (!["escalated", "qa"].includes(p.status)) throw new PolicyError("NOT_ALLOWED", "Hold the project first, then re-run QA");
  const [b] = await db.select().from(schema.builds).where(eq(schema.builds.projectId, projectId)).orderBy(desc(schema.builds.attempt)).limit(1);
  if (!b?.previewUrl) throw new PolicyError("NOT_ALLOWED", "There's no preview build to check yet");
  if (p.status === "escalated") await transitionProject(db, projectId, "qa", actor);
  // A QA run already waiting (say, for a retry after an outage) runs now instead: never two at once.
  const [waiting] = await db
    .update(schema.tasks)
    .set({ runAt: new Date(), payload: { buildId: b.id }, updatedAt: new Date() })
    .where(and(eq(schema.tasks.entityId, projectId), eq(schema.tasks.type, TASK_TYPES.runQa), eq(schema.tasks.status, "queued")))
    .returning({ id: schema.tasks.id });
  const [running] = waiting
    ? []
    : await db
        .select({ id: schema.tasks.id })
        .from(schema.tasks)
        .where(and(eq(schema.tasks.entityId, projectId), eq(schema.tasks.type, TASK_TYPES.runQa), eq(schema.tasks.status, "running")));
  if (!waiting && !running) {
    await enqueueTask(db, { type: TASK_TYPES.runQa, agent: "qa", entityType: "project", entityId: projectId, payload: { buildId: b.id }, idempotencyKey: `qa-rerun:${b.id}:${Date.now()}` });
  }
  await audit(db, { actor, action: "qa.rerun", entityType: "project", entityId: projectId, data: { buildId: b.id } });
}
