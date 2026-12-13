import { loadSiteFromDir } from "./load";
import { runBrowserChecks, BROWSER_IMPLEMENTED, type BrowserOptions, type BrowserResult } from "./browser/runner";
import { serveDir } from "./browser/serve";
import { checkSite, withBrowserFindings, type QaReport } from "./run";
import type { SiteContext } from "./types";

/**
 * Full automatic QA of a built static site: static rules on the HTML and CSS, then the
 * browser rules in Chromium at three viewports. Used by the QA runner and the Builder's self-check.
 */
export async function qaSite(dir: string, ctx: SiteContext = {}, opts: BrowserOptions = {}): Promise<{ report: QaReport; browser: BrowserResult }> {
  const pages = loadSiteFromDir(dir);
  const staticReport = checkSite(pages, ctx);
  const server = await serveDir(dir);
  try {
    const browser = await runBrowserChecks(server.url, pages.map((p) => ({ path: p.path, kind: p.kind })), ctx, opts);
    return { report: withBrowserFindings(staticReport, browser, BROWSER_IMPLEMENTED), browser };
  } finally {
    await server.close();
  }
}
