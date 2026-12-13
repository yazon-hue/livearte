import { defineConfig } from "tsup";

/**
 * A single-file build of the static checker (dist/livearte-qa.mjs), uploaded into each Builder
 * sandbox so the Builder can check its own work. Everything is bundled except the browser
 * runner's Playwright and axe, which the CLI loads only with --browser.
 */
export default defineConfig({
  entry: { "livearte-qa": "src/cli.ts" },
  format: ["esm"],
  platform: "node",
  target: "node22",
  outDir: "dist",
  outExtension: () => ({ js: ".mjs" }),
  bundle: true,
  noExternal: [/.*/],
  external: ["playwright", "axe-core"],
  splitting: false,
  minify: true,
  clean: true,
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
});
