import rubricJson from "../../../skills/livearte-website-builds/qa-rubric.json";

export type Severity = "blocker" | "standard";
export type Method = "static" | "browser" | "brief" | "review" | "agency" | "process";

export interface RubricRule {
  id: string;
  category: string;
  severity: Severity;
  method: Method;
  rule: string;
  test: string;
  evidence: string;
  sources: { name: string; url: string }[];
}

export interface Rubric {
  version: string;
  passCriteria: { maxBlockerFailures: number; maxStandardFailuresPerPage: number };
  methods: Record<Method, string>;
  rules: RubricRule[];
}

export const RUBRIC = rubricJson as unknown as Rubric;
export const RULES = new Map(RUBRIC.rules.map((r) => [r.id, r]));

export function ruleOf(id: string): RubricRule {
  const r = RULES.get(id);
  if (!r) throw new Error(`Rule ${id} is not in the rubric`);
  return r;
}
