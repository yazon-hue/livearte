import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/** Walk up from this file (source or bundled service) to the repo root that holds the skill. */
function findSkillDir(): string {
  if (process.env.LIVEARTE_ROOT) return join(process.env.LIVEARTE_ROOT, "skills", "livearte-website-builds");
  let dir = dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 8; i++) {
    const candidate = join(dir, "skills", "livearte-website-builds");
    if (existsSync(join(candidate, "SKILL.md"))) return candidate;
    dir = dirname(dir);
  }
  throw new Error("Couldn't find skills/livearte-website-builds; set LIVEARTE_ROOT to the repo root");
}

/** The livearte-website-builds skill, read from the repo so agents always follow the approved version. */
export const SKILL_DIR = findSkillDir();

const read = (rel: string) => readFileSync(join(SKILL_DIR, rel), "utf8");

/** The skill text an agent needs, as one stable block (cached by the API across calls). */
export function skillText(parts: ("skill" | "copy" | "visual" | "conversion" | "sectors" | "rules" | "design-template" | "structure-template")[]): string {
  const files: Record<(typeof parts)[number], string> = {
    skill: "SKILL.md",
    copy: "references/copywriting.md",
    visual: "references/visual-system.md",
    conversion: "references/conversion-and-trust.md",
    sectors: "references/sectors.md",
    rules: "references/rules.md",
    "design-template": "templates/DESIGN.md",
    "structure-template": "templates/structure.md",
  };
  return parts.map((p) => `<file path="${files[p]}">\n${read(files[p])}\n</file>`).join("\n\n");
}
