import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Db } from "@livearte/db";
import {
  buildMayRun,
  abandonBuild,
  abandonStaleBuilds,
  attachBuildSession,
  buildArtifactKey,
  buildRow,
  finishBuild,
  latestBrief,
  latestPassingBuild,
  latestRequirements,
  latestStoredBuild,
  projectAssetFiles,
  qaContextFrom,
  raiseEscalation,
  recordQaRun,
  revisionRequestRow,
  startBuild,
  TASK_TYPES,
  type QaFindingInput,
  type Task,
} from "@livearte/core";
import {
  BuildFailedError,
  claudeCaller,
  MissingCredentialError,
  reviewSite,
  runBuild,
  writeBrief,
  type BuildRun,
  type ModelCaller,
} from "@livearte/agents";
import { BROWSER_IMPLEMENTED, checkSite, loadPageFromUrl, parsePage, runBrowserChecks, withBrowserFindings } from "@livearte/qa";
import { deployPreview, MissingIntegrationError, pagesProjectName, r2Store, type AssetStore } from "@livearte/integrations";
import type { TaskHandler } from "./dispatcher";

/** What the pipeline needs from the outside world. Production wires the real services. */
export interface PipelineDeps {
  call: ModelCaller;
  build: (db: Db, args: Parameters<typeof runBuild>[1]) => Promise<BuildRun>;
  deploy: (siteDir: string, project: string, branch: string) => Promise<string>;
  /** Private storage for customer files and build archives (Cloudflare R2). */
  store: AssetStore;
}

export function productionDeps(db: Db): PipelineDeps {
  return { call: claudeCaller(db), build: (d, a) => runBuild(d, a), deploy: deployPreview, store: r2Store() };
}

const extOf = (filename: string, mime: string) => /\.([a-z0-9]{2,5})$/i.exec(filename)?.[1]?.toLowerCase() ?? mime.split("/")[1] ?? "bin";

/** Everything a build session starts from: the customer's files, and the last build's source for a fix or change. */
async function buildInputs(db: Db, store: AssetStore, projectId: string, p: { fixQaRunId?: string; revisionId?: string }) {
  const dir = mkdtempSync(join(tmpdir(), "la-inputs-"));
  const assets = [];
  for (const a of await projectAssetFiles(db, projectId)) {
    const name = `${a.id}.${extOf(a.filename, a.mime)}`;
    writeFileSync(join(dir, name), await store.get(a.storageKey));
    assets.push({ name, file: join(dir, name) });
  }
  let previousSource: string | undefined;
  if (p.fixQaRunId || p.revisionId) {
    // A change starts from what the customer reviewed; a fix pass from the build that failed.
    const from = p.revisionId ? await latestPassingBuild(db, projectId) : await latestStoredBuild(db, projectId);
    // The Builder doesn't always leave its source; a fix pass then works from the brief and findings.
    const source = from?.artifactKey ? await store.get(`${from.artifactKey}/source.tar.gz`).catch(() => undefined) : undefined;
    if (source) {
      previousSource = join(dir, "current-source.tar.gz");
      writeFileSync(previousSource, source);
    } else if (p.revisionId) {
      throw new Error("The reviewed build's source isn't in storage, so a change can't start from it");
    }
  }
  const r = p.revisionId ? await revisionRequestRow(db, p.revisionId) : undefined;
  const revision = r ? { id: r.id, kind: r.kind, round: r.round, changes: r.changes } : undefined;
  return { assets, previousSource, revision };
}

/** Keep the build's archives, so the approved one can be published unchanged and changes can start from it. */
async function storeBuild(store: AssetStore, projectId: string, buildId: string, run: BuildRun): Promise<string | undefined> {
  if (!run.siteArchive) return undefined;
  const key = buildArtifactKey(projectId, buildId);
  await store.put(`${key}/site.tar.gz`, readFileSync(run.siteArchive), "application/gzip");
  if (run.sourceArchive) await store.put(`${key}/source.tar.gz`, readFileSync(run.sourceArchive), "application/gzip");
  return key;
}

const BROWSER_RULES = new Set<string>(BROWSER_IMPLEMENTED);

/**
 * Missing keys or accounts become one owner escalation (deduplicated) and the task retries
 * later with backoff, so work resumes on its own once the credential is added.
 */
async function guardCredentials<T>(db: Db, task: Task, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof MissingCredentialError || err instanceof MissingIntegrationError) {
      await raiseEscalation(db, {
        kind: "missing_credential",
        summary: `${err.message}. Work on ${task.type} is waiting for it.`,
        dedupeKey: `credential:${err.variable}`,
      });
    }
    throw err;
  }
}

export function pipelineHandlers(deps: PipelineDeps): Record<string, TaskHandler> {
  return {
    [TASK_TYPES.writeBrief]: (task, { db }) => guardCredentials(db, task, () => writeBrief(db, deps.call, task.entityId!, task.id)),

    [TASK_TYPES.build]: (task, { db }) =>
      guardCredentials(db, task, async () => {
        const projectId = task.entityId!;
        const p = task.payload as { briefId: string; fixQaRunId?: string; revisionId?: string };
        // Held or cancelled since it was queued: stop here, before anything is spent.
        if (!(await buildMayRun(db, projectId, task.id, "agent:builder"))) return { skipped: true };
        // Storage holds the photos and keeps the result: without it, stop before spending anything.
        deps.store.ready?.();
        const inputs = await buildInputs(db, deps.store, projectId, p);
        await abandonStaleBuilds(db, projectId, "agent:builder");
        const build = await startBuild(db, projectId, p.briefId, null, "agent:builder", p.revisionId ?? null);
        let run: BuildRun;
        try {
          run = await deps.build(db, {
            projectId,
            buildId: build.id,
            fixQaRunId: p.fixQaRunId,
            ...inputs,
            taskId: task.id,
            onSession: (id) => attachBuildSession(db, build.id, id),
          });
        } catch (err) {
          if (err instanceof BuildFailedError) {
            await finishBuild(db, build.id, { ok: false, error: err.message }, "agent:builder");
            return { buildId: build.id, failed: err.message };
          }
          await abandonBuild(db, build.id, (err as Error).message, "agent:builder");
          throw err;
        }
        const req = await latestRequirements(db, projectId);
        try {
          const url = await deps.deploy(run.siteDir, pagesProjectName(req!.data.business.tradingName, projectId), `build-${build.attempt}`);
          const artifactKey = await storeBuild(deps.store, projectId, build.id, run);
          await finishBuild(db, build.id, { ok: true, previewUrl: url, artifactKey, outOfScope: run.outOfScope }, "agent:builder");
          return { buildId: build.id, previewUrl: url, sessionId: run.sessionId };
        } catch (err) {
          await abandonBuild(db, build.id, `Preview deploy failed: ${(err as Error).message}`, "agent:builder");
          throw err;
        }
      }),

    [TASK_TYPES.runQa]: (task, { db }) =>
      guardCredentials(db, task, async () => {
        const { buildId } = task.payload as { buildId: string };
        const build = await buildRow(db, buildId);
        const brief = await latestBrief(db, build.projectId);
        const req = await latestRequirements(db, build.projectId);
        if (!build.previewUrl || !brief || !req) throw new Error(`Build ${buildId} has no preview or brief`);
        const base = build.previewUrl.replace(/\/$/, "");
        const ctx = qaContextFrom(req.data, brief.data);

        // 1. Static rules on the served HTML and CSS.
        const inputs = [];
        for (const pg of brief.data.pages) inputs.push({ ...(await loadPageFromUrl(base + pg.path, pg.kind)), path: pg.path, kind: pg.kind });
        const staticReport = checkSite(inputs, ctx);

        // 2. Browser rules at three viewports, with screenshots for the review.
        const shots = mkdtempSync(join(tmpdir(), "la-qa-"));
        const browser = await runBrowserChecks(base, brief.data.pages.map((pg) => ({ path: pg.path, kind: pg.kind })), ctx, { screenshotDir: shots });
        const report = withBrowserFindings(staticReport, browser, BROWSER_IMPLEMENTED);

        // 3. The QA agent's review of copy, provenance and visual judgement.
        const review = await reviewSite(
          deps.call,
          {
            projectId: build.projectId,
            brief: brief.data,
            requirements: req.data,
            pages: inputs.map((i) => ({ path: i.path, text: parsePage(i).text })),
            screenshots: browser.screenshots.filter((s) => s.viewport !== "tablet"),
          },
          task.id,
        );

        const findings: QaFindingInput[] = [
          ...report.pages.flatMap((pg) =>
            pg.findings.map((f) => ({
              ruleId: f.ruleId,
              severity: f.severity,
              level: f.level,
              source: BROWSER_RULES.has(f.ruleId) ? ("browser" as const) : ("static" as const),
              page: pg.path,
              viewport: f.viewport,
              message: f.message,
              evidence: f.evidence?.join(" | "),
            })),
          ),
          ...report.site.map((f) => ({ ruleId: f.ruleId, severity: f.severity, level: f.level, source: "static" as const, message: f.message, evidence: f.evidence?.join(" | ") })),
          ...review.findings,
        ];
        const result = await recordQaRun(
          db,
          buildId,
          { rubricVersion: report.rubricVersion, findings, report: { ...report, review: { summary: review.summary, rejected: review.rejected }, metrics: browser.metrics } },
          "agent:qa",
        );
        return result;
      }),
  };
}
