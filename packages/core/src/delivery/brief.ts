import { z } from "zod";
import blocklists from "../../../../skills/livearte-website-builds/blocklists.json";
import { isPresent, resolvePath, type Requirements } from "./requirements";

/**
 * The Strategist's design brief: the filled-in design contract (D1) and structure spec (D5)
 * from the skill templates, as data. The Builder works only from this and the requirements.
 */

const text = z.string().trim().min(1);
const oklch = z.string().regex(/^oklch\(\s*[\d.]+%?\s+[\d.]+\s+[\d.]+\s*(\/\s*[\d.]+%?\s*)?\)$/, "use oklch(L C H)");

const font = z.object({ family: text, weights: z.array(z.number().int().min(100).max(900)).min(1).max(4), rationale: text });

export const BriefSchema = z.object({
  personality: z.array(text).length(3),
  voiceProfile: text,
  primaryAction: z.enum(["call", "quote", "book", "visit", "enquire"]),
  /** The primary CTA wording, identical on every page (B4). */
  ctaLabel: text,
  palette: z
    .array(z.object({ role: z.enum(["primary", "primary-strong", "accent", "ink", "surface", "line", "state"]), value: oklch, source: text }))
    .min(4)
    .max(6),
  typography: z.object({ heading: font, body: font }),
  radiusPx: z.array(z.number().int().min(0).max(32)).min(1).max(2),
  layoutIdea: text,
  signatureDetail: text,
  imagery: z.object({ mode: z.enum(["photo", "type_led"]), treatment: text.optional() }),
  motion: z.object({ moment: text.optional() }),
  pages: z
    .array(
      z.object({
        path: z.string().regex(/^\/[a-z0-9\-/]*$/),
        kind: z.enum(["home", "service", "contact", "other"]),
        title: text,
        h1: text,
        purpose: text,
        sections: z.array(z.object({ name: text, content: text, composition: text, briefSource: text })).min(1),
      }),
    )
    .min(1),
  /** Every factual claim the site will make, with the requirements field it comes from (C11). */
  claims: z.array(z.object({ text: text, source: text })),
  properNouns: z.array(text).default([]),
});

export type Brief = z.infer<typeof BriefSchema>;

export interface BriefIssue {
  ruleId: string;
  message: string;
}

const TIER_A = new Set(blocklists.fonts.tierA);
const BANNED_LABELS = new Set(blocklists.bannedButtonLabels);

/**
 * Checks beyond the schema: provenance, banned defaults, and consistency with the requirements.
 * A brief with any issue is rejected and goes back to the Strategist with the list.
 */
export function validateBrief(brief: Brief, req: Requirements): BriefIssue[] {
  const issues: BriefIssue[] = [];

  for (const c of brief.claims) {
    if (!isPresent(resolvePath(req, c.source)))
      issues.push({ ruleId: "C11", message: `Claim "${c.text}" cites "${c.source}", which is empty or not in the requirements` });
  }
  for (const p of brief.pages) {
    for (const s of p.sections) {
      if (s.briefSource.startsWith("requirements.") && !isPresent(resolvePath(req, s.briefSource.slice("requirements.".length))))
        issues.push({ ruleId: "C6", message: `${p.path} "${s.name}" cites ${s.briefSource}, which is empty` });
    }
  }

  for (const role of ["heading", "body"] as const) {
    const f = brief.typography[role].family.toLowerCase();
    if (TIER_A.has(f)) issues.push({ ruleId: "T1", message: `${brief.typography[role].family} is a default font and can't be the ${role} family` });
  }
  if (BANNED_LABELS.has(brief.ctaLabel.trim().toLowerCase()))
    issues.push({ ruleId: "B3", message: `"${brief.ctaLabel}" is a vague button label; name what happens` });

  const primary = brief.palette.find((c) => c.role === "primary");
  if (!primary) issues.push({ ruleId: "K5", message: "The palette needs a primary colour" });
  else {
    const artefacts = req.brand.artefacts.map((a) => a.kind.toLowerCase());
    if (!artefacts.some((k) => primary.source.toLowerCase().includes(k)))
      issues.push({ ruleId: "K5", message: `Primary colour source "${primary.source}" doesn't name a supplied brand artefact (${artefacts.join(", ") || "none"})` });
  }

  if (brief.imagery.mode === "photo" && req.photos.length < 3)
    issues.push({ ruleId: "I5", message: `Photo-led design needs at least 3 usable photos (have ${req.photos.length}); use type_led` });

  const home = brief.pages.find((p) => p.kind === "home");
  if (!home) issues.push({ ruleId: "D5", message: "The brief needs a home page" });
  for (const p of brief.pages.filter((x) => x.kind === "home" || x.kind === "service")) {
    const h1 = p.h1.toLowerCase();
    if (!req.business.areas.some((a) => h1.includes(a.toLowerCase())))
      issues.push({ ruleId: "C7", message: `${p.path} H1 "${p.h1}" doesn't name an area served` });
  }

  const paths = brief.pages.map((p) => p.path);
  if (new Set(paths).size !== paths.length) issues.push({ ruleId: "D5", message: "Two pages share a path" });

  return issues;
}

/** The context the QA checker needs, derived from the approved brief and requirements. */
export function qaContextFrom(req: Requirements, brief: Brief) {
  const b = req.business;
  const words = new Set<string>();
  for (const w of [b.trade, ...b.services.map((s) => s.name)].join(" ").toLowerCase().match(/[a-z]{4,}/g) ?? []) words.add(w);
  const tierB = new Set(blocklists.fonts.tierB);
  const fontRationale: Record<string, string> = {};
  for (const f of [brief.typography.heading, brief.typography.body]) if (tierB.has(f.family.toLowerCase())) fontRationale[f.family.toLowerCase()] = f.rationale;
  return {
    sector: b.sector,
    serviceKeywords: [...words],
    areas: b.areas,
    phoneE164: b.phoneE164,
    company: {
      legalForm: b.company.legalForm,
      registeredName: b.company.registeredName,
      number: b.company.number,
      registeredIn: b.company.registeredIn,
      registeredOfficePostcode: b.company.registeredOffice?.postcode,
    },
    fontRationale,
    properNouns: [b.tradingName, ...brief.properNouns, ...b.accreditations.map((a) => a.body)],
  };
}
