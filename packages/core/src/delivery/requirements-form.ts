import { normalisePhoneUk } from "../policy/normalise";
import type { Requirements } from "./requirements";

/**
 * The customer portal's requirements form is plain HTML (no script), so its fields are flat
 * names like "service.2.name". These two functions convert between that and Requirements.
 * Validation stays with RequirementsSchema; this only reshapes and tidies what was typed.
 */
export const FORM_ROWS = { service: 8, team: 4, accr: 4, review: 10, artefact: 3 } as const;
/** Rows shown before the "add more" fold; the rest are tucked away. */
export const FORM_SHOWN = { service: 3, team: 1, accr: 1, review: 3, artefact: 1 } as const;

/** Quick questions for owners with nothing written to hand. Each answer counts as a voice sample (C17). */
export const VOICE_QUESTIONS = [
  "How would you describe what you do to a new customer?",
  "What do customers most often thank you for?",
  "Write a quick reply to someone asking for a quote.",
] as const;

export type FormFields = Record<string, string | undefined>;
export interface FormAsset {
  id: string;
  kind: string;
  description: string | null;
}

const s = (v: string | undefined) => (v ?? "").trim();
const opt = (v: string | undefined) => s(v) || undefined;
const lines = (v: string | undefined) =>
  s(v)
    .split(/\r?\n|,/)
    .map((x) => x.trim())
    .filter(Boolean);
/** "£1,250.50" → 125050. Anything that isn't money is passed through so validation names it. */
export function pounds(v: string | undefined): number | string | undefined {
  const t = s(v).replace(/[£,\s]/g, "");
  if (!t) return undefined;
  return /^\d+(\.\d{1,2})?$/.test(t) ? Math.round(Number(t) * 100) : s(v);
}
const int = (v: string | undefined) => {
  const t = s(v);
  if (!t) return undefined;
  return /^\d+$/.test(t) ? Number(t) : t;
};
const num = (v: string | undefined) => {
  const t = s(v);
  if (!t) return undefined;
  return Number.isFinite(Number(t)) ? Number(t) : t;
};
const range = (n: number) => [...Array(n).keys()];
const place = (f: FormFields, p: string) => {
  const line1 = opt(f[`${p}.line1`]);
  const town = opt(f[`${p}.town`]);
  const postcode = opt(f[`${p}.postcode`]);
  return line1 || town || postcode ? { line1: line1 ?? "", town: town ?? "", postcode: postcode ?? "" } : undefined;
};

/** An overall rating only when every part of it is given, so the site can show its source and count (R3). */
function rating(f: FormFields) {
  const value = opt(f["rating.value"]);
  const count = opt(f["rating.count"]);
  const source = opt(f["rating.source"]);
  const url = opt(f["rating.url"]);
  if (!value || !count || !source || !url) return undefined;
  return { value: num(value), count: int(count), source, url, asOf: opt(f["rating.asOf"]) ?? new Date().toISOString().slice(0, 10) };
}

export function requirementsFromForm(f: FormFields, assets: FormAsset[] = []): unknown {
  // Blank optional boxes are left out entirely, not saved as empty values.
  return JSON.parse(JSON.stringify(shape(f, assets)));
}

function shape(f: FormFields, assets: FormAsset[]) {
  const phone = s(f["business.phone"]);
  const legalForm = s(f["company.legalForm"]);
  const incorporated = ["ltd", "llp", "plc"].includes(legalForm);

  return {
    business: {
      tradingName: s(f["business.tradingName"]),
      sector: s(f["business.sector"]),
      trade: s(f["business.trade"]),
      services: range(FORM_ROWS.service)
        .filter((i) => s(f[`service.${i}.name`]))
        .map((i) => ({
          name: s(f[`service.${i}.name`]),
          description: s(f[`service.${i}.description`]),
          priceBasis: s(f[`service.${i}.basis`]) || "quote",
          priceFromPence: pounds(f[`service.${i}.from`]),
          priceToPence: pounds(f[`service.${i}.to`]),
        })),
      areas: lines(f["business.areas"]),
      phoneE164: (phone && normalisePhoneUk(phone)) || phone,
      email: s(f["business.email"]).toLowerCase(),
      address: place(f, "address"),
      hours: opt(f["business.hours"]) ? { text: s(f["business.hours"]), source: "customer, via the portal" } : undefined,
      yearsTrading: int(f["business.yearsTrading"]),
      guarantee: opt(f["business.guarantee"]),
      responseTime: opt(f["business.responseTime"]),
      insurance: opt(f["business.insurance"]),
      team: range(FORM_ROWS.team)
        .filter((i) => s(f[`team.${i}.name`]))
        .map((i) => ({ name: s(f[`team.${i}.name`]), role: s(f[`team.${i}.role`]), qualifications: opt(f[`team.${i}.qualifications`]) })),
      accreditations: range(FORM_ROWS.accr)
        .filter((i) => s(f[`accr.${i}.body`]))
        .map((i) => ({ body: s(f[`accr.${i}.body`]), number: s(f[`accr.${i}.number`]), registerUrl: s(f[`accr.${i}.url`]) })),
      noAccreditationsReason: opt(f["business.noAccreditationsReason"]),
      company: {
        legalForm,
        registeredName: incorporated ? opt(f["company.registeredName"]) : undefined,
        number: incorporated ? opt(f["company.number"])?.toUpperCase() : undefined,
        registeredIn: incorporated ? opt(f["company.registeredIn"]) : undefined,
        registeredOffice: incorporated ? place(f, "office") : undefined,
      },
      hygieneRating: int(f["business.hygieneRating"]),
    },
    voice: {
      samples: s(f["voice.samples"])
        .split(/^\s*---\s*$/m)
        .map((x) => x.trim())
        .filter(Boolean),
      answers: VOICE_QUESTIONS.map((question, i) => ({ question, answer: s(f[`voice.answer.${i}`]) })).filter((a) => a.answer),
    },
    reviews: range(FORM_ROWS.review)
      .filter((i) => s(f[`review.${i}.text`]))
      .map((i) => ({
        text: s(f[`review.${i}.text`]),
        author: s(f[`review.${i}.author`]),
        source: s(f[`review.${i}.source`]),
        date: s(f[`review.${i}.date`]),
        rating: num(f[`review.${i}.rating`]),
      })),
    aggregateRating: rating(f),
    // A full rating carries its own link; a link on its own is kept for the team to check.
    reviewsUrl: rating(f) ? undefined : opt(f["rating.url"]),
    brand: {
      artefacts: [
        ...assets.filter((a) => a.kind === "logo" || a.kind === "brand").map((a) => ({ kind: a.kind, description: a.description ?? a.kind, assetId: a.id })),
        ...range(FORM_ROWS.artefact)
          .filter((i) => s(f[`artefact.${i}.description`]))
          .map((i) => ({ kind: s(f[`artefact.${i}.kind`]) || "other", description: s(f[`artefact.${i}.description`]), colourHex: opt(f[`artefact.${i}.colour`]) })),
      ],
      adjectives: lines(f["brand.adjectives"]),
    },
    photos: assets.filter((a) => a.kind === "photo" && a.description).map((a) => ({ assetId: a.id, description: a.description! })),
    goals: { primaryAction: s(f["goals.primaryAction"]), notes: opt(f["goals.notes"]) },
    existingSiteUrl: opt(f["existingSiteUrl"]),
    competitors: lines(f["competitors"]),
  };
}

const money = (p: number | undefined) => (p === undefined ? "" : (p / 100).toFixed(p % 100 ? 2 : 0));

/** Prefill the form from saved requirements, so customers can come back and finish. */
export function formFromRequirements(r: Requirements): FormFields {
  const b = r.business;
  const f: FormFields = {
    "business.tradingName": b.tradingName,
    "business.sector": b.sector,
    "business.trade": b.trade,
    "business.areas": b.areas.join(", "),
    "business.phone": b.phoneE164,
    "business.email": b.email,
    "address.line1": b.address?.line1,
    "address.town": b.address?.town,
    "address.postcode": b.address?.postcode,
    "business.hours": b.hours?.text,
    "business.yearsTrading": b.yearsTrading?.toString(),
    "business.guarantee": b.guarantee,
    "business.responseTime": b.responseTime,
    "business.insurance": b.insurance,
    "business.noAccreditationsReason": b.noAccreditationsReason,
    "business.hygieneRating": b.hygieneRating?.toString(),
    "company.legalForm": b.company.legalForm,
    "company.registeredName": b.company.registeredName,
    "company.number": b.company.number,
    "company.registeredIn": b.company.registeredIn,
    "office.line1": b.company.registeredOffice?.line1,
    "office.town": b.company.registeredOffice?.town,
    "office.postcode": b.company.registeredOffice?.postcode,
    "voice.samples": r.voice.samples.join("\n---\n"),
    "rating.value": r.aggregateRating?.value.toString(),
    "rating.count": r.aggregateRating?.count.toString(),
    "rating.source": r.aggregateRating?.source,
    "rating.asOf": r.aggregateRating?.asOf,
    "rating.url": r.aggregateRating?.url ?? r.reviewsUrl,
    "brand.adjectives": r.brand.adjectives.join(", "),
    "goals.primaryAction": r.goals.primaryAction,
    "goals.notes": r.goals.notes,
    existingSiteUrl: r.existingSiteUrl,
    competitors: r.competitors.join("\n"),
  };
  b.services.forEach((x, i) => {
    Object.assign(f, {
      [`service.${i}.name`]: x.name,
      [`service.${i}.description`]: x.description,
      [`service.${i}.basis`]: x.priceBasis,
      [`service.${i}.from`]: money(x.priceFromPence),
      [`service.${i}.to`]: money(x.priceToPence),
    });
  });
  b.team.forEach((x, i) => Object.assign(f, { [`team.${i}.name`]: x.name, [`team.${i}.role`]: x.role, [`team.${i}.qualifications`]: x.qualifications }));
  b.accreditations.forEach((x, i) => Object.assign(f, { [`accr.${i}.body`]: x.body, [`accr.${i}.number`]: x.number, [`accr.${i}.url`]: x.registerUrl }));
  r.voice.answers.forEach((a) => {
    const i = VOICE_QUESTIONS.indexOf(a.question as (typeof VOICE_QUESTIONS)[number]);
    if (i >= 0) f[`voice.answer.${i}`] = a.answer;
  });
  r.reviews.forEach((x, i) =>
    Object.assign(f, { [`review.${i}.text`]: x.text, [`review.${i}.author`]: x.author, [`review.${i}.source`]: x.source, [`review.${i}.date`]: x.date, [`review.${i}.rating`]: x.rating?.toString() }),
  );
  r.brand.artefacts
    .filter((a) => !a.assetId)
    .forEach((x, i) => Object.assign(f, { [`artefact.${i}.kind`]: x.kind, [`artefact.${i}.description`]: x.description, [`artefact.${i}.colour`]: x.colourHex }));
  return f;
}

/** Plain-English names for validation paths, so the customer knows which box to fix. */
export function describeField(path: string): string {
  const parts = path.split(".");
  const row = (label: string) => `${label} ${Number(parts.find((p) => /^\d+$/.test(p))) + 1}`;
  const names: Record<string, string> = {
    tradingName: "Business name",
    sector: "Type of business",
    trade: "What you do",
    areas: "Areas you cover",
    phoneE164: "Phone number (a UK number)",
    email: "Email address",
    yearsTrading: "Years trading",
    hygieneRating: "Food hygiene rating",
    legalForm: "How the business is set up",
    primaryAction: "What you most want visitors to do",
    existingSiteUrl: "Current website address",
    priceFromPence: "price from",
    priceToPence: "price to",
    registerUrl: "link to the register",
    date: "date (YYYY-MM-DD)",
    reviewsUrl: "Link to your reviews",
  };
  const last = parts.at(-1)!;
  if (parts[1] === "services") return `${row("Service")}: ${names[last] ?? last}`;
  if (parts[1] === "team") return `${row("Team member")}: ${last}`;
  if (parts[1] === "accreditations") return `${row("Accreditation")}: ${names[last] ?? last}`;
  if (parts[0] === "aggregateRating") return `Overall rating: ${last === "url" ? "link" : last}`;
  if (parts[0] === "reviews") return `${row("Review")}: ${names[last] ?? last}`;
  if (parts[1] === "address") return `Address: ${last}`;
  if (parts[2] === "registeredOffice") return `Registered office: ${last}`;
  return names[last] ?? path;
}
