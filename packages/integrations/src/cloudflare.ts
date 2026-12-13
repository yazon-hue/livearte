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
