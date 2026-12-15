import { createHmac, randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { schema } from "@livearte/db";
import {
  currentPrivacyNotice,
  currentTerms,
  EXAMPLE_REQUIREMENTS,
  formFromRequirements,
  issuePortalLink,
  latestRequirements,
  MAX_ASSETS_PER_PROJECT,
  parseTerms,
  quotePackage,
  recordAsset,
  registerManualLead,
  resolvePortalToken,
  revokePortalLinks,
  type Terms,
} from "@livearte/core";
import { r2Store, stripeGateway, verifyStripeEvent, type AssetStore, type CheckoutRequest, type DomainRegistrar, type PaymentGateway } from "@livearte/integrations";
import { renderLegal } from "../apps/api/src/portal";
import { buildServer } from "../apps/api/src/server";
import { freshDb } from "./helpers";

/**
 * M4 portal: a customer opens their private link, accepts the quote and terms, pays the
 * deposit through Stripe Checkout, and Stripe's signed webhook opens the project.
 * The payment gateway here is a recording stand-in (no network); the webhook path,
 * signature check and database are the real ones.
 */
const WEBHOOK_SECRET = "whsec_test_portal";
const READY_TERMS: Terms = { version: "test-1", markdown: "# Terms\n\n1. Be nice.", unconfirmed: [] };

let h: Awaited<ReturnType<typeof freshDb>>;
let terms: Terms = READY_TERMS;
const checkouts: CheckoutRequest[] = [];
const recording: PaymentGateway = {
  async createCheckout(req) {
    checkouts.push(req);
    return { id: `cs_test_${checkouts.length}`, url: `https://checkout.stripe.com/c/pay/cs_test_${checkouts.length}` };
  },
};
let gateway: PaymentGateway = recording;
const stored = new Map<string, { bytes: Uint8Array; type: string }>();
const memory: AssetStore = {
  async put(key, bytes, type) {
    stored.set(key, { bytes, type });
  },
  async get(key) {
    return stored.get(key)!.bytes;
  },
};
let store: AssetStore = memory;
let app: ReturnType<typeof buildServer>;
const unusedRegistrar: DomainRegistrar = {
  check: async () => ({ available: true, priceUsdCents: 973, renewalUsdCents: 1_100 }),
  register: async () => { throw new Error("not in this test"); },
  setRegistrant: async () => {},
  addCname: async () => {},
  forwardApex: async () => {},
};

beforeAll(async () => {
  h = await freshDb();
  process.env.STRIPE_WEBHOOK_SECRET = WEBHOOK_SECRET;
  delete process.env.STRIPE_SECRET_KEY;
  app = buildServer({
    version: "test",
    checkDb: async () => true,
    portal: {
      db: h.db,
      payments: { createCheckout: (r) => gateway.createCheckout(r) },
      publicUrl: "https://portal.example",
      terms: () => terms,
      privacy: () => currentPrivacyNotice(),
      verifyStripe: verifyStripeEvent,
      store: { put: (k, b, t) => store.put(k, b, t), get: (k) => store.get(k) },
      contactEmail: "hello@livearte.example",
      subscriptions: { createSubscriptionCheckout: async () => ({ id: "cs_sub", url: "https://checkout.stripe.com/c/pay/cs_sub" }), cancelAtPeriodEnd: async () => {} },
      registrar: unusedRegistrar,
    },
  });
});
afterAll(async () => {
  await app?.close();
  await h?.close();
});

let n = 0;
async function quotedCustomer(packageCode = "portrait") {
  n++;
  const { accountId } = await registerManualLead(h.db, { businessName: `Portal Plumbing ${n}`, contactName: "Alex Test", email: `alex${n}@plumbing${n}.example` }, "owner");
  const q = await quotePackage(h.db, { accountId, packageCode }, "system:sales");
  const token = await issuePortalLink(h.db, q.engagementId, "system:sales");
  return { ...q, token };
}
const form = (o: Record<string, string>) => new URLSearchParams(o).toString();
const post = (url: string, body: Record<string, string>) =>
  app.inject({ method: "POST", url, payload: form(body), headers: { "content-type": "application/x-www-form-urlencoded", "user-agent": "vitest" } });

function signed(event: object, secret = WEBHOOK_SECRET) {
  const payload = JSON.stringify(event);
  const t = Math.floor(Date.now() / 1000);
  const v1 = createHmac("sha256", secret).update(`${t}.${payload}`).digest("hex");
  return app.inject({ method: "POST", url: "/webhooks/stripe", payload, headers: { "content-type": "application/json", "stripe-signature": `t=${t},v1=${v1}` } });
}
const checkoutCompleted = (c: CheckoutRequest, pi: string, amount = c.amountPence) => ({
  id: `evt_${randomUUID()}`,
  object: "event",
  type: "checkout.session.completed",
  data: {
    object: {
      id: `cs_${randomUUID()}`,
      object: "checkout.session",
      payment_status: "paid",
      amount_total: amount,
      payment_intent: pi,
      metadata: { kind: c.kind, quoteId: c.quoteId, engagementId: c.engagementId, expectedPence: String(c.amountPence) },
    },
  },
});

describe("portal links", () => {
  it("only stores a hash, and expired, revoked or made-up links open nothing", async () => {
    const c = await quotedCustomer();
    const [row] = await h.db.select().from(schema.portalTokens).where(eq(schema.portalTokens.engagementId, c.engagementId));
    expect(row!.tokenHash).not.toContain(c.token);
    expect(await resolvePortalToken(h.db, c.token)).toBe(c.engagementId);

    const expired = await issuePortalLink(h.db, c.engagementId, "test", -1);
    expect(await resolvePortalToken(h.db, expired)).toBeNull();
    expect((await app.inject(`/portal/${"x".repeat(43)}`)).statusCode).toBe(404);
    expect((await app.inject(`/portal/not-a-token`)).statusCode).toBe(404);

    await revokePortalLinks(h.db, c.engagementId, "owner");
    expect(await resolvePortalToken(h.db, c.token)).toBeNull();
  });
});

describe("terms", () => {
  it("your real terms and privacy notice are complete, and the owner's review note never shows", () => {
    for (const [doc, version] of [[currentTerms(), "2026-12-14"], [currentPrivacyNotice(), "2026-12-15"]] as const) {
      expect(doc.unconfirmed).toEqual([]);
      expect(doc.version).toBe(version);
      expect(doc.markdown).not.toContain("Draft for the owner");
    }
    expect(currentTerms().markdown).toContain("trading name of Vincent Reineke, a sole trader");
    expect(currentTerms().markdown).not.toMatch(/\bLtd\b/);
  });

  it("terms with [CONFIRM] gaps can't be accepted", async () => {
    const draft = parseTerms("---\nversion: d1\n---\n> **Draft for the owner.**\n# T\n\nLivearte is [CONFIRM: your legal name].\n");
    expect(draft.unconfirmed).toEqual(["your legal name"]);
    expect(parseTerms("---\nversion: v2\n---\n# T\n").unconfirmed).toEqual([]);

    terms = draft;
    try {
      const c = await quotedCustomer();
      const page = await app.inject(`/portal/${c.token}`);
      expect(page.body).toContain("accept this quote online shortly");
      expect(page.body).not.toContain('action="/portal/');
      expect((await app.inject(`/portal/${c.token}/terms`)).body).toContain("being finalised");
      const res = await post(`/portal/${c.token}/accept`, { quoteId: c.quoteId, signerName: "Alex Test", agree: "yes" });
      expect(res.statusCode).toBe(409);
    } finally {
      terms = READY_TERMS;
    }
  });
});

describe("privacy notice", () => {
  it("is public, linked from every portal page, and renders its tables", async () => {
    const res = await app.inject("/privacy");
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain("<h2>Who we share it with</h2>");
    expect(res.body).toContain('<th scope="col">Lawful basis</th>');
    expect(res.headers["referrer-policy"]).toBe("no-referrer");
    expect((await app.inject("/portal/not-a-token")).body).toContain('<a href="/privacy">Privacy notice</a>');
  });

  it("only links to the site itself or https, and escapes everything", () => {
    expect(renderLegal("See [notice](/privacy) and [x](javascript:alert(1)) <b>")).toBe(
      '<p>See <a href="/privacy">notice</a> and [x](javascript:alert(1)) &lt;b&gt;</p>',
    );
  });
});

describe("accept and pay a deposit (M4 simulated customer, £950 Portrait)", () => {
  let c: Awaited<ReturnType<typeof quotedCustomer>>;
  let pi: string;

  it("shows the quote with total, deposit and balance, privately", async () => {
    c = await quotedCustomer();
    const res = await app.inject(`/portal/${c.token}`);
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain("£950.00");
    expect(res.body).toContain("£475.00");
    expect(res.body).toContain("Accept and pay £475.00 deposit");
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.headers["referrer-policy"]).toBe("no-referrer");
    expect(res.headers["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect((await app.inject(`/portal/${c.token}/terms`)).body).toContain("Be nice.");
  });

  it("won't accept without the box ticked or a name", async () => {
    expect((await post(`/portal/${c.token}/accept`, { quoteId: c.quoteId, signerName: "Alex Test" })).statusCode).toBe(400);
    expect((await post(`/portal/${c.token}/accept`, { quoteId: c.quoteId, signerName: " ", agree: "yes" })).statusCode).toBe(400);
  });

  it("records who accepted which terms, then sends them to Stripe for exactly the deposit", async () => {
    const res = await post(`/portal/${c.token}/accept`, { quoteId: c.quoteId, signerName: "Alex Test", agree: "yes" });
    expect(res.statusCode).toBe(303);
    expect(res.headers.location).toMatch(/^https:\/\/checkout\.stripe\.com\//);
    const req = checkouts.at(-1)!;
    expect(req).toMatchObject({ kind: "deposit", quoteId: c.quoteId, engagementId: c.engagementId, amountPence: 47_500, customerEmail: `alex${n}@plumbing${n}.example` });
    expect(req.successUrl).toBe(`https://portal.example/portal/${c.token}/paid`);

    const [acc] = await h.db.select().from(schema.termsAcceptances).where(eq(schema.termsAcceptances.quoteId, c.quoteId));
    expect(acc).toMatchObject({ termsVersion: "test-1", signerName: "Alex Test", userAgent: "vitest" });
    const [q] = await h.db.select().from(schema.quotes).where(eq(schema.quotes.id, c.quoteId));
    expect(q!.status).toBe("accepted");

    // Coming back to the link offers the payment again, never a second acceptance.
    const again = await app.inject(`/portal/${c.token}`);
    expect(again.body).toContain("Pay £475.00 deposit");
    expect((await post(`/portal/${c.token}/pay`, { quoteId: c.quoteId })).statusCode).toBe(303);
    expect((await post(`/portal/${c.token}/pay`, { quoteId: randomUUID() })).headers.location).toBe(`/portal/${c.token}`);
  });

  it("ignores webhooks that Stripe didn't sign", async () => {
    const bad = await signed(checkoutCompleted(checkouts.at(-1)!, "pi_forged"), "whsec_wrong");
    expect(bad.statusCode).toBe(400);
    const unsigned = await app.inject({ method: "POST", url: "/webhooks/stripe", payload: "{}", headers: { "content-type": "application/json" } });
    expect(unsigned.statusCode).toBe(400);
    expect(await h.db.select().from(schema.payments).where(eq(schema.payments.providerRef, "pi_forged"))).toHaveLength(0);
  });

  it("a signed payment clears the deposit, wins the job and opens one project, even if Stripe sends it twice", async () => {
    pi = `pi_${randomUUID().replace(/-/g, "")}`;
    const event = checkoutCompleted(checkouts.at(-1)!, pi);
    const first = await signed(event);
    expect(first.statusCode).toBe(200);
    expect(first.json()).toMatchObject({ outcome: "deposit_cleared" });
    const second = await signed(event);
    expect(second.json().projectId).toBe(first.json().projectId);

    expect(await h.db.select().from(schema.projects).where(eq(schema.projects.engagementId, c.engagementId))).toHaveLength(1);
    const [e] = await h.db.select().from(schema.engagements).where(eq(schema.engagements.id, c.engagementId));
    expect(e!.status).toBe("won");
    const emails = await h.db.select().from(schema.outbox).where(eq(schema.outbox.kind, "email.deposit_received"));
    expect(emails.filter((o) => (o.payload as { engagementId: string }).engagementId === c.engagementId)).toHaveLength(1);
    expect((await app.inject(`/portal/${c.token}`)).body).toContain("waiting for your business details");
  });

  it("a dispute marks the payment and asks for your decision", async () => {
    const res = await signed({ id: "evt_d", object: "event", type: "charge.dispute.created", data: { object: { id: "dp_1", object: "dispute", amount: 47_500, payment_intent: pi } } });
    expect(res.json()).toMatchObject({ outcome: "disputed" });
    const [p] = await h.db.select().from(schema.payments).where(eq(schema.payments.providerRef, pi));
    expect(p!.status).toBe("disputed");
    expect(await h.db.select().from(schema.escalations).where(eq(schema.escalations.kind, "payment_disputed"))).toHaveLength(1);
  });

  it("ignores events it doesn't act on", async () => {
    const res = await signed({ id: "evt_x", object: "event", type: "customer.created", data: { object: { id: "cus_1", object: "customer" } } });
    expect(res.json()).toEqual({ received: true, ignored: "customer.created" });
  });
});

describe("payments that don't match", () => {
  it("money that isn't the deposit asked for is held, and no work starts", async () => {
    const c = await quotedCustomer("sketch");
    await post(`/portal/${c.token}/accept`, { quoteId: c.quoteId, signerName: "Alex Test", agree: "yes" });
    const res = await signed(checkoutCompleted(checkouts.at(-1)!, `pi_short_${n}`, 100));
    expect(res.json()).toMatchObject({ outcome: "held_amount_mismatch" });
    expect(await h.db.select().from(schema.projects).where(eq(schema.projects.engagementId, c.engagementId))).toHaveLength(0);
    expect((await app.inject(`/portal/${c.token}`)).body).toContain("checking it");
    expect(await h.db.select().from(schema.escalations).where(eq(schema.escalations.kind, "payment_amount_mismatch"))).toHaveLength(1);
  });

  it("a failed card records the failure and tells you, with no project", async () => {
    const c = await quotedCustomer("sketch");
    await post(`/portal/${c.token}/accept`, { quoteId: c.quoteId, signerName: "Alex Test", agree: "yes" });
    const ev = checkoutCompleted(checkouts.at(-1)!, `pi_fail_${n}`);
    ev.type = "checkout.session.async_payment_failed";
    expect((await signed(ev)).json()).toMatchObject({ outcome: "failed" });
    expect(await h.db.select().from(schema.projects).where(eq(schema.projects.engagementId, c.engagementId))).toHaveLength(0);
  });
});

describe("without a Stripe key", () => {
  it("says what's missing instead of pretending to take payment", async () => {
    gateway = stripeGateway; // real adapter, STRIPE_SECRET_KEY unset
    try {
      const c = await quotedCustomer("sketch");
      const res = await post(`/portal/${c.token}/accept`, { quoteId: c.quoteId, signerName: "Alex Test", agree: "yes" });
      expect(res.statusCode).toBe(503);
      expect(res.body).toContain("acceptance is saved");
      const [esc] = await h.db.select().from(schema.escalations).where(eq(schema.escalations.kind, "missing_credential"));
      expect(esc!.summary).toContain("STRIPE_SECRET_KEY");
    } finally {
      gateway = recording;
    }
  });
});

/* ───────────── After the deposit: details and photos ───────────── */

async function paidCustomer() {
  const c = await quotedCustomer("sketch");
  await post(`/portal/${c.token}/accept`, { quoteId: c.quoteId, signerName: "Alex Test", agree: "yes" });
  const res = await signed(checkoutCompleted(checkouts.at(-1)!, `pi_paid_${n}`));
  return { ...c, projectId: res.json().projectId as string };
}

const BOUNDARY = "----livearte-test";
function upload(token: string, fields: Record<string, string>, file: { name: string; type: string; bytes: Uint8Array }) {
  const parts: Buffer[] = Object.entries(fields).map(([k, v]) => Buffer.from(`--${BOUNDARY}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`));
  parts.push(Buffer.from(`--${BOUNDARY}\r\nContent-Disposition: form-data; name="file"; filename="${file.name}"\r\nContent-Type: ${file.type}\r\n\r\n`), Buffer.from(file.bytes), Buffer.from(`\r\n--${BOUNDARY}--\r\n`));
  return app.inject({ method: "POST", url: `/portal/${token}/photos`, payload: Buffer.concat(parts), headers: { "content-type": `multipart/form-data; boundary=${BOUNDARY}` } });
}
const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, ...Array(10).fill(0), 0xff, 0xc0, 0x00, 0x11, 0x08, 0x01, 0xe0, 0x02, 0x80, ...Array(20).fill(0)]);

describe("details and photos after the deposit", () => {
  it("stay closed until the deposit has cleared", async () => {
    const c = await quotedCustomer("sketch");
    expect((await app.inject(`/portal/${c.token}/details`)).body).toContain("once your deposit has cleared");
    expect((await app.inject(`/portal/${c.token}/photos`)).body).toContain("once your deposit has cleared");
  });

  it("the form starts from what we already know, and a cleared deposit links to it", async () => {
    const c = await paidCustomer();
    expect((await app.inject(`/portal/${c.token}`)).body).toContain(`/portal/${c.token}/details`);
    const res = await app.inject(`/portal/${c.token}/details`);
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain(`value="Portal Plumbing ${n}"`);
    expect(res.body).toContain(`value="alex${n}@plumbing${n}.example"`);
  });

  it("explains mistakes in plain English and saves nothing", async () => {
    const c = await paidCustomer();
    const res = await post(`/portal/${c.token}/details`, { "business.tradingName": "Alex's Plumbing", "business.phone": "12345", "service.0.name": "Repairs", "service.0.from": "lots" });
    expect(res.statusCode).toBe(422);
    expect(res.body).toContain("Phone number (a UK number)");
    expect(res.body).toContain("Service 1: price from");
    expect(res.body).toContain('value="Alex&#39;s Plumbing"'); // kept, escaped
    expect(await latestRequirements(h.db, c.projectId)).toBeUndefined();
  });

  it("saves a valid but unfinished form and says, in plain words, what's still needed", async () => {
    const c = await paidCustomer();
    const fields = formFromRequirements(EXAMPLE_REQUIREMENTS) as Record<string, string>;
    const res = await post(`/portal/${c.token}/details`, Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined)));
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain("Three short answers or pieces of your own writing");
    const saved = await latestRequirements(h.db, c.projectId);
    expect(saved?.complete).toBe(false);
  });

  it("checks uploads by their contents and stores them privately", async () => {
    const c = await paidCustomer();
    const ok = await upload(c.token, { kind: "photo", description: "Alex fixing a leak" }, { name: "IMG_0001.jpg", type: "image/jpeg", bytes: jpeg });
    expect(ok.statusCode).toBe(303);
    const [asset] = await h.db.select().from(schema.assets).where(eq(schema.assets.projectId, c.projectId));
    expect(asset).toMatchObject({ kind: "photo", mime: "image/jpeg", width: 640, height: 480, description: "Alex fixing a leak", source: "customer upload" });
    expect(stored.get(asset!.storageKey)?.type).toBe("image/jpeg");
    expect(asset!.storageKey).toMatch(new RegExp(`^projects/${c.projectId}/[0-9a-f-]+\\.jpg$`));

    const svg = await upload(c.token, { kind: "logo", description: "Logo" }, { name: "logo.jpg", type: "image/jpeg", bytes: new TextEncoder().encode("<svg><script>alert(1)</script></svg>") });
    expect(svg.statusCode).toBe(415);
    const nodesc = await upload(c.token, { kind: "photo", description: " " }, { name: "a.jpg", type: "image/jpeg", bytes: jpeg });
    expect(nodesc.statusCode).toBe(400);
    expect((await app.inject(`/portal/${c.token}/photos`)).body).toContain("Alex fixing a leak");
  });

  it("without R2 settings, says so and asks for files by email", async () => {
    const c = await paidCustomer();
    store = r2Store();
    try {
      delete process.env.R2_ACCOUNT_ID;
      const res = await upload(c.token, { kind: "photo", description: "Van" }, { name: "van.jpg", type: "image/jpeg", bytes: jpeg });
      expect(res.statusCode).toBe(503);
      expect(res.body).toContain("hello@livearte.example");
      const escs = await h.db.select().from(schema.escalations).where(eq(schema.escalations.kind, "missing_credential"));
      expect(escs.some((e) => e.summary.includes("R2_ACCOUNT_ID"))).toBe(true);
    } finally {
      store = memory;
    }
  });

  it("at the file limit, refuses the next upload before anything reaches storage", async () => {
    const c = await paidCustomer();
    for (let i = 0; i < MAX_ASSETS_PER_PROJECT; i++)
      await recordAsset(h.db, { projectId: c.projectId, kind: "photo", storageKey: `projects/${c.projectId}/seed-${i}.jpg`, filename: `${i}.jpg`, mime: "image/jpeg", description: "Seed" }, "customer:portal");
    const before = stored.size;
    const res = await upload(c.token, { kind: "photo", description: "One too many" }, { name: "extra.jpg", type: "image/jpeg", bytes: jpeg });
    expect(res.statusCode).toBe(409);
    expect(res.body).toContain(`limit of ${MAX_ASSETS_PER_PROJECT} files`);
    expect(stored.size).toBe(before);
  });

  it("a complete form starts the design work and closes the form", async () => {
    const c = await paidCustomer();
    for (const d of ["Van outside a job", "New bathroom", "Alex and Sam"]) await upload(c.token, { kind: "photo", description: d }, { name: "p.jpg", type: "image/jpeg", bytes: jpeg });
    const fields = Object.fromEntries(Object.entries(formFromRequirements(EXAMPLE_REQUIREMENTS)).filter(([, v]) => v !== undefined)) as Record<string, string>;
    fields["voice.samples"] = Array.from({ length: 3 }, (_, i) => `Email ${i + 1}: thanks for having us round.`).join("\n---\n");
    const res = await post(`/portal/${c.token}/details`, fields);
    expect(res.body).toContain("we have everything we need");

    const saved = await latestRequirements(h.db, c.projectId);
    expect(saved).toMatchObject({ complete: true });
    expect(saved!.data.photos).toHaveLength(3);
    const [p] = await h.db.select().from(schema.projects).where(eq(schema.projects.id, c.projectId));
    expect(p!.status).toBe("brief");
    const tasks = await h.db.select().from(schema.tasks).where(eq(schema.tasks.entityId, c.projectId));
    expect(tasks.map((t) => t.type)).toEqual(["strategist.write_brief"]);
    expect((await app.inject(`/portal/${c.token}/details`)).body).toContain("we have everything we need");
  });
});
