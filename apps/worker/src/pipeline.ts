import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Db } from "@livearte/db";
import {
  abandonBuild,
  attachBuildSession,
  buildRow,
  finishBuild,
  latestBrief,
  latestRequirements,
  qaContextFrom,
  raiseEscalation,
  recordQaRun,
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
import { deployPreview, MissingIntegrationError, pagesProjectName } from "@livearte/integrations";
import type { TaskHandler } from "./dispatcher";

/** What the pipeline needs from the outside world. Production wires the real services. */
export interface PipelineDeps {
  call: ModelCaller;
  build: (db: Db, args: Parameters<typeof runBuild>[1]) => Promise<BuildRun>;
  deploy: (siteDir: string, project: string, branch: string) => Promise<string>;
}

export function productionDeps(db: Db): PipelineDeps {
  return { call: claudeCaller(db), build: (d, a) => runBuild(d, a), deploy: deployPreview };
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
        const p = task.payload as { briefId: string; fixQaRunId?: string };
        const build = await startBuild(db, projectId, p.briefId, null, "agent:builder");
        let run: BuildRun;
        try {
          run = await deps.build(db, { projectId, buildId: build.id, fixQaRunId: p.fixQaRunId, taskId: task.id, onSession: (id) => attachBuildSession(db, build.id, id) });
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
          await finishBuild(db, build.id, { ok: true, previewUrl: url }, "agent:builder");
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
