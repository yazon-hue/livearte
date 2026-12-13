import type { Options } from "tsup";

/** Bundle a service with its workspace packages (which ship TS source); npm deps stay external. */
export const serviceBuild: Options = {
  entry: ["src/main.ts"],
  format: ["esm"],
  target: "node22",
  platform: "node",
  outDir: "dist",
  clean: true,
  sourcemap: true,
  noExternal: [/^@livearte\//],
  // Every npm package stays external and is loaded from node_modules at runtime.
  // Services must list the runtime deps of the workspace packages they bundle
  // (pino, @sentry/node, drizzle-orm, postgres) as their own dependencies.
  external: [/^(?!@livearte\/)[^./]/],
};
