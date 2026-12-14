import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export interface Terms {
  version: string;
  markdown: string;
  /** Facts the owner still has to supply. While any remain, nobody can accept these terms. */
  unconfirmed: string[];
}

function findLegalFile(name: string): string {
  const rel = join("docs", "legal", name);
  if (process.env.LIVEARTE_ROOT) return join(process.env.LIVEARTE_ROOT, rel);
  let dir = dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 8; i++) {
    if (existsSync(/*turbopackIgnore: true*/ join(dir, rel))) return join(dir, rel);
    dir = dirname(dir);
  }
  throw new Error(`Couldn't find docs/legal/${name}; set LIVEARTE_ROOT to the repo root`);
}

export function parseTerms(text: string): Terms {
  const m = /^---\s*\nversion:\s*(\S+)\s*\n---\s*\n/.exec(text.replace(/\r\n/g, "\n"));
  if (!m) throw new Error("Terms file needs a front matter block with a version");
  const markdown = text.replace(/\r\n/g, "\n").slice(m[0].length);
  // The review note at the top is for the owner, not the customer.
  const body = markdown.replace(/^> \*\*Draft.*\n(>.*\n)*/m, "");
  return { version: m[1]!, markdown: body, unconfirmed: [...body.matchAll(/\[CONFIRM:([^\]]+)\]/g)].map((x) => x[1]!.trim()) };
}

/** Your current terms of business, read fresh so an edit takes effect without a deploy step. */
export function currentTerms(file = findLegalFile("terms-of-business.md")): Terms {
  return parseTerms(readFileSync(/*turbopackIgnore: true*/ file, "utf8"));
}

/** Your privacy notice, in the same format (front matter version, owner-only draft note stripped). */
export function currentPrivacyNotice(file = findLegalFile("privacy-notice.md")): Terms {
  return parseTerms(readFileSync(/*turbopackIgnore: true*/ file, "utf8"));
}
/** Who is sending, for every outreach email and letter (PECR and the Companies Act require it). */
export const BUSINESS = {
  owner: "Vincent Reineke",
  tradingName: "Livearte",
  address: "Unit Z, Castle Lane West, Bournemouth BH8 9UZ",
} as const;

/** The version of docs/legal/legitimate-interests-assessment.md that outreach relies on. */
export const LIA_VERSION = "2026-12-14";
