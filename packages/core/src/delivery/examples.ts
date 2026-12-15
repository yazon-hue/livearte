import type { Brief } from "./brief";
import type { Requirements } from "./requirements";

/**
 * A complete, realistic requirements set and a brief that passes validation, for a fictional
 * Leeds heating firm. Used by tests and as the worked example in the Strategist's prompt.
 * Every fact here is invented for the example and must never appear on a real client site.
 */
export const EXAMPLE_REQUIREMENTS: Requirements = {
  business: {
    tradingName: "Kirkstall Heating",
    sector: "trades",
    trade: "heating engineer",
    services: [
      { name: "Boiler repair", description: "Fault finding and repair on gas combi and system boilers", priceBasis: "from", priceFromPence: 8500 },
      { name: "Boiler servicing", description: "Annual service with Gas Safe record", priceBasis: "fixed", priceFromPence: 7900 },
      { name: "New boiler installation", description: "Worcester Bosch and Vaillant installs with a written fixed price", priceBasis: "quote" },
    ],
    areas: ["Leeds", "Kirkstall", "Headingley", "Horsforth", "Bramley"],
    phoneE164: "+441134960123",
    email: "jobs@kirkstallheating.example",
    address: { line1: "Unit 4, Abbey Mills", town: "Leeds", postcode: "LS5 3HP" },
    hours: { text: "Monday to Friday 8am to 6pm; Saturday 9am to 1pm", source: "owner email 2 December 2026" },
    yearsTrading: 14,
    guarantee: "12-month workmanship guarantee on every repair",
    responseTime: "Most weekday call-outs in LS4 to LS6 reached within two hours",
    insurance: "£2 million public liability",
    team: [
      { name: "Dan Whitaker", role: "Owner and engineer", qualifications: "Gas Safe registered" },
      { name: "Priya Shah", role: "Engineer" },
    ],
    accreditations: [{ body: "Gas Safe", number: "512345", registerUrl: "https://www.gassaferegister.co.uk/" }],
    company: {
      legalForm: "ltd",
      registeredName: "Kirkstall Heating Ltd",
      number: "08123456",
      registeredIn: "England and Wales",
      registeredOffice: { line1: "Unit 4, Abbey Mills", town: "Leeds", postcode: "LS5 3HP" },
    },
  },
  voice: {
    samples: [],
    answers: [],
    callTranscript:
      "Dan: We do boilers, mostly. Repairs, services, the odd new install. I tell people the price before I start, and if it's going to cost more I stop and ring them. Most of our work's in Kirkstall, Headingley, that way. People want someone who turns up when they said they would.",
  },
  reviews: [
    { text: "Dan turned up when he said he would and had the boiler going in an hour.", author: "Sarah M.", source: "Google", date: "2026-10-04", rating: 5 },
    { text: "Fair price, explained what was wrong, no upsell.", author: "Tom R.", source: "Google", date: "2026-09-18", rating: 5 },
    { text: "Priya serviced our boiler and left the kitchen cleaner than she found it.", author: "Helen K.", source: "Checkatrade", date: "2026-08-30", rating: 5 },
    { text: "Rang at 8am, fixed by lunchtime.", author: "Mo A.", source: "Google", date: "2026-07-12", rating: 5 },
    { text: "Quoted for a new boiler, stuck to the price exactly.", author: "Gareth P.", source: "Google", date: "2026-06-02", rating: 4 },
  ],
  brand: {
    artefacts: [{ kind: "van livery", description: "Bottle-green vans with white lettering", colourHex: "#1f5a3c" }],
    adjectives: ["sturdy", "local", "straight-talking"],
  },
  photos: [
    { assetId: "0b6f6d43-35a7-4d5e-9d38-2d7a1f6c1a01", description: "Dan fitting a combi boiler in a kitchen" },
    { assetId: "0b6f6d43-35a7-4d5e-9d38-2d7a1f6c1a02", description: "Green van outside a terrace in Kirkstall" },
    { assetId: "0b6f6d43-35a7-4d5e-9d38-2d7a1f6c1a03", description: "Finished boiler install with neat pipework" },
  ],
  goals: { primaryAction: "call" },
  competitors: [],
};

export const EXAMPLE_BRIEF: Brief = {
  personality: ["sturdy", "local", "straight-talking"],
  voiceProfile: "Short, plain sentences in the first person plural. Says 'boiler', 'job' and 'ring'. States prices before anything else and never oversells.",
  primaryAction: "call",
  ctaLabel: "Call 0113 496 0123",
  palette: [
    { role: "primary", value: "oklch(0.42 0.09 155)", source: "van livery bottle green #1f5a3c" },
    { role: "accent", value: "oklch(0.85 0.15 90)", source: "hi-vis trim on the van livery" },
    { role: "ink", value: "oklch(0.22 0.01 155)", source: "tinted neutral" },
    { role: "surface", value: "oklch(0.98 0.005 155)", source: "tinted neutral" },
    { role: "line", value: "oklch(0.55 0.02 155)", source: "tinted neutral" },
  ],
  typography: {
    heading: { family: "Barlow Condensed", weights: [600, 700], rationale: "Condensed, signwriter-like letterforms echo the van lettering: sturdy and plain." },
    body: { family: "Source Sans 3", weights: [400, 600], rationale: "Open, readable at small sizes on phones; no personality that fights the headings." },
  },
  radiusPx: [4],
  layoutIdea: "A job sheet: each section reads like a line on a quote, with prices aligned right.",
  signatureDetail: "Postcode districts set as small badges in the livery green.",
  imagery: { mode: "photo" },
  motion: {},
  pages: [
    {
      path: "/",
      kind: "home",
      title: "Kirkstall Heating: boiler repair and servicing in Leeds",
      h1: "Boiler repairs and servicing in Leeds",
      purpose: "Get a homeowner with a boiler fault to ring",
      sections: [
        { name: "Hero", content: "H1, response time, call button, Gas Safe number", composition: "3fr/2fr, text left, van photo right", briefSource: "requirements.business.responseTime" },
        { name: "Prices", content: "Service prices as a job sheet", composition: "single column list, prices right", briefSource: "requirements.business.services" },
        { name: "Reviews", content: "Three reviews quoted word for word with source and date", composition: "offset two-column", briefSource: "requirements.reviews" },
      ],
    },
  ],
  claims: [
    { text: "14 years trading", source: "business.yearsTrading" },
    { text: "Gas Safe registered 512345", source: "business.accreditations[0].number" },
    { text: "12-month workmanship guarantee", source: "business.guarantee" },
  ],
  properNouns: ["Worcester Bosch", "Vaillant"],
};
