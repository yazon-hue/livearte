import { readFileSync } from "node:fs";
import { builtinModules } from "node:module";
import type { Options } from "tsup";

const builtins = new Set(builtinModules);

/** The npm package a bare import names: "drizzle-orm/pg-core" → "drizzle-orm", "@scope/x/y" → "@scope/x". */
function packageOf(spec: string): string {
  const parts = spec.split("/");
  return spec.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0]!;
}

/**
 * Fail the build if the bundle imports an npm package the service doesn't list as its own
 * dependency. pnpm only lets a service see its own dependencies, so a missing one works in
 * some local setups and then crashes on start in production (ERR_MODULE_NOT_FOUND).
 */
export function checkBundleDeps(cwd = process.cwd()): void {
  const pkg = JSON.parse(readFileSync(`${cwd}/package.json`, "utf8")) as { dependencies?: Record<string, string> };
  const own = new Set(Object.keys(pkg.dependencies ?? {}));
  const code = readFileSync(`${cwd}/dist/main.js`, "utf8");
  const specs = [...code.matchAll(/(?:^|[;\s])(?:import|export)\s[^;]*?from\s*"([^"]+)"|import\("([^"]+)"\)/gm)]
    .map((m) => m[1] ?? m[2]!)
    .filter((s) => !s.startsWith(".") && !s.startsWith("node:") && !s.includes("${"));
  const missing = [...new Set(specs.map(packageOf))].filter((p) => !builtins.has(p) && !own.has(p)).sort();
  if (missing.length > 0) {
    throw new Error(
      `dist/main.js imports packages missing from ${cwd}/package.json dependencies: ${missing.join(", ")}.\n` +
        "Add them with `pnpm --filter <service> add <package>` (use the version the workspace package declares).",
    );
  }
}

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
  // Every npm package stays external and is loaded from node_modules at runtime, so each
  // service must list the runtime deps of the workspace packages it bundles as its own.
  // checkBundleDeps enforces that when the build finishes.
  external: [/^(?!@livearte\/)[^./]/],
  onSuccess: async () => checkBundleDeps(),
};
