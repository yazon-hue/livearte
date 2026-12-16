import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { and, eq, inArray, lt, or, isNull } from "drizzle-orm";
import { schema, type Db } from "@livearte/db";
import {
  buildRow,
  domainFailed,
  domainPurchaseDecision,
  enqueueOutbox,
  latestRequirements,
  markPublished,
  monitorsDue,
  recordDomainHosting,
  recordMonitorCheck,
  recordTicketAnswer,
  raiseEscalation,
  TASK_TYPES,
  ticketContext,
  updateDomain,
  type RegistrantInput,
  type Task,
} from "@livearte/core";
import { answerTicket, claudeCaller, MissingCredentialError, type ModelCaller } from "@livearte/agents";
import {
  cloudflarePagesDomains,
  deployProduction,
  MissingIntegrationError,
  pagesProjectName,
  porkbunRegistrar,
  productionUrl,
  r2Store,
  RegistrarError,
  type AssetStore,
  type DomainRegistrar,
  type PagesDomains,
} from "@livearte/integrations";
import { describeUnfinished, unfinishedContent } from "@livearte/qa";
import type { TaskHandler } from "./dispatcher";

/** What aftercare needs from the outside world. Production wires the real services. */
export interface AftercareDeps {
  call: ModelCaller;
  store: AssetStore;
  publish: (siteDir: string, project: string) => Promise<string>;
  registrar: DomainRegistrar;
  pages: PagesDomains;
  /** One uptime probe. */
  probe: (url: string) => Promise<{ ok: boolean; statusCode?: number; error?: string }>;
}

export async function probeUrl(url: string, fetchImpl: typeof fetch = fetch): Promise<{ ok: boolean; statusCode?: number; error?: string }> {
  try {
    const res = await fetchImpl(url, { method: "GET", redirect: "follow", signal: AbortSignal.timeout(15_000), headers: { "user-agent": "Livearte uptime check" } });
    await res.body?.cancel();
    return { ok: res.status < 500 && res.status !== 404, statusCode: res.status };
  } catch (err) {
    return { ok: false, error: (err as Error).name === "TimeoutError" ? "timed out after 15 seconds" : (err as Error).message };
  }
}

export function productionAftercare(db: Db): AftercareDeps {
  return { call: claudeCaller(db), store: r2Store(), publish: deployProduction, registrar: porkbunRegistrar(), pages: cloudflarePagesDomains(), probe: (u) => probeUrl(u) };
}

async function pagesProject(db: Db, projectId: string): Promise<string> {
  const req = await latestRequirements(db, projectId);
  if (!req) throw new Error(`Project ${projectId} has no requirements`);
  return pagesProjectName(req.data.business.tradingName, projectId);
}

async function guard<T>(db: Db, task: Task, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof MissingCredentialError || err instanceof MissingIntegrationError) {
      await raiseEscalation(db, { kind: "missing_credential", summary: `${err.message}. Work on ${task.type} is waiting for it.`, dedupeKey: `credential:${err.variable}` });
    }
    throw err;
  }
}

/** Register a paid-for domain in the customer's name, then point it at the site. */
async function registerDomain(db: Db, deps: AftercareDeps, domain: typeof schema.domains.$inferSelect, target: string): Promise<boolean> {
  const actor = "agent:delivery";
  if (domain.status === "requested") {
    const quote = await deps.registrar.check(domain.name);
    if (!quote.available) {
      await domainFailed(db, domain.id, "the name has been taken since the customer chose it; ask them for another", actor);
      return false;
    }
    const decision = await domainPurchaseDecision(db, domain.id, quote.priceUsdCents);
    if (!decision.allowed) {
      await domainFailed(db, domain.id, `not bought automatically: ${decision.reason}. Buy it yourself or agree another name`, actor);
      return false;
    }
    await updateDomain(db, domain.id, { status: "registering", costUsdCents: quote.priceUsdCents }, actor);
    try {
      const { orderRef } = await deps.registrar.register(domain.name, quote.priceUsdCents!);
      const now = new Date();
      await updateDomain(db, domain.id, { status: "registered", orderRef, registeredAt: now, expiresAt: new Date(now.getTime() + 365 * 86_400_000) }, actor);
    } catch (err) {
      if (err instanceof RegistrarError) {
        const hint = err.code === "INSUFFICIENT_FUNDS" ? "the Porkbun account needs topping up from customer payments" : err.message;
        await domainFailed(db, domain.id, hint, actor);
        return false;
      }
      throw err;
    }
  }
  const r = domain.registrant as RegistrantInput | null;
  if (r) await deps.registrar.setRegistrant(domain.name, r);
  await deps.registrar.addCname(domain.name, "www", target);
  await deps.registrar.forwardApex(domain.name, `https://www.${domain.name}`);
  return true;
}

export function aftercareHandlers(deps: AftercareDeps): Record<string, TaskHandler> {
  return {
    /** Put the approved build on the production address. */
    [TASK_TYPES.publish]: (task, { db }) =>
      guard(db, task, async () => {
        const projectId = task.entityId!;
        const { buildId } = task.payload as { buildId: string };
        const build = await buildRow(db, buildId);
        if (!build.artifactKey) throw new Error(`Build ${buildId} has no stored site to publish`);
        const dir = mkdtempSync(join(tmpdir(), "la-publish-"));
        writeFileSync(join(dir, "site.tar.gz"), await deps.store.get(`${build.artifactKey}/site.tar.gz`));
        mkdirSync(join(dir, "site"));
        // Relative paths: GNU tar would read "C:\\..." as a remote host on Windows.
        execFileSync("tar", ["-xzf", "site.tar.gz", "-C", "site"], { cwd: dir });
        // A preview may show photo spaces and [CLIENT TO SUPPLY] markers; a live site never does.
        const unfinished = unfinishedContent(join(dir, "site"));
        if (unfinished.length) {
          const what = describeUnfinished(unfinished);
          await raiseEscalation(db, {
            kind: "site_unfinished",
            summary: `Not published: build ${buildId} still has ${what}. Fill them with the customer's photos and details (or agreed stock photos), rebuild, then publish.`,
            dedupeKey: `unfinished:${buildId}`,
            entityType: "project",
            entityId: projectId,
          });
          return { held: true, unfinished };
        }
        const url = await deps.publish(join(dir, "site"), await pagesProject(db, projectId));
        const r = await markPublished(db, projectId, { buildId, url }, "agent:delivery");
        return { url, ...r };
      }),

    /** Buy (if paid for) and connect the customer's domain; the sweep then watches it go active. */
    [TASK_TYPES.connectDomain]: (task, { db }) =>
      guard(db, task, async () => {
        const { domainId } = task.payload as { domainId: string };
        const [domain] = await db.select().from(schema.domains).where(eq(schema.domains.id, domainId));
        if (!domain || ["active", "failed"].includes(domain.status)) return { skipped: domain?.status ?? "missing" };
        const project = await pagesProject(db, domain.projectId);
        const target = new URL(productionUrl(project)).host;
        if (domain.mode === "register" && !(await registerDomain(db, deps, domain, target))) return { failed: true };
        const cf = await deps.pages.add(project, `www.${domain.name}`);
        await updateDomain(db, domainId, { status: "connecting", hostingStatus: cf.status, hostingDetail: cf.detail ?? null }, "agent:delivery");
        if (domain.mode === "existing") {
          await enqueueOutbox(db, { kind: "email.domain_dns", idempotencyKey: `domain-dns:${domainId}`, payload: { projectId: domain.projectId, target } });
        }
        return { status: await recordDomainHosting(db, domainId, cf, "agent:delivery") };
      }),

    /** A customer's help request: the Delivery agent answers, starts a care change, or passes it to you. */
    [TASK_TYPES.answerTicket]: (task, { db }) =>
      guard(db, task, async () => {
        const { ticketId } = task.payload as { ticketId: string };
        const c = await ticketContext(db, ticketId);
        if (c.ticket.status !== "open") return { skipped: c.ticket.status };
        const [plan] = await db.select().from(schema.priceBook).where(eq(schema.priceBook.code, "care"));
        const answer = await answerTicket(
          deps.call,
          {
            projectId: c.project.id,
            subject: c.ticket.subject,
            body: c.ticket.body,
            facts: {
              liveUrl: c.project.liveUrl,
              onCarePlan: Boolean(c.carePlan),
              carePlanIncludes: (plan?.inclusions as string[] | undefined) ?? [],
              domain: c.domain ? { name: c.domain.name, status: c.domain.status } : null,
            },
          },
          task.id,
        );
        return { outcome: await recordTicketAnswer(db, ticketId, answer, "agent:delivery") };
      }),
  };
}

/** Every five minutes: check each live site, and each domain still waiting on DNS (at most every 15 minutes). */
export async function runAftercareSweep(db: Db, deps: AftercareDeps): Promise<{ checked: number; down: number; domains: number }> {
  let down = 0;
  const monitors = await monitorsDue(db);
  for (const m of monitors) {
    const r = await recordMonitorCheck(db, m.projectId, await deps.probe(m.url));
    if (r === "went_down" || r === "down") down++;
  }
  const waiting = await db
    .select()
    .from(schema.domains)
    .where(
      and(
        inArray(schema.domains.status, ["connecting", "awaiting_dns"]),
        or(isNull(schema.domains.lastCheckedAt), lt(schema.domains.lastCheckedAt, new Date(Date.now() - 15 * 60_000))),
      ),
    );
  for (const d of waiting) {
    try {
      const cf = await deps.pages.get(await pagesProject(db, d.projectId), `www.${d.name}`);
      await recordDomainHosting(db, d.id, cf, "system:sweep");
    } catch (err) {
      if (err instanceof MissingIntegrationError) throw err;
      await updateDomain(db, d.id, { lastCheckedAt: new Date(), hostingDetail: (err as Error).message.slice(0, 300) }, "system:sweep");
    }
  }
  return { checked: monitors.length, down, domains: waiting.length };
}
