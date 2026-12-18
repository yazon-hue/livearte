import { execFile } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);

export class MissingIntegrationError extends Error {
  constructor(readonly variable: string, purpose: string) {
    super(`${variable} is not set: needed for ${purpose}`);
    this.name = "MissingIntegrationError";
  }
}

/** A key is set but the service turned it down (401 or 403): retrying won't help until the key is replaced. */
export class IntegrationRejectedError extends Error {
  constructor(readonly variable: string, readonly service: string, readonly status: number) {
    super(`${service} rejected ${variable} (HTTP ${status}): replace the key on the worker`);
    this.name = "IntegrationRejectedError";
  }
}

/** Cloudflare Pages project name for a client: lowercase letters, digits and dashes, at most 58 characters. */
export function pagesProjectName(tradingName: string, projectId: string): string {
  const base = tradingName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "site";
  return `la-${base}-${projectId.replace(/-/g, "").slice(0, 8)}`;
}

/** The preview URL wrangler prints after a deployment. */
export function parseDeploymentUrl(output: string): string | undefined {
  const urls = output.match(/https:\/\/[a-z0-9.-]+\.pages\.dev\S*/gi);
  return urls?.at(-1)?.replace(/[)\].,]+$/, "");
}

function credentials() {
  const token = process.env.CLOUDFLARE_API_TOKEN;
  const account = process.env.CLOUDFLARE_ACCOUNT_ID;
  if (!token) throw new MissingIntegrationError("CLOUDFLARE_API_TOKEN", "preview deployments on Cloudflare Pages");
  if (!account) throw new MissingIntegrationError("CLOUDFLARE_ACCOUNT_ID", "preview deployments on Cloudflare Pages");
  return { CLOUDFLARE_API_TOKEN: token, CLOUDFLARE_ACCOUNT_ID: account };
}

function wranglerBin(): string {
  const require = createRequire(import.meta.url);
  return join(dirname(require.resolve("wrangler/package.json")), "bin", "wrangler.js");
}

async function wrangler(args: string[]): Promise<string> {
  const env = { ...process.env, ...credentials(), WRANGLER_SEND_METRICS: "false", CI: "true" };
  const { stdout, stderr } = await run(process.execPath, [wranglerBin(), ...args], { env, maxBuffer: 10 * 1024 * 1024, timeout: 10 * 60 * 1000 });
  return `${stdout}\n${stderr}`;
}

/**
 * Upload a built static site to Cloudflare Pages as a preview (non-production branch) and
 * return its URL. Creates the client's Pages project the first time.
 */
export async function deployPreview(siteDir: string, project: string, branch: string): Promise<string> {
  try {
    await wrangler(["pages", "project", "create", project, "--production-branch=main"]);
  } catch (err) {
    const msg = `${(err as { stdout?: string }).stdout ?? ""}${(err as { stderr?: string }).stderr ?? ""}${(err as Error).message}`;
    if (!/already exists|8000002/i.test(msg)) throw err;
  }
  const out = await wrangler(["pages", "deploy", siteDir, `--project-name=${project}`, `--branch=${branch}`, "--commit-dirty=true"]);
  const url = parseDeploymentUrl(out);
  if (!url) throw new Error(`Couldn't find the preview URL in wrangler's output:\n${out.slice(-2000)}`);
  return url;
}

/** The production address of a Pages project. */
export const productionUrl = (project: string) => `https://${project}.pages.dev`;

/**
 * Publish an approved build to the project's production branch. The customer's address only
 * ever serves a build they approved and paid for.
 */
export async function deployProduction(siteDir: string, project: string): Promise<string> {
  await wrangler(["pages", "deploy", siteDir, `--project-name=${project}`, "--branch=main", "--commit-dirty=true"]);
  return productionUrl(project);
}

export interface CustomDomainStatus {
  /** Cloudflare's status: initializing, pending, active, deactivated, blocked or error. */
  status: string;
  detail?: string;
}

/** Custom domains on Cloudflare Pages, through the REST API (Pages Write permission). */
export interface PagesDomains {
  add(project: string, hostname: string): Promise<CustomDomainStatus>;
  get(project: string, hostname: string): Promise<CustomDomainStatus>;
}

function toStatus(result: { status?: string; validation_data?: { status?: string; error_message?: string }; verification_data?: { status?: string; error_message?: string } }): CustomDomainStatus {
  const detail = result.verification_data?.error_message ?? result.validation_data?.error_message ?? (result.validation_data?.status ? `certificate ${result.validation_data.status}` : undefined);
  return { status: result.status ?? "unknown", detail };
}

export function cloudflarePagesDomains(fetchImpl: typeof fetch = fetch): PagesDomains {
  const call = async (method: string, path: string, body?: unknown) => {
    const { CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID } = credentials();
    const res = await fetchImpl(`https://api.cloudflare.com/client/v4/accounts/${CLOUDFLARE_ACCOUNT_ID}/pages/projects/${path}`, {
      method,
      headers: { authorization: `Bearer ${CLOUDFLARE_API_TOKEN}`, "content-type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = (await res.json().catch(() => ({}))) as { success?: boolean; errors?: { code: number; message: string }[]; result?: Record<string, unknown> };
    return { ok: res.ok && json.success !== false, status: res.status, json };
  };
  return {
    async add(project, hostname) {
      const r = await call("POST", `${encodeURIComponent(project)}/domains`, { name: hostname });
      if (r.ok) return toStatus(r.json.result ?? {});
      // Adding twice is fine: report the domain's current state instead.
      if (r.json.errors?.some((e) => /already/i.test(e.message))) return this.get(project, hostname);
      throw new Error(`Cloudflare refused ${hostname}: ${r.json.errors?.map((e) => `${e.code} ${e.message}`).join("; ") ?? r.status}`);
    },
    async get(project, hostname) {
      const r = await call("GET", `${encodeURIComponent(project)}/domains/${encodeURIComponent(hostname)}`);
      if (!r.ok) throw new Error(`Cloudflare couldn't read ${hostname}: ${r.json.errors?.map((e) => e.message).join("; ") ?? r.status}`);
      return toStatus(r.json.result ?? {});
    },
  };
}
