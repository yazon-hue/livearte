import { describe, expect, it } from "vitest";
import { EXAMPLE_REQUIREMENTS } from "./examples";
import { RequirementsSchema } from "./requirements";
import { describeField, formFromRequirements, pounds, requirementsFromForm, VOICE_QUESTIONS } from "./requirements-form";

const photoAssets = EXAMPLE_REQUIREMENTS.photos.map((p) => ({ id: p.assetId, kind: "photo", description: p.description }));

describe("portal requirements form", () => {
  it("round-trips a full set of requirements through the plain HTML form", () => {
    const back = RequirementsSchema.parse(requirementsFromForm(formFromRequirements(EXAMPLE_REQUIREMENTS), photoAssets));
    // Hours typed in the portal are sourced to the portal, which is where they came from.
    // The call transcript is yours, not the customer's: the portal save carries it over.
    expect(back).toEqual({
      ...EXAMPLE_REQUIREMENTS,
      voice: { samples: EXAMPLE_REQUIREMENTS.voice.samples, answers: [] },
      business: { ...EXAMPLE_REQUIREMENTS.business, hours: { ...EXAMPLE_REQUIREMENTS.business.hours!, source: "customer, via the portal" } },
    });
  });

  it("tidies what people actually type", () => {
    const raw = requirementsFromForm({
      "business.phone": "0113 496 0000",
      "business.email": " Dan@Example.CO.UK ",
      "business.areas": "Leeds, Kirkstall\nHeadingley",
      "service.0.name": "Boiler service",
      "service.0.from": "£1,250.50",
      "service.3.name": "Leak repair",
      "service.3.basis": "hourly",
      "service.3.from": "about 60",
      "company.legalForm": "sole_trader",
      "company.number": "should be ignored",
      "voice.samples": "First email\n---\nSecond one\n  ---  \n\n",
      "brand.adjectives": "honest, quick",
    }) as {
      business: { phoneE164: string; email: string; areas: string[]; services: { priceBasis: string; priceFromPence: unknown }[]; company: { number?: string } };
      voice: { samples: string[] };
      brand: { adjectives: string[] };
    };
    expect(raw.business.phoneE164).toBe("+441134960000");
    expect(raw.business.email).toBe("dan@example.co.uk");
    expect(raw.business.areas).toEqual(["Leeds", "Kirkstall", "Headingley"]);
    expect(raw.business.services.map((x) => [x.priceBasis, x.priceFromPence])).toEqual([
      ["quote", 125_050],
      ["hourly", "about 60"],
    ]);
    expect(raw.business.company.number).toBeUndefined();
    expect(raw.voice.samples).toEqual(["First email", "Second one"]);
    expect(raw.brand.adjectives).toEqual(["honest", "quick"]);
  });

  it("keeps voice answers and the overall rating through a save and reload", () => {
    const fields = {
      ...formFromRequirements(EXAMPLE_REQUIREMENTS),
      [`voice.answer.0`]: "We fix boilers, mostly.",
      [`voice.answer.2`]: "Happy to quote, when suits?",
      "rating.url": "https://g.page/example",
      "rating.source": "Google",
      "rating.value": "4.9",
      "rating.count": "37",
      "rating.asOf": "2026-12-15",
    };
    const back = RequirementsSchema.parse(requirementsFromForm(fields, photoAssets));
    expect(back.voice.answers).toEqual([
      { question: VOICE_QUESTIONS[0], answer: "We fix boilers, mostly." },
      { question: VOICE_QUESTIONS[2], answer: "Happy to quote, when suits?" },
    ]);
    expect(back.aggregateRating).toEqual({ value: 4.9, count: 37, source: "Google", url: "https://g.page/example", asOf: "2026-12-15" });
    expect(back.reviewsUrl).toBeUndefined();
    const again = formFromRequirements(back);
    expect([again["voice.answer.0"], again["voice.answer.1"], again["rating.url"]]).toEqual(["We fix boilers, mostly.", undefined, "https://g.page/example"]);
  });

  it("keeps a reviews link on its own when there is no full rating", () => {
    const back = requirementsFromForm({ "rating.url": "https://g.page/example", "rating.value": "4.9" }) as { aggregateRating?: unknown; reviewsUrl?: string };
    expect(back.aggregateRating).toBeUndefined();
    expect(back.reviewsUrl).toBe("https://g.page/example");
  });

  it("only uses photos that have a description, and turns logos into brand artefacts", () => {
    const raw = requirementsFromForm({}, [
      { id: "a", kind: "photo", description: "Van" },
      { id: "b", kind: "photo", description: null },
      { id: "c", kind: "logo", description: null },
    ]) as { photos: unknown[]; brand: { artefacts: unknown[] } };
    expect(raw.photos).toEqual([{ assetId: "a", description: "Van" }]);
    expect(raw.brand.artefacts).toEqual([{ kind: "logo", description: "logo", assetId: "c" }]);
  });

  it("names the box to fix in plain English", () => {
    expect(describeField("business.services.2.priceFromPence")).toBe("Service 3: price from");
    expect(describeField("reviews.0.date")).toBe("Review 1: date (YYYY-MM-DD)");
    expect(describeField("business.phoneE164")).toBe("Phone number (a UK number)");
    expect(describeField("business.company.registeredOffice.postcode")).toBe("Registered office: postcode");
    expect(pounds("")).toBeUndefined();
  });
});
