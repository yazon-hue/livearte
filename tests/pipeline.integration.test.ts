import type { AssetStore } from "@livearte/integrations";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { schema } from "@livearte/db";
import {
  acceptQuote,
  createProject,
  createQuote,
  EXAMPLE_BRIEF,
  EXAMPLE_REQUIREMENTS,
  getOrCreateEngagement,
  recordPayment,
  requestSendQuote,
  saveRequirements,
  seedAgentConfig,
  upsertAccount,
} from "@livearte/core";
import { BuildFailedError, REVIEW_RULES } from "@livearte/agents";
import { serveDir } from "@livearte/qa";
import { scripted } from "../packages/agents/src/testing";
import { CSS, page } from "../packages/qa/fixtures/browser/site";
import { runOnce } from "../apps/worker/src/dispatcher";
import { pipelineHandlers, type PipelineDeps } from "../apps/worker/src/pipeline";
import { freshDb } from "./helpers";

/**
 * The M3 pipeline end to end, on a real database with the real QA checks (static rules,
 * Chromium at three viewports, verdict and fix loop). Only the outside services are stood in:
 * the model is scripted, the "build" is a prepared folder, and the "preview" is a local server.
 */
let h: Awaited<ReturnType<typeof freshDb>>;
let server: Awaited<ReturnType<typeof serveDir>>;
let site: string;
beforeAll(async () => {
  h = await freshDb();
  await seedAgentConfig(h.db);
  site = mkdtempSync(join(tmpdir(), "la-pipeline-"));
  writeFileSync(join(site, "styles.css"), CSS);
  writeFileSync(join(site, "index.html"), page("Kirkstall Heating: boiler repairs in Leeds", {
    footerExtra: "<p>Registered office: Unit 4, Abbey Mills, Leeds LS5 3HP.</p>",
    sections: '<section style="padding:24px 0"><p style="color:#b5b5b5">Gas Safe registered 512345.</p></section>',
  }));
  for (const p of ["contact", "privacy"]) {
    mkdirSync(join(site, p));
    writeFileSync(join(site, p, "index.html"), page(p));
  }
  server = await serveDir(site);
}, 60_000);
afterAll(async () => {
  await server?.close();
  await h?.close();
  rmSync(site, { recursive: true, force: true });
});

async function readyProject(): Promise<string> {
  const { account } = await upsertAccount(h.db, { name: "Pipeline Heating", domain: `pipe${Date.now()}.example`, legalForm: "ltd" }, "test");
  const e = await getOrCreateEngagement(h.db, account.id, "agent:sales");
  const q = await createQuote(h.db, { engagementId: e, lines: [{ description: "Website", unitPricePence: 95_000 }] }, "agent:sales");
  await requestSendQuote(h.db, q, "agent:sales");
  await acceptQuote(h.db, q, "webhook:portal");
  await recordPayment(h.db, { engagementId: e, kind: "deposit", amountPence: 47_500, status: "succeeded", providerRef: `pi_p_${e}` }, "webhook:stripe");
  const p = await createProject(h.db, e, "agent:crm");
  await saveRequirements(h.db, p, EXAMPLE_REQUIREMENTS, "portal:customer");
  return p;
}
const status = async (p: string) => (await h.db.select().from(schema.projects).where(eq(schema.projects.id, p)))[0]!.status;
const passReview = { summary: "ok", findings: REVIEW_RULES.map((ruleId) => ({ ruleId, page: "/", verdict: "pass", evidence: "", fix: "" })) };

function memoryStore(): AssetStore {
  const m = new Map<string, Uint8Array>();
  return { put: async (k, b) => void m.set(k, b), get: async (k) => m.get(k)! };
}

describe("M3 pipeline", () => {
  it("requirements → brief → build → preview → QA catches the seeded contrast defect → back to the Builder with findings", async () => {
    const p = await readyProject();
    const deployed: string[] = [];
    const deps: PipelineDeps = {
      call: scripted([EXAMPLE_BRIEF, passReview]),
      build: async () => ({ sessionId: "sesn_test", siteDir: site, outcome: "satisfied", usd: 0 }),
      deploy: async (_dir, project, branch) => {
        deployed.push(`${project}@${branch}`);
        return server.url;
      },
      store: memoryStore(),
    };
    const handlers = pipelineHandlers(deps);

    expect(await runOnce(h.db, "w1", handlers)).toBe(true); // brief
    expect(await status(p)).toBe("building");
    expect(await runOnce(h.db, "w1", handlers)).toBe(true); // build + preview
    expect(deployed[0]).toMatch(/^la-kirkstall-heating-[0-9a-f]{8}@build-1$/);
    expect(await status(p)).toBe("qa");
    expect(await runOnce(h.db, "w1", handlers)).toBe(true); // QA

    const [run] = await h.db.select().from(schema.qaRuns);
    expect(run!.verdict).toBe("fail");
    const findings = await h.db.select().from(schema.qaFindings).where(eq(schema.qaFindings.qaRunId, run!.id));
    expect(findings.some((f) => f.ruleId === "K9" && f.source === "browser" && f.level === "fail")).toBe(true);
    expect(await status(p)).toBe("building");
    const fix = (await h.db.select().from(schema.tasks).where(eq(schema.tasks.entityId, p))).find((t) => (t.payload as { fixQaRunId?: string }).fixQaRunId === run!.id);
    expect(fix?.status).toBe("queued");
  }, 240_000);

  it("a build the grader never accepts escalates to the owner instead of looping", async () => {
    const p = await readyProject();
    const handlers = pipelineHandlers({
      call: scripted([EXAMPLE_BRIEF, EXAMPLE_BRIEF]),
      build: async () => {
        throw new BuildFailedError('Builder session ended with outcome "max_iterations_reached"', "sesn_x");
      },
      deploy: async () => server.url,
      store: memoryStore(),
    });
    // Drain the queue (the first test left a fix build queued for its own project).
    for (let i = 0; i < 10 && (await runOnce(h.db, "w2", handlers)); i++);
    expect(await status(p)).toBe("escalated");
    const [b] = await h.db.select().from(schema.builds).where(eq(schema.builds.projectId, p));
    expect(b!.status).toBe("failed");
  }, 60_000);
});
