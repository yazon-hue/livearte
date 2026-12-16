import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { BLOCKLISTS } from "./blocklists";

/**
 * Things a preview may hold but a live site never can: photo spaces waiting for a photo (I9) and
 * [CLIENT TO SUPPLY] markers (C13). The publish step refuses a site where any remain.
 */
export type Unfinished = { page: string; photoSpaces: number; clientToSupply: number };

const PHOTO_SPACE = /\bdata-photo-slot\b/g;

function htmlFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...htmlFiles(p));
    else if (name.endsWith(".html")) out.push(p);
  }
  return out;
}

export function unfinishedContent(siteDir: string): Unfinished[] {
  const token = BLOCKLISTS.clientToSupplyToken;
  const found: Unfinished[] = [];
  for (const f of htmlFiles(siteDir)) {
    const html = readFileSync(f, "utf8");
    const photoSpaces = html.match(PHOTO_SPACE)?.length ?? 0;
    const clientToSupply = html.split(token).length - 1;
    if (photoSpaces || clientToSupply) found.push({ page: relative(siteDir, f).replace(/\\/g, "/"), photoSpaces, clientToSupply });
  }
  return found;
}

/** One line for the owner, e.g. "4 photo spaces and 1 [CLIENT TO SUPPLY] marker on index.html, about/index.html". */
export function describeUnfinished(found: Unfinished[]): string {
  const photos = found.reduce((n, f) => n + f.photoSpaces, 0);
  const markers = found.reduce((n, f) => n + f.clientToSupply, 0);
  const parts = [
    photos ? `${photos} photo space${photos === 1 ? "" : "s"}` : "",
    markers ? `${markers} ${BLOCKLISTS.clientToSupplyToken} marker${markers === 1 ? "" : "s"}` : "",
  ].filter(Boolean);
  return `${parts.join(" and ")} on ${found.map((f) => f.page).join(", ")}`;
}
