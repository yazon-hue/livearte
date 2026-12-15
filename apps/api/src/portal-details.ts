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
    "voice.samples": "8 to 10 things you've written yourself: emails, quotes, social posts or replies to reviews. We write your site in your voice.",
    reviews: "At least 5 real reviews, with where and when they were left.",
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

function input(f: FormFields, name: string, label: string, opts: { type?: string; hint?: string; required?: boolean } = {}) {
  const id = name.replace(/\./g, "-");
  return `<label for="${id}">${esc(label)}${opts.hint ? `<span class="hint">${esc(opts.hint)}</span>` : ""}</label><input type="${opts.type ?? "text"}" id="${id}" name="${esc(name)}" value="${esc(f[name])}"${opts.required ? " required" : ""}>`;
}
function area(f: FormFields, name: string, label: string, hint?: string) {
  const id = name.replace(/\./g, "-");
  return `<label for="${id}">${esc(label)}${hint ? `<span class="hint">${esc(hint)}</span>` : ""}</label><textarea id="${id}" name="${esc(name)}">${esc(f[name])}</textarea>`;
}
function select(f: FormFields, name: string, label: string, options: Record<string, string>, blank = "Choose one") {
  const id = name.replace(/\./g, "-");
  const opts = Object.entries(options)
    .map(([v, l]) => `<option value="${esc(v)}"${f[name] === v ? " selected" : ""}>${esc(l)}</option>`)
    .join("");
  return `<label for="${id}">${esc(label)}</label><select id="${id}" name="${esc(name)}"><option value="">${esc(blank)}</option>${opts}</select>`;
}
const rows = (n: number, render: (i: number) => string) => [...Array(n).keys()].map(render).join("");

function detailsForm(t: string, f: FormFields, photoCount: number): string {
  return `<form method="post" action="/portal/${t}/details" novalidate>
<fieldset><legend>Your business</legend>
${input(f, "business.tradingName", "Business name, as customers know it", { required: true })}
<div class="row">${select(f, "business.sector", "Type of business", LABELS.sector)}${input(f, "business.trade", "What you do", { hint: "For example: plumber, Italian restaurant" })}</div>
${area(f, "business.areas", "Areas you cover", "One per line, or separated by commas")}
<div class="row">${input(f, "business.phone", "Phone number", { type: "tel" })}${input(f, "business.email", "Email for enquiries", { type: "email" })}</div>
<div class="row">${input(f, "address.line1", "Address (if customers visit you)")}${input(f, "address.town", "Town")}${input(f, "address.postcode", "Postcode")}</div>
${input(f, "business.hours", "Opening hours", { hint: "For example: Monday to Friday 8am to 6pm" })}
<div class="row">${input(f, "business.yearsTrading", "Years trading", { type: "number" })}${input(f, "business.responseTime", "How quickly you usually respond")}</div>
<div class="row">${input(f, "business.guarantee", "Guarantee you offer")}${input(f, "business.insurance", "Insurance you hold", { hint: "For example: £2m public liability" })}</div>
${input(f, "business.hygieneRating", "Food hygiene rating (food businesses only)", { type: "number" })}
</fieldset>

<fieldset><legend>Services and prices</legend><p class="hint">Only the prices you're happy to publish. Leave "price" blank for work you price by quote.</p>
${rows(
  FORM_ROWS.service,
  (i) => `<div class="box" style="margin:1rem 0"><div class="row">${input(f, `service.${i}.name`, `Service ${i + 1}`)}${select(f, `service.${i}.basis`, "How it's priced", LABELS.basis, "Priced by quote")}</div>
${input(f, `service.${i}.description`, "Short description")}<div class="row">${input(f, `service.${i}.from`, "Price (£)")}${input(f, `service.${i}.to`, "Up to (£, optional)")}</div></div>`,
)}
</fieldset>

<fieldset><legend>Your team</legend>
${rows(FORM_ROWS.team, (i) => `<div class="row">${input(f, `team.${i}.name`, `Name ${i + 1}`)}${input(f, `team.${i}.role`, "Role")}${input(f, `team.${i}.qualifications`, "Qualifications (optional)")}</div>`)}
</fieldset>

<fieldset><legend>Registrations and memberships</legend><p class="hint">For example Gas Safe, NICEIC, FENSA, TrustMark. We link to the register so visitors can check.</p>
${rows(FORM_ROWS.accr, (i) => `<div class="row">${input(f, `accr.${i}.body`, `Body ${i + 1}`)}${input(f, `accr.${i}.number`, "Your number")}${input(f, `accr.${i}.url`, "Link to your entry", { type: "url" })}</div>`)}
${input(f, "business.noAccreditationsReason", "If you have none, tell us why", { hint: "For example: not required for garden design" })}
</fieldset>

<fieldset><legend>How the business is set up</legend>
${select(f, "company.legalForm", "Business type", LABELS.legal)}
<p class="hint">Limited companies, LLPs and PLCs only: the law requires these on your website.</p>
<div class="row">${input(f, "company.registeredName", "Registered company name")}${input(f, "company.number", "Company number")}</div>
${select(f, "company.registeredIn", "Registered in", LABELS.registered)}
<div class="row">${input(f, "office.line1", "Registered office")}${input(f, "office.town", "Town")}${input(f, "office.postcode", "Postcode")}</div>
</fieldset>

<fieldset><legend>In your own words</legend>
${area(f, "voice.samples", "Paste 8 to 10 things you've written", "Emails to customers, quotes, social posts, replies to reviews. Put a line with just --- between each one.")}
${input(f, "brand.adjectives", "Three words that describe your business", { hint: "Separated by commas" })}
</fieldset>

<fieldset><legend>Reviews</legend><p class="hint">Real reviews only, copied exactly, with where and when they were left. At least 5.</p>
${rows(
  FORM_ROWS.review,
  (i) => `<div class="box" style="margin:1rem 0">${input(f, `review.${i}.text`, `Review ${i + 1}`)}<div class="row">${input(f, `review.${i}.author`, "Name as shown")}${input(f, `review.${i}.source`, "Where", { hint: "Google, Checkatrade…" })}${input(f, `review.${i}.date`, "Date", { type: "date" })}${input(f, `review.${i}.rating`, "Stars (1 to 5)", { type: "number" })}</div></div>`,
)}
</fieldset>

<fieldset><legend>Colours and look</legend><p class="hint">Upload your logo or photos of your van or shopfront on the <a href="/portal/${t}/photos">photos page</a>, or describe them here.</p>
${rows(FORM_ROWS.artefact, (i) => `<div class="row">${input(f, `artefact.${i}.kind`, "What it is", { hint: "Logo, van, shopfront…" })}${input(f, `artefact.${i}.description`, "Describe it")}${input(f, `artefact.${i}.colour`, "Colour code (optional)", { hint: "For example #1f5a3c" })}</div>`)}
</fieldset>

<fieldset><legend>Your goals</legend>
${select(f, "goals.primaryAction", "What do you most want visitors to do?", LABELS.action)}
${area(f, "goals.notes", "Anything else we should know?")}
${input(f, "existingSiteUrl", "Your current website, if you have one", { type: "url" })}
${area(f, "competitors", "Businesses you compete with (optional)", "One per line")}
</fieldset>
<p>Photos uploaded so far: ${photoCount}. <a href="/portal/${t}/photos">Add photos</a></p>
<button>Save my details</button><p class="note">You can save and come back to finish later.</p></form>`;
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
