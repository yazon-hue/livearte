import { describe, expect, it } from "vitest";
import { qaVerdict } from "../commands/delivery";
import { BriefSchema, qaContextFrom, validateBrief } from "./brief";
import { EXAMPLE_BRIEF, EXAMPLE_REQUIREMENTS } from "./examples";
import { checkRequirements, RequirementsSchema, resolvePath, type Requirements } from "./requirements";

const clone = <T>(v: T): T => structuredClone(v);

describe("requirements gate (D6)", () => {
  it("the worked example is valid and complete", () => {
    expect(RequirementsSchema.parse(EXAMPLE_REQUIREMENTS)).toBeTruthy();
    expect(checkRequirements(EXAMPLE_REQUIREMENTS)).toEqual({ complete: true, missing: [], fallbacks: [] });
  });

  it.each<[string, (r: Requirements) => void, RegExp]>([
    ["too little voice material", (r) => { r.voice = { samples: ["one"], answers: [{ question: "q", answer: "two" }] }; }, /C17/],
    ["unpriced service", (r) => { delete r.business.services[0]!.priceFromPence; }, /services/],
    ["no years trading", (r) => { delete r.business.yearsTrading; }, /yearsTrading/],
    ["no team", (r) => { r.business.team = []; }, /team/],
    ["no accreditations and no reason", (r) => { r.business.accreditations = []; }, /R6/],
    ["Ltd without company number", (r) => { delete r.business.company.number; }, /R5/],
    ["no brand artefact", (r) => { r.brand.artefacts = []; }, /K5/],
    ["restaurant without hours", (r) => { r.business.sector = "restaurant"; delete r.business.hours; }, /hours/],
  ])("blocks on %s", (_name, mutate, pattern) => {
    const r = clone(EXAMPLE_REQUIREMENTS);
    mutate(r);
    const c = checkRequirements(r);
    expect(c.complete).toBe(false);
    expect(c.missing.join("\n")).toMatch(pattern);
  });

  it("accepts a stated reason for having no accreditations, and sole traders without company details", () => {
    const r = clone(EXAMPLE_REQUIREMENTS);
    r.business.accreditations = [];
    r.business.noAccreditationsReason = "Dog grooming has no statutory register";
    r.business.company = { legalForm: "sole_trader" };
    expect(checkRequirements(r).complete).toBe(true);
  });

  it("three pieces of the owner's words are enough, counting samples and answers together", () => {
    const r = clone(EXAMPLE_REQUIREMENTS);
    r.voice = { samples: ["one", "two"], answers: [{ question: "q", answer: "three" }] };
    expect(checkRequirements(r).complete).toBe(true);
  });

  it("fewer than 5 reviews drops the testimonials section instead of blocking", () => {
    const r = clone(EXAMPLE_REQUIREMENTS);
    r.reviews = r.reviews.slice(0, 2);
    const c = checkRequirements(r);
    expect(c.complete).toBe(true);
    expect(c.fallbacks.join("\n")).toMatch(/Only 2 reviews: leave out the testimonials section \(R1\)/);
  });

  it("few photos is a fallback, not a block", () => {
    const r = clone(EXAMPLE_REQUIREMENTS);
    r.photos = r.photos.slice(0, 1);
    const c = checkRequirements(r);
    expect(c.complete).toBe(true);
    expect(c.fallbacks[0]).toMatch(/type-led/);
  });

  it("rejects malformed data", () => {
    const r = clone(EXAMPLE_REQUIREMENTS) as unknown as { business: { phoneE164: string } };
    r.business.phoneE164 = "0113 496 0123";
    expect(RequirementsSchema.safeParse(r).success).toBe(false);
  });

  it("resolves claim paths", () => {
    expect(resolvePath(EXAMPLE_REQUIREMENTS, "business.team[0].name")).toBe("Dan Whitaker");
    expect(resolvePath(EXAMPLE_REQUIREMENTS, "reviews[4].author")).toBe("Gareth P.");
    expect(resolvePath(EXAMPLE_REQUIREMENTS, "business.nope.deeper")).toBeUndefined();
  });
});

describe("brief validation", () => {
  it("the worked example passes", () => {
    expect(BriefSchema.parse(EXAMPLE_BRIEF)).toBeTruthy();
    expect(validateBrief(EXAMPLE_BRIEF, EXAMPLE_REQUIREMENTS)).toEqual([]);
  });

  it.each<[string, (b: typeof EXAMPLE_BRIEF) => void, string]>([
    ["an invented claim", (b) => { b.claims.push({ text: "Which? Trusted Trader", source: "business.trustedTrader" }); }, "C11"],
    ["a section citing an empty field", (b) => { b.pages[0]!.sections[0]!.briefSource = "requirements.business.hygieneRating"; }, "C6"],
    ["Inter as heading font", (b) => { b.typography.heading.family = "Inter"; }, "T1"],
    ["a vague CTA", (b) => { b.ctaLabel = "Get started"; }, "B3"],
    ["a primary colour with no artefact", (b) => { b.palette[0]!.source = "trustworthy blue"; }, "K5"],
    ["an H1 with no area", (b) => { b.pages[0]!.h1 = "Boiler repairs you can trust"; }, "C7"],
    ["no home page", (b) => { b.pages[0]!.kind = "other"; }, "D5"],
  ])("rejects %s", (_name, mutate, rule) => {
    const b = clone(EXAMPLE_BRIEF);
    mutate(b);
    expect(validateBrief(b, EXAMPLE_REQUIREMENTS).map((i) => i.ruleId)).toContain(rule);
  });

  it("rejects a photo-led design without enough photos", () => {
    const r = clone(EXAMPLE_REQUIREMENTS);
    r.photos = [];
    expect(validateBrief(EXAMPLE_BRIEF, r).map((i) => i.ruleId)).toContain("I5");
  });

  it("the schema refuses non-OKLCH colours and more than two radii", () => {
    const b = clone(EXAMPLE_BRIEF) as unknown as Record<string, unknown> & { palette: { value: string }[] };
    b.palette[0]!.value = "#1f5a3c";
    expect(BriefSchema.safeParse(b).success).toBe(false);
    const c = clone(EXAMPLE_BRIEF);
    c.radiusPx = [2, 4, 8];
    expect(BriefSchema.safeParse(c).success).toBe(false);
  });

  it("derives the QA checker context", () => {
    const ctx = qaContextFrom(EXAMPLE_REQUIREMENTS, EXAMPLE_BRIEF);
    expect(ctx.areas).toContain("Leeds");
    expect(ctx.serviceKeywords).toEqual(expect.arrayContaining(["boiler", "heating", "repair"]));
    expect(ctx.company.registeredOfficePostcode).toBe("LS5 3HP");
    expect(ctx.properNouns).toEqual(expect.arrayContaining(["Kirkstall Heating", "Gas Safe", "Vaillant"]));
    expect(ctx.fontRationale).toEqual({});
  });
});

describe("QA verdict (D3)", () => {
  const f = (ruleId: string, severity: "blocker" | "standard", page = "/", level: "fail" | "warn" = "fail") => ({ ruleId, severity, level, page });
  it("any blocker fails", () => expect(qaVerdict([f("K9", "blocker")], 5).verdict).toBe("fail"));
  it("warnings never count", () => expect(qaVerdict([f("K9", "blocker", "/", "warn")], 5).verdict).toBe("pass"));
  it("counts distinct standard rules per page", () => {
    const five = ["C1", "C2", "C3", "C4", "C5"].map((r) => f(r, "standard"));
    expect(qaVerdict([...five, f("C1", "standard")], 5)).toEqual({ verdict: "pass", blockers: 0, standard: 5 });
    expect(qaVerdict([...five, f("C6", "standard")], 5).verdict).toBe("fail");
    expect(qaVerdict([...five, f("C6", "standard", "/contact/")], 5).verdict).toBe("pass");
  });
});
