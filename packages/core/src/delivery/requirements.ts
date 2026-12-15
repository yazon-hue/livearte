import { z } from "zod";

/**
 * What the customer supplies before any design work (skill workflow step 1, rule D6).
 * Every factual claim on the finished site must trace back to a field here (rule C11).
 */

const text = z.string().trim().min(1);
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD");

export const SECTORS = ["trades", "restaurant", "professional", "retail", "other"] as const;
export const PRIMARY_ACTIONS = ["call", "quote", "book", "visit", "enquire"] as const;

export const RequirementsSchema = z.object({
  business: z.object({
    tradingName: text,
    sector: z.enum(SECTORS),
    /** Plain-English trade, e.g. "plumber", "Italian restaurant". */
    trade: text,
    services: z
      .array(
        z.object({
          name: text,
          description: text,
          priceBasis: z.enum(["fixed", "from", "hourly", "day_rate", "quote"]),
          /** Prices in pence, so £85 is 8500. */
          priceFromPence: z.number().int().nonnegative().optional(),
          priceToPence: z.number().int().nonnegative().optional(),
        }),
      )
      .min(1),
    areas: z.array(text).min(1),
    phoneE164: z.string().regex(/^\+44\d{9,10}$/, "UK number in +44 format"),
    email: z.email(),
    address: z.object({ line1: text, town: text, postcode: text }).optional(),
    hours: z.object({ text: text, source: text }).optional(),
    yearsTrading: z.number().int().nonnegative().optional(),
    guarantee: text.optional(),
    responseTime: text.optional(),
    insurance: text.optional(),
    team: z.array(z.object({ name: text, role: text, qualifications: text.optional() })).default([]),
    accreditations: z.array(z.object({ body: text, number: text, registerUrl: z.url() })).default([]),
    /** Set when the business genuinely has no accreditations, with the reason (sector requirement C16). */
    noAccreditationsReason: text.optional(),
    company: z.object({
      legalForm: z.enum(["ltd", "llp", "plc", "sole_trader", "partnership", "other"]),
      registeredName: text.optional(),
      number: text.optional(),
      registeredIn: z.enum(["England and Wales", "Scotland", "Northern Ireland", "Wales", "England"]).optional(),
      registeredOffice: z.object({ line1: text, town: text, postcode: text }).optional(),
    }),
    hygieneRating: z.number().int().min(0).max(5).optional(),
  }),
  voice: z.object({
    /** The owner's own writing: emails, quotes, posts, review replies (rule C17). */
    samples: z.array(text).default([]),
    /** Short answers in the owner's own words to the form's voice questions; they count as samples. */
    answers: z.array(z.object({ question: text, answer: text })).default([]),
    callTranscript: text.optional(),
  }),
  reviews: z.array(z.object({ text: text, author: text, source: text, date: isoDate, rating: z.number().min(1).max(5).optional() })).default([]),
  aggregateRating: z.object({ value: z.number(), count: z.number().int(), source: text, asOf: isoDate, url: z.url() }).optional(),
  /** Where the business's reviews can be read (Google, Checkatrade, Trustpilot...), for the team to check. */
  reviewsUrl: z.url().optional(),
  brand: z.object({
    /** Things the palette may come from: logo, van livery, shopfront, uniform, signage, menu (rule K5). */
    artefacts: z.array(z.object({ kind: text, description: text, colourHex: z.string().regex(/^#[0-9a-f]{6}$/i).optional(), assetId: z.uuid().optional() })).default([]),
    /** The owner's own words about the business, used for the three personality adjectives (T11). */
    adjectives: z.array(text).default([]),
  }),
  /** Usable real photos, by asset id. */
  photos: z.array(z.object({ assetId: z.uuid(), description: text })).default([]),
  goals: z.object({ primaryAction: z.enum(PRIMARY_ACTIONS), notes: text.optional() }),
  existingSiteUrl: z.url().optional(),
  competitors: z.array(text).default([]),
});

export type Requirements = z.infer<typeof RequirementsSchema>;

export interface RequirementsCheck {
  complete: boolean;
  /** What must be supplied before design can start. Each item names the field and why. */
  missing: string[];
  /** Allowed gaps that change how the site is built. */
  fallbacks: string[];
}

/** Owner's own writing needed before copy (C17): samples plus answers to the voice questions. */
export const MIN_VOICE_SAMPLES = 3;
/** Below this many real reviews the site has no testimonials section (R1). */
export const MIN_REVIEWS_FOR_TESTIMONIALS = 5;

/** The D6 brief gate: design work does not start until this passes. */
export function checkRequirements(req: Requirements): RequirementsCheck {
  const b = req.business;
  const missing: string[] = [];
  const fallbacks: string[] = [];

  const voice = req.voice.samples.length + req.voice.answers.length;
  if (voice < MIN_VOICE_SAMPLES && !req.voice.callTranscript)
    missing.push(`voice.samples: need ${MIN_VOICE_SAMPLES} pieces of the owner's own writing (samples or answers to the voice questions) or a call transcript (have ${voice}) [C17]`);
  if (b.services.some((s) => s.priceBasis !== "quote" && s.priceFromPence === undefined))
    missing.push("business.services: every service priced other than by quote needs a price [C16]");
  if (b.yearsTrading === undefined) missing.push("business.yearsTrading [C16]");
  if (b.team.length === 0) missing.push("business.team: at least one named person [C16]");
  if (b.accreditations.length === 0 && !b.noAccreditationsReason)
    missing.push("business.accreditations: registration numbers, or noAccreditationsReason [R6]");
  if (b.sector === "restaurant" || req.goals.primaryAction === "visit") {
    if (!b.hours) missing.push("business.hours: opening hours and where they come from [R8]");
    if (!b.address) missing.push("business.address [R8]");
  }
  if (["ltd", "llp", "plc"].includes(b.company.legalForm)) {
    const c = b.company;
    if (!c.registeredName || !c.number || !c.registeredIn || !c.registeredOffice)
      missing.push("business.company: registered name, number, place of registration and registered office [R5]");
  }
  if (req.brand.artefacts.length === 0) missing.push("brand.artefacts: at least one logo, livery, shopfront, uniform or menu to take colours from [K5]");

  if (req.reviews.length < MIN_REVIEWS_FOR_TESTIMONIALS)
    fallbacks.push(
      `Only ${req.reviews.length} reviews: leave out the testimonials section (R1). Show a rating only if aggregateRating is supplied, with its source and count. Never write, pad or paraphrase reviews`,
    );
  if (req.photos.length < 3) fallbacks.push(`Only ${req.photos.length} usable photos: build type-led (I5) and send the shot list`);

  return { complete: missing.length === 0, missing, fallbacks };
}

/** Resolve a dotted path like "business.team[0].name" or "reviews[2]" in the requirements. */
export function resolvePath(req: unknown, path: string): unknown {
  const parts = path.match(/[^.[\]]+/g) ?? [];
  let cur: unknown = req;
  for (const p of parts) {
    if (cur === null || typeof cur !== "object") return undefined;
    cur = (cur as Record<string, unknown>)[p];
  }
  return cur;
}

export function isPresent(v: unknown): boolean {
  if (v === undefined || v === null) return false;
  if (typeof v === "string") return v.trim().length > 0;
  if (Array.isArray(v)) return v.length > 0;
  return true;
}
