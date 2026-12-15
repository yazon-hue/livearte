import { randomUUID } from "node:crypto";
import type { FastifyInstance, FastifyReply } from "fastify";
import formbody from "@fastify/formbody";
import multipart from "@fastify/multipart";
import { eq } from "drizzle-orm";
import { schema, type Db } from "@livearte/db";
import {
  ASSET_KINDS,
  checkRequirements,
  assertAssetRoom,
  FORM_ROWS,
  FORM_SHOWN,
  formFromRequirements,
  latestRequirements,
  PolicyError,
  projectAssets,
  projectForEngagement,
  raiseEscalation,
  recordAsset,
  RequirementsSchema,
  resolvePortalToken,
  submitRequirementsForm,
  ValidationError,
  VOICE_QUESTIONS,
  type FormFields,
} from "@livearte/core";
import { MissingIntegrationError, sniffUpload, type AssetStore } from "@livearte/integrations";
import { esc, page } from "./html";

export interface DetailsDeps {
  db: Db;
  store: AssetStore;
  /** Where customers can email things the portal can't take. */
  contactEmail: string;
}

const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;

const LABELS = {
  sector: { trades: "Trade or home services", restaurant: "Restaurant, café or takeaway", professional: "Professional services", retail: "Shop or retail", other: "Something else" },
  action: { call: "Phone us", quote: "Ask for a quote", book: "Book online", visit: "Visit us", enquire: "Send an enquiry" },
  basis: { quote: "Priced by quote", fixed: "Fixed price", from: "From a price", hourly: "Hourly rate", day_rate: "Day rate" },
  legal: { sole_trader: "Sole trader", partnership: "Partnership", ltd: "Limited company (Ltd)", llp: "LLP", plc: "PLC", other: "Other" },
  registered: { "England and Wales": "England and Wales", Scotland: "Scotland", "Northern Ireland": "Northern Ireland" },
  kind: { photo: "Photo of your work, team or premises", logo: "Your logo", brand: "Van, shopfront, uniform, menu or signage" },
} as const;

/** Readable explanations for what the brief gate still needs (it speaks in field paths). */
function explainMissing(m: string): string {
  const key = m.split(":")[0]!.replace(/\s*\[.*$/, "").trim();
  const text: Record<string, string> = {
    "voice.samples": "Three short answers or pieces of your own writing, under \u201cIn your own words\u201d. We write your site in your voice.",
    "business.services": "A price for every service that isn't priced by quote.",
    "business.yearsTrading": "How many years you've been trading.",
    "business.team": "At least one named person in the business.",
    "business.accreditations": "Your trade registrations or memberships, or tell us you don't have any and why.",
    "business.hours": "Your opening hours.",
    "business.address": "Your address.",
    "business.company": "Your company's registered name, number, where it's registered and its registered office.",
    "brand.artefacts": "Something we can take your colours from: upload a logo or photo of your van, shopfront or menu, or describe it.",
  };
  return text[key] ?? m;
}

type FieldOpts = { type?: string; hint?: string; required?: boolean; need?: boolean; ph?: string };
const NEED = `<span class="need">Needed</span>`;
function input(f: FormFields, name: string, label: string, opts: FieldOpts = {}) {
  const id = name.replace(/\./g, "-");
  return `<div class="field"><label for="${id}">${esc(label)}${opts.need ? NEED : ""}${opts.hint ? `<span class="hint">${esc(opts.hint)}</span>` : ""}</label><input type="${opts.type ?? "text"}" id="${id}" name="${esc(name)}" value="${esc(f[name])}"${opts.ph ? ` placeholder="${esc(opts.ph)}"` : ""}${opts.required ? " required" : ""}></div>`;
}
function area(f: FormFields, name: string, label: string, hint?: string, opts: { need?: boolean; ph?: string } = {}) {
  const id = name.replace(/\./g, "-");
  return `<div class="field"><label for="${id}">${esc(label)}${opts.need ? NEED : ""}${hint ? `<span class="hint">${esc(hint)}</span>` : ""}</label><textarea id="${id}" name="${esc(name)}"${opts.ph ? ` placeholder="${esc(opts.ph)}"` : ""}>${esc(f[name])}</textarea></div>`;
}
function select(f: FormFields, name: string, label: string, options: Record<string, string>, blank = "Choose one", need = false) {
  const id = name.replace(/\./g, "-");
  const opts = Object.entries(options)
    .map(([v, l]) => `<option value="${esc(v)}"${f[name] === v ? " selected" : ""}>${esc(l)}</option>`)
    .join("");
  return `<div class="field"><label for="${id}">${esc(label)}${need ? NEED : ""}</label><select id="${id}" name="${esc(name)}"><option value="">${esc(blank)}</option>${opts}</select></div>`;
}
const rows = (n: number, render: (i: number) => string) => [...Array(n).keys()].map(render).join("");

/** True when any box of rows [from, to) under this prefix has something in it. */
const anyFilled = (f: FormFields, prefix: string, from: number, to: number) =>
  Object.entries(f).some(([k, v]) => {
    const m = k.match(new RegExp(`^${prefix}\\.(\\d+)\\.`));
    return m && Number(m[1]) >= from && Number(m[1]) < to && (v ?? "").trim() !== "";
  });
/** The first `shown` rows, then the rest folded behind "Add more", opened if any are already filled. */
function rowsWithMore(f: FormFields, prefix: keyof typeof FORM_ROWS, label: string, render: (i: number) => string) {
  const total = FORM_ROWS[prefix];
  const shown = FORM_SHOWN[prefix];
  const extra = [...Array(total - shown).keys()].map((i) => render(i + shown)).join("");
  return `${rows(shown, render)}<details class="more"${anyFilled(f, prefix, shown, total) ? " open" : ""}><summary>${esc(label)}</summary>${extra}</details>`;
}

function detailsForm(t: string, f: FormFields, photoCount: number): string {
  const leg = (n: number, title: string, intro: string) => `<legend><span class="num">${n}</span>${esc(title)}</legend><p class="intro">${esc(intro)}</p>`;
  const visits = ["address.line1", "address.town", "address.postcode", "business.hours"].some((k) => (f[k] ?? "").trim());
  const extrasFilled = ["business.responseTime", "business.guarantee", "business.insurance", "business.hygieneRating", "goals.notes", "existingSiteUrl", "competitors"].some((k) => (f[k] ?? "").trim());
  return `<div class="box"><strong>About 10 minutes.</strong> Part one is the essentials we need to start designing. Part two is optional extras. You can save at any point and come back later. Boxes marked ${NEED} must be filled in; the grey text in a box is only an example.</div>
<form method="post" action="/portal/${t}/details" novalidate>
<h2>Part one: the essentials</h2>
<fieldset>${leg(1, "Your business", "How customers know you and how they get in touch.")}
${input(f, "business.tradingName", "Business name, as customers know it", { required: true, need: true, ph: "Harbour Plumbing" })}
<div class="row">${select(f, "business.sector", "Type of business", LABELS.sector, "Choose one", true)}${input(f, "business.trade", "What you do", { hint: "In a few words", ph: "Plumber and heating engineer" })}</div>
${input(f, "business.areas", "Areas you cover", { hint: "Separated by commas", ph: "Bournemouth, Poole, Christchurch" })}
<div class="row">${input(f, "business.phone", "Phone number for customers", { type: "tel", ph: "07700 900123" })}${input(f, "business.email", "Email for customer enquiries", { type: "email", ph: "hello@yourbusiness.co.uk" })}</div>
${input(f, "business.yearsTrading", "Years trading", { type: "number", need: true, ph: "12" })}
<details class="more"${visits ? " open" : ""}><summary>Do customers come to you? Add your address and opening hours</summary>
<p class="intro">Needed for restaurants, shops and anyone whose customers visit.</p>
<div class="row">${input(f, "address.line1", "Street address", { ph: "12 High Street" })}${input(f, "address.town", "Town", { ph: "Poole" })}${input(f, "address.postcode", "Postcode", { ph: "BH15 1AA" })}</div>
${input(f, "business.hours", "Opening hours", { ph: "Monday to Friday 8am to 6pm, Saturday 9am to 1pm" })}
</details>
</fieldset>

<fieldset class="legal">${leg(2, "How the business is set up", "Limited companies must show their company details on their website by law, so we ask for those too.")}
${select(f, "company.legalForm", "Business type", LABELS.legal, "Choose one", true)}
<div class="company-extra">
<div class="row">${input(f, "company.registeredName", "Registered company name", { ph: "Harbour Plumbing Ltd" })}${input(f, "company.number", "Company number", { ph: "01234567" })}</div>
${select(f, "company.registeredIn", "Registered in", LABELS.registered)}
<div class="row">${input(f, "office.line1", "Registered office", { ph: "1 Office Road" })}${input(f, "office.town", "Town")}${input(f, "office.postcode", "Postcode")}</div>
</div>
</fieldset>

<fieldset>${leg(3, "You and your team", "At least one real person, so customers know who they're dealing with.")}
${rowsWithMore(f, "team", "Add more people", (i) => `<div class="row">${input(f, `team.${i}.name`, i === 0 ? "Your name" : `Person ${i + 1}: name`, { need: i === 0, ph: i === 0 ? "Dan Harris" : "" })}${input(f, `team.${i}.role`, "Role", { ph: i === 0 ? "Owner and lead plumber" : "" })}${input(f, `team.${i}.qualifications`, "Qualifications (optional)", { ph: i === 0 ? "NVQ Level 3" : "" })}</div>`)}
</fieldset>

<fieldset>${leg(4, "Services and prices", "Your main jobs. Add a price only if you're happy for it to appear on your site.")}
${rowsWithMore(
  f,
  "service",
  "Add more services",
  (i) => `<div class="box" style="margin:1rem 0"><div class="row">${input(f, `service.${i}.name`, `Service ${i + 1}`, { ph: i === 0 ? "Boiler servicing" : "" })}${select(f, `service.${i}.basis`, "How it's priced", LABELS.basis, "Priced by quote")}</div>
${input(f, `service.${i}.description`, "Short description (optional)", { ph: i === 0 ? "Annual safety check and service for gas boilers" : "" })}<div class="row">${input(f, `service.${i}.from`, "Price from (£)", { ph: i === 0 ? "80" : "" })}${input(f, `service.${i}.to`, "Up to (£, optional)")}</div></div>`,
)}
</fieldset>

<fieldset>${leg(5, "Registrations and memberships", "Trade bodies such as Gas Safe, NICEIC, FENSA or TrustMark. We link to the official register so visitors can check. Fill in one, or tell us why you have none.")}
${rowsWithMore(f, "accr", "Add more registrations", (i) => `<div class="row">${input(f, `accr.${i}.body`, `Body ${i + 1}`, { ph: i === 0 ? "Gas Safe" : "" })}${input(f, `accr.${i}.number`, "Your number", { ph: i === 0 ? "123456" : "" })}${input(f, `accr.${i}.url`, "Link to your entry (optional)", { type: "url" })}</div>`)}
${input(f, "business.noAccreditationsReason", "None? Tell us why", { need: true, hint: "Only if you have none above", ph: "Not required for garden design" })}
</fieldset>

<fieldset>${leg(6, "In your own words", "So your website sounds like you, not a template. Answer these quickly, the way you'd say it to a customer. Three answers is enough.")}
${VOICE_QUESTIONS.map((q, i) => area(f, `voice.answer.${i}`, q, undefined, { need: i === 0 })).join("")}
<details class="more"${(f["voice.samples"] ?? "").trim() ? " open" : ""}><summary>Or paste things you've already written</summary>
${area(f, "voice.samples", "Emails, quotes, texts or social posts", "Put a line with just --- between each one. Each counts the same as an answer above.", { ph: "Thanks for getting in touch, I can come round Tuesday morning.\n---\nAll done today. The leak was a worn washer, now replaced." })}
</details>
${input(f, "brand.adjectives", "Three words that describe your business", { hint: "Separated by commas", ph: "reliable, tidy, friendly" })}
</fieldset>

<fieldset>${leg(7, "Reviews", "Copy your best reviews word for word. With 5 or more we add a reviews section; with fewer we leave it out. We never write or change reviews. Nothing here is required.")}
<div class="row">${input(f, "rating.url", "Link to your reviews", { type: "url", ph: "https://g.page/your-business" })}${input(f, "rating.source", "Where", { ph: "Google" })}</div>
<div class="row">${input(f, "rating.value", "Overall score", { ph: "4.9" })}${input(f, "rating.count", "Number of reviews", { type: "number", ph: "37" })}</div>
${rowsWithMore(
  f,
  "review",
  "Add more reviews",
  (i) => `<div class="box" style="margin:1rem 0">${area(f, `review.${i}.text`, `Review ${i + 1}`, undefined, { ph: i === 0 ? "Dan fixed our boiler the same day and left everything spotless." : "" })}<div class="row">${input(f, `review.${i}.author`, "Name as shown", { ph: i === 0 ? "Sarah P." : "" })}${input(f, `review.${i}.source`, "Where", { ph: i === 0 ? "Google" : "" })}${input(f, `review.${i}.date`, "Date", { type: "date" })}${input(f, `review.${i}.rating`, "Stars", { type: "number", ph: i === 0 ? "5" : "" })}</div></div>`,
)}
</fieldset>

<fieldset>${leg(8, "Colours", "We take your colours from something you already use: your logo, van, shopfront or uniform. Describe one, or upload a photo of it.")}
<p class="intro"><a href="/portal/${t}/photos">Upload your logo or photos</a> (photos uploaded so far: ${photoCount})</p>
${rowsWithMore(f, "artefact", "Add another", (i) => `<div class="row">${input(f, `artefact.${i}.kind`, "What it is", { need: i === 0, ph: i === 0 ? "Van" : "" })}${input(f, `artefact.${i}.description`, "Describe it", { ph: i === 0 ? "Navy van with white lettering" : "" })}${input(f, `artefact.${i}.colour`, "Colour code (optional)", { ph: i === 0 ? "#1f3a5c" : "" })}</div>`)}
</fieldset>

<fieldset>${leg(9, "Your goal", "The one thing your website should get visitors to do.")}
${select(f, "goals.primaryAction", "What do you most want visitors to do?", LABELS.action, "Choose one", true)}
</fieldset>

<details class="extras"${extrasFilled ? " open" : ""}><summary>Part two: make it even better (optional)</summary>
<fieldset>${leg(10, "Extra details", "Anything here helps, but none of it is needed.")}
<div class="row">${input(f, "business.responseTime", "How quickly you usually reply", { ph: "Same day" })}${input(f, "business.guarantee", "Guarantee you offer", { ph: "12 months on all work" })}</div>
<div class="row">${input(f, "business.insurance", "Insurance you hold", { ph: "£2m public liability" })}${input(f, "business.hygieneRating", "Food hygiene rating (food businesses)", { type: "number", ph: "5" })}</div>
${area(f, "goals.notes", "Anything else we should know?", undefined, { ph: "We'd like more boiler installation work and fewer small call-outs." })}
${input(f, "existingSiteUrl", "Your current website, if you have one", { type: "url", ph: "https://" })}
${area(f, "competitors", "Businesses you compete with", "One per line")}
</fieldset>
</details>
<p style="margin-top:2rem"><button>Save my details</button></p><p class="note">You can save and come back to finish later.</p></form>`;
}

function uploadForm(t: string, assets: { kind: string; filename: string; description: string | null }[], contactEmail: string) {
  const kinds = Object.entries(LABELS.kind)
    .map(([v, l]) => `<option value="${v}">${esc(l)}</option>`)
    .join("");
  return `<h1>Your photos and logo</h1>
<p>Real photos make the biggest difference: you at work, your team, finished jobs, your premises. Phone photos are fine.</p>
<form method="post" action="/portal/${t}/photos" enctype="multipart/form-data">
<label for="kind">What is it?</label><select id="kind" name="kind">${kinds}</select>
<label for="description">What does it show?<span class="hint">For example: Dan fitting a boiler in Headingley</span></label><input type="text" id="description" name="description" required maxlength="300">
<label for="file">Choose a file<span class="hint">JPEG, PNG, WebP, HEIC or PDF, up to 15MB</span></label><input type="file" id="file" name="file" accept="image/*,application/pdf" required>
<p><button>Upload</button></p></form>
${assets.length ? `<h2>Uploaded (${assets.length})</h2><ul>${assets.map((a) => `<li>${esc(a.description ?? a.filename)} <span class="hint">${esc(LABELS.kind[a.kind as keyof typeof LABELS.kind] ?? a.kind)}</span></li>`).join("")}</ul>` : ""}
<p class="note">Too many to upload one at a time? Email them to <a href="mailto:${esc(contactEmail)}">${esc(contactEmail)}</a>.</p>
<p><a href="/portal/${t}/details">Back to your details</a></p>`;
}

export function registerDetails(app: FastifyInstance, deps: DetailsDeps): void {
  const { db } = deps;
  const html = (reply: FastifyReply, status: number, title: string, body: string) => reply.code(status).type("text/html; charset=utf-8").send(page(title, body));
  const notFound = (reply: FastifyReply) => html(reply, 404, "Link not found", `<h1>This link has expired or isn't valid</h1><p>Reply to our email and we'll send you a fresh link.</p>`);

  /** The project behind a link, once the deposit has cleared. */
  async function open(token: string) {
    const engagementId = await resolvePortalToken(db, token);
    if (!engagementId) return { error: "not_found" as const };
    const project = await projectForEngagement(db, engagementId);
    if (!project) return { error: "unpaid" as const };
    return { project, engagementId };
  }
  const unpaid = (reply: FastifyReply, t: string) => html(reply, 200, "Not yet", `<h1>This opens once your deposit has cleared</h1><p><a href="/portal/${esc(t)}">Back to your quote</a></p>`);
  const closed = (reply: FastifyReply, t: string) =>
    html(reply, 200, "We have everything", `<h1>Thank you, we have everything we need</h1><p>We're working on your site and will email you when there's something to see. If anything changes, reply to our email.</p><p><a href="/portal/${esc(t)}">Back to your quote</a></p>`);

  async function prefill(projectId: string, engagementId: string): Promise<FormFields> {
    const latest = await latestRequirements(db, projectId);
    if (latest) return formFromRequirements(latest.data);
    const [e] = await db.select().from(schema.engagements).where(eq(schema.engagements.id, engagementId));
    const [account] = await db.select().from(schema.accounts).where(eq(schema.accounts.id, e!.accountId));
    const [contact] = await db.select().from(schema.contacts).where(eq(schema.contacts.accountId, e!.accountId));
    return {
      "business.tradingName": account?.name,
      "business.email": contact?.email ?? undefined,
      "business.phone": contact?.phoneE164 ?? account?.phoneE164 ?? undefined,
      "company.legalForm": account?.legalForm ?? undefined,
      "company.number": account?.companyNumber ?? undefined,
      "address.postcode": account?.postcode ?? undefined,
    };
  }

  function statusBox(missing: string[]) {
    return missing.length
      ? `<div class="ok"><strong>Saved.</strong> To start designing we still need:<ul>${missing.map((m) => `<li>${esc(explainMissing(m))}</li>`).join("")}</ul></div>`
      : "";
  }

  app.register(async (scope) => {
    await scope.register(formbody);
    await scope.register(multipart, { limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 4, fieldSize: 2_000 } });

    scope.get<{ Params: { token: string } }>("/portal/:token/details", async (req, reply) => {
      const o = await open(req.params.token);
      if (o.error === "not_found") return notFound(reply);
      if (o.error === "unpaid") return unpaid(reply, req.params.token);
      if (o.project.status !== "requirements") return closed(reply, req.params.token);
      const latest = await latestRequirements(db, o.project.id);
      const photos = (await projectAssets(db, o.project.id)).filter((a) => a.kind === "photo").length;
      const missing = latest ? checkRequirements(RequirementsSchema.parse(latest.data)).missing : [];
      return html(
        reply,
        200,
        "Your details",
        `<h1>Tell us about your business</h1><p>Everything on your site comes from what you tell us here. We never make up facts, reviews or prices.</p>${statusBox(missing)}${detailsForm(esc(req.params.token), await prefill(o.project.id, o.engagementId), photos)}`,
      );
    });

    scope.post<{ Params: { token: string }; Body: FormFields }>("/portal/:token/details", async (req, reply) => {
      const o = await open(req.params.token);
      if (o.error === "not_found") return notFound(reply);
      if (o.error === "unpaid") return unpaid(reply, req.params.token);
      const t = esc(req.params.token);
      const fields = Object.fromEntries(Object.entries(req.body ?? {}).map(([k, v]) => [k, typeof v === "string" ? v.slice(0, 5_000) : undefined]));
      const photos = (await projectAssets(db, o.project.id)).filter((a) => a.kind === "photo").length;
      try {
        const saved = await submitRequirementsForm(db, o.project.id, fields, "customer:portal");
        if (saved.complete) return closed(reply, req.params.token);
        return html(reply, 200, "Saved", `<h1>Tell us about your business</h1>${statusBox(saved.missing)}${detailsForm(t, fields, photos)}`);
      } catch (err) {
        if (err instanceof PolicyError) return closed(reply, req.params.token);
        if (!(err instanceof ValidationError)) throw err;
        const list = err.issues.map((i) => `<li>${esc(i.message)}</li>`).join("");
        return html(reply, 422, "Please check", `<h1>Tell us about your business</h1><div class="err" role="alert"><strong>Nothing was saved yet. Please check:</strong><ul>${list}</ul></div>${detailsForm(t, fields, photos)}`);
      }
    });

    scope.get<{ Params: { token: string } }>("/portal/:token/photos", async (req, reply) => {
      const o = await open(req.params.token);
      if (o.error === "not_found") return notFound(reply);
      if (o.error === "unpaid") return unpaid(reply, req.params.token);
      return html(reply, 200, "Photos", uploadForm(esc(req.params.token), await projectAssets(db, o.project.id), deps.contactEmail));
    });

    scope.post<{ Params: { token: string } }>("/portal/:token/photos", async (req, reply) => {
      const o = await open(req.params.token);
      if (o.error === "not_found") return notFound(reply);
      if (o.error === "unpaid") return unpaid(reply, req.params.token);
      const t = esc(req.params.token);
      const fail = async (status: number, message: string) =>
        html(reply, status, "Upload", `<div class="err" role="alert">${esc(message)}</div>${uploadForm(t, await projectAssets(db, o.project.id), deps.contactEmail)}`);

      if (!req.isMultipart()) return fail(400, "Please choose a file to upload.");
      try {
        await assertAssetRoom(db, o.project.id);
      } catch (err) {
        if (err instanceof PolicyError) return fail(409, err.message);
        throw err;
      }
      const file = await req.file();
      if (!file) return fail(400, "Please choose a file to upload.");
      const field = (n: string) => {
        const v = file.fields[n];
        return v && !Array.isArray(v) && v.type === "field" ? String(v.value) : "";
      };
      let bytes: Buffer;
      try {
        bytes = await file.toBuffer();
      } catch {
        return fail(413, "That file is over 15MB. Please send a smaller version, or email it to us.");
      }
      const kind = ASSET_KINDS.find((k) => k === field("kind")) ?? "photo";
      const description = field("description").trim();
      if (!description) return fail(400, "Please say what the file shows.");
      const type = sniffUpload(bytes);
      if (!type) return fail(415, "That file type can't be used. Please upload a JPEG, PNG, WebP or HEIC photo, or a PDF.");

      const key = `projects/${o.project.id}/${randomUUID()}.${type.ext}`;
      try {
        await deps.store.put(key, bytes, type.mime);
      } catch (err) {
        if (!(err instanceof MissingIntegrationError)) throw err;
        await raiseEscalation(db, { kind: "missing_credential", summary: `${err.message}. A customer tried to upload a file.`, dedupeKey: `credential:${err.variable}` });
        return fail(503, `Uploads aren't available right now. Please email your files to ${deps.contactEmail} instead.`);
      }
      try {
        await recordAsset(db, { projectId: o.project.id, kind, storageKey: key, filename: file.filename, mime: type.mime, width: type.width, height: type.height, description }, "customer:portal");
      } catch (err) {
        if (err instanceof PolicyError) return fail(409, err.message);
        throw err;
      }
      return reply.redirect(`/portal/${req.params.token}/photos`, 303);
    });
  });
}
