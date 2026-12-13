import { describe, expect, it } from "vitest";
import { deployPreview, MissingIntegrationError, pagesProjectName, parseDeploymentUrl } from "./cloudflare";

describe("Cloudflare Pages previews", () => {
  it("names projects safely and uniquely per client", () => {
    expect(pagesProjectName("Kirkstall Heating Ltd.", "0b6f6d43-35a7-4d5e-9d38-2d7a1f6c1a01")).toBe("la-kirkstall-heating-ltd-0b6f6d43");
    expect(pagesProjectName("Café Ñoño & Sons!!", "abcdef12-0000")).toMatch(/^la-caf-o-o-sons-abcdef12$/);
    expect(pagesProjectName("x".repeat(200), "12345678").length).toBeLessThanOrEqual(58);
  });

  it("reads the deployment URL from wrangler's output", () => {
    const out = "✨ Success! Uploaded 12 files (3.1 sec)\n\n🌎 Deploying...\n✨ Deployment complete! Take a peek over at https://a1b2c3d4.la-kirkstall-heating-0b6f6d43.pages.dev\n✨ Deployment alias URL: https://build-3.la-kirkstall-heating-0b6f6d43.pages.dev";
    expect(parseDeploymentUrl(out)).toBe("https://build-3.la-kirkstall-heating-0b6f6d43.pages.dev");
    expect(parseDeploymentUrl("no url here")).toBeUndefined();
  });

  it("refuses to deploy without credentials rather than pretending", async () => {
    const saved = process.env.CLOUDFLARE_API_TOKEN;
    delete process.env.CLOUDFLARE_API_TOKEN;
    try {
      await expect(deployPreview(".", "la-x", "b")).rejects.toBeInstanceOf(MissingIntegrationError);
    } finally {
      if (saved !== undefined) process.env.CLOUDFLARE_API_TOKEN = saved;
    }
  });
});
