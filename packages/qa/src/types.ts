import type { CheerioAPI } from "cheerio";
import type { Root } from "postcss";

export type Sector = "trades" | "restaurant" | "professional" | "retail" | "other";
export type PageKind = "home" | "service" | "contact" | "other";

/** What the checker needs to know about the client. Comes from the approved brief. */
export interface SiteContext {
  sector?: Sector;
  /** Words that name the service, any of which may appear in the H1 (e.g. "plumber", "plumbing"). */
  serviceKeywords?: string[];
  /** Towns or areas served; the H1 must name one. */
  areas?: string[];
  /** The business phone in E.164 (+44…). */
  phoneE164?: string;
  /** Statutory disclosure details (rule R5). */
  company?: {
    legalForm: "ltd" | "llp" | "plc" | "sole_trader" | "partnership" | "other";
    registeredName?: string;
    number?: string;
    registeredIn?: "England and Wales" | "Scotland" | "Northern Ireland" | "Wales" | "England";
    registeredOfficePostcode?: string;
  };
  /** Fonts with a written rationale in DESIGN.md (rule T2), keyed by lowercase family name. */
  fontRationale?: Record<string, string>;
  /** Words that are proper nouns for this client, so they don't trip the sentence-case check. */
  properNouns?: string[];
  /** DESIGN.md records a reason for using backdrop blur (rule K3). */
  backdropBlurRationale?: string;
}

export interface CssSource {
  /** File name, e.g. "styles.css" or "tokens.css". Files named tokens*.css may hold raw colour values. */
  name: string;
  content: string;
}

export interface PageInput {
  path: string;
  kind?: PageKind;
  html: string;
  /** External stylesheets the page uses. Inline <style> blocks are read from the HTML. */
  css?: CssSource[];
}

export type FindingLevel = "fail" | "warn";

export interface Finding {
  ruleId: string;
  level: FindingLevel;
  message: string;
  evidence?: string[];
  page?: string;
  /** Browser checks only: the viewport the problem was seen at (mobile, tablet, desktop). */
  viewport?: string;
}

export interface ParsedPage {
  path: string;
  kind: PageKind;
  $: CheerioAPI;
  /** All CSS in effect: external files plus inline <style> blocks, each parsed. */
  css: { name: string; root: Root; isTokens: boolean }[];
  /** Copy blocks: the outermost text elements (headings, paragraphs, list items…), whitespace-normalised. */
  blocks: { tag: string; text: string }[];
  /** All visible copy joined, one block per line. */
  text: string;
}

export interface CheckResult {
  findings: Finding[];
  /** Rules that apply but could not be checked, and why (e.g. "needs company details in the brief"). */
  skipped: { ruleId: string; reason: string }[];
}

export type PageCheck = (page: ParsedPage, ctx: SiteContext) => CheckResult | Finding[];
export type SiteCheck = (pages: ParsedPage[], ctx: SiteContext) => CheckResult | Finding[];
