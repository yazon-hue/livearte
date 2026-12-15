import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { schema } from "@livearte/db";
import { composeCustomerEmail, currentPrivacyNotice, currentTerms, registerManualLead, quotePackage, startFromWebsite, WEB_STARTS_PER_DAY } from "@livearte/core";
import type { HumanCheck } from "@livearte/integrations";
import { buildServer } from "../apps/api/src/server";
import { freshDb } from "./helpers";

/**
 * Livearte's own website: the landing page shows the price book, and the start form turns a
 * visitor into a quote through the normal pipeline. Turnstile is replaced by a stand-in that
 * says yes only to the token "human"; everything else (database, gate, outbox) is real.
 */
let h: Awaited<ReturnType<typeof freshDb>>;
let app: ReturnType<typeof buildServer>;
const human: HumanCheck = { siteKey: "0x-site-key", verify: async (token) => token === "human" };

const portal = () => ({
  db: h.db,
  payments: { createCheckout: async () => ({ id: "cs", url: "https://checkout.stripe.com/x" }) },
  publicUrl: "https://livearte.example",
  terms: () => currentTerms(),
  privacy: () => currentPrivacyNotice(),
  verifyStripe: () => {
    throw new Error("not in this test");
  },
  store: { put: async () => {}, get: async () => new Uint8Array() },
  contactEmail: "hello@livearte.example",
  subscriptions: { createSubscriptionCheckout: async () => ({ id: "x", url: "https://x" }), cancelAtPeriodEnd: async () => {} },
  registrar: {
    check: async () => ({ available: true, priceUsdCents: 1, renewalUsdCents: 1 }),
    register: async () => {
      throw new Error("no");
    },
    setRegistrant: async () => {},
    addCname: async () => {},
    forwardApex: async () => {},
  },
});

beforeAll(async () => {
  h = await freshDb();
  app = buildServer({ version: "test", checkDb: async () => true, portal: portal() as never, site: { human, startsPerHourPerIp: 1000 } });
});
afterAll(async () => {
  await app?.close();
  await h?.close();
});

const outbox = async (kind: string) => h.db.select().from(schema.outbox).where(eq(schema.outbox.kind, kind));
const webAccounts = async () => h.db.select().from(schema.accounts).where(eq(schema.accounts.source, "website"));
let n = 0;
const fields = (o: Record<string, string> = {}) => {
  n++;
  return { business: `Harbour Plumbing ${n}`, trade: "plumber", look: "bold", name: "Sam Harbour", email: `sam${n}@harbour${n}.example`, package: "portrait", message: "", "cf-turnstile-response": "human", ...o };
};
const post = (body: Record<string, string>, ip = "203.0.113.9") =>
  app.inject({ method: "POST", url: "/start", payload: new URLSearchParams(body).toString(), headers: { "content-type": "application/x-www-form-urlencoded" }, remoteAddress: ip });

describe("the landing page", () => {
  it("shows every package at its price-book price and a working start form", async () => {
    const res = await app.inject({ method: "GET", url: "/" });
    expect(res.statusCode).toBe(200);
    const pkgs = await h.db.select().from(schema.priceBook).where(and(eq(schema.priceBook.kind, "package"), eq(schema.priceBook.active, true)));
    expect(pkgs.length).toBeGreaterThan(0);
    for (const p of pkgs) {
      expect(res.body).toContain(`<h3>${p.name}</h3>`);
      expect(res.body).toContain(`£${(p.pricePence / 100).toLocaleString("en-GB")}`);
    }
    expect(res.body).toContain(`action="/start" method="get"`);
    expect(res.body).toContain(`name="trade" value="plumber" checked`);
    expect(res.headers["content-security-policy"]).toContain("script-src 'self' https://challenges.cloudflare.com");
    expect(res.headers["content-security-policy"]).not.toContain("unsafe-eval");
  });

  it("never claims unlimited changes when the price book sets a number", async () => {
    const res = await app.inject({ method: "GET", url: "/" });
    const [m] = await h.db.select().from(schema.priceBook).where(eq(schema.priceBook.code, "masterpiece"));
    if (m?.revisionRounds !== null) expect(res.body).not.toMatch(/unlimited/i);
  });

  it("serves its script and styles from cache-busted addresses", async () => {
    const res = await app.inject({ method: "GET", url: "/" });
    const paths = [...res.body.matchAll(/(?:href|src)="(\/assets\/[^"]+)"/g)].map((m) => m[1]!);
    expect(paths).toHaveLength(2);
    for (const p of paths) {
      const a = await app.inject({ method: "GET", url: p });
      expect(a.statusCode).toBe(200);
      expect(a.headers["cache-control"]).toContain("immutable");
    }
  });

  it("publishes the terms of business", async () => {
    const res = await app.inject({ method: "GET", url: "/terms" });
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain(currentTerms().version);
    // The legal name lives here, where the footer of every page links.
    expect(res.body).toContain("Vincent Reineke");
  });

  it("keeps the owner's name off the marketing pages", async () => {
    for (const url of ["/", "/start"]) {
      const res = await app.inject({ method: "GET", url });
      expect(res.body).not.toMatch(/vincent|reineke/i);
      expect(res.body).toContain('href="/terms"');
    }
  });
});

describe("the start form", () => {
  it("fills in what the visitor typed on the landing page", async () => {
    const res = await app.inject({ method: "GET", url: "/start?business=Bloom%20%26%20Stem%20%3Cb%3E&trade=florist&look=warm" });
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain(`value="Bloom &amp; Stem &lt;b&gt;"`);
    expect(res.body).toContain(`<option value="florist" selected>`);
    expect(res.body).toContain(`data-sitekey="0x-site-key"`);
    expect(res.body).toContain(`href="/privacy"`);
  });

  it("emails a quote straight away for a package under £1,000", async () => {
    const f = fields({ package: "portrait" });
    const res = await post(f);
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain("Check your inbox");
    expect(res.body).not.toMatch(/vincent|reineke/i);
    const [acc] = (await webAccounts()).filter((a) => a.name === f.business);
    expect(acc).toMatchObject({ source: "website", sector: "plumber", leadChannel: null });
    const [contact] = await h.db.select().from(schema.contacts).where(eq(schema.contacts.accountId, acc!.id));
    expect(contact).toMatchObject({ name: "Sam Harbour", email: f.email, role: "owner" });
    const [eng] = await h.db.select().from(schema.engagements).where(eq(schema.engagements.accountId, acc!.id));
    const [quote] = await h.db.select().from(schema.quotes).where(eq(schema.quotes.engagementId, eng!.id));
    expect(quote!.status).toBe("sent");
    expect((await outbox("email.quote")).some((o) => (o.payload as { quoteId: string }).quoteId === quote!.id)).toBe(true);
    expect((await outbox("notify.owner")).some((o) => String((o.payload as { message?: string }).message).includes(f.business))).toBe(true);

    // The quote email tells a stranger what to do if they never asked for it.
    const mail = await composeCustomerEmail(h.db, "email.quote", { quoteId: quote!.id }, { portalUrl: "https://livearte.example", businessName: "Livearte", businessEmail: "hello@livearte.example" });
    expect(mail.to).toBe(f.email);
    expect(mail.text).toContain("someone may have typed your address by mistake");
  });

  it("holds a Masterpiece for the owner and tells the customer when to expect it", async () => {
    const f = fields({ package: "masterpiece" });
    expect((await post(f)).statusCode).toBe(200);
    const [acc] = (await webAccounts()).filter((a) => a.name === f.business);
    const [eng] = await h.db.select().from(schema.engagements).where(eq(schema.engagements.accountId, acc!.id));
    const [quote] = await h.db.select().from(schema.quotes).where(eq(schema.quotes.engagementId, eng!.id));
    expect(quote!.status).toBe("awaiting_approval");
    const [held] = await h.db.select().from(schema.approvalRequests).where(eq(schema.approvalRequests.engagementId, eng!.id));
    expect(held!.status).toBe("pending");
    const enquiry = (await outbox("email.enquiry_received")).find((o) => (o.payload as { engagementId: string }).engagementId === eng!.id);
    expect(enquiry).toBeDefined();
    const mail = await composeCustomerEmail(h.db, "email.enquiry_received", enquiry!.payload as Record<string, unknown>, { portalUrl: "https://x", businessName: "Livearte", businessEmail: "hello@livearte.example" });
    expect(mail.text).toContain("within one working day");
    expect(mail.text).not.toContain("/portal/");
  });

  it("passes “not sure yet” to the owner without quoting", async () => {
    const f = fields({ package: "unsure", message: "Do you do booking forms?" });
    expect((await post(f)).statusCode).toBe(200);
    const [acc] = (await webAccounts()).filter((a) => a.name === f.business);
    const [eng] = await h.db.select().from(schema.engagements).where(eq(schema.engagements.accountId, acc!.id));
    expect(await h.db.select().from(schema.quotes).where(eq(schema.quotes.engagementId, eng!.id))).toHaveLength(0);
    const alert = (await outbox("notify.owner")).find((o) => String((o.payload as { message?: string }).message).includes(f.business));
    expect(String((alert!.payload as { message: string }).message)).toContain("Do you do booking forms?");
  });

  it("shows field errors without asking Cloudflare or saving anything", async () => {
    const before = (await webAccounts()).length;
    let asked = 0;
    const counting = buildServer({ version: "t", checkDb: async () => true, portal: portal() as never, site: { human: { siteKey: "k", verify: async () => (asked++, true) }, startsPerHourPerIp: 1000 } });
    const res = await counting.inject({ method: "POST", url: "/start", payload: new URLSearchParams(fields({ email: "not-an-email", name: "" })).toString(), headers: { "content-type": "application/x-www-form-urlencoded" } });
    await counting.close();
    expect(res.statusCode).toBe(422);
    expect(res.body).toContain(`id="email-err"`);
    expect(res.body).toContain(`id="name-err"`);
    expect(res.body).toContain(`aria-invalid="true"`);
    expect(asked).toBe(0);
    expect((await webAccounts()).length).toBe(before);
  });

  it("refuses a failed human check", async () => {
    const before = (await webAccounts()).length;
    const res = await post(fields({ "cf-turnstile-response": "bot" }));
    expect(res.statusCode).toBe(422);
    expect(res.body).toContain("confirm you&#39;re a person");
    expect((await webAccounts()).length).toBe(before);
  });

  it("gives a bot that fills the hidden field the normal page, and saves nothing", async () => {
    const before = (await webAccounts()).length;
    const res = await post({ ...fields(), website: "http://spam.example" });
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain("Check your inbox");
    expect((await webAccounts()).length).toBe(before);
  });

  it("sends a known customer a fresh link instead of a second account or quote", async () => {
    const { accountId } = await registerManualLead(h.db, { businessName: "Existing Joinery", contactName: "Pat Existing", email: "pat@existing.example" }, "owner");
    const q = await quotePackage(h.db, { accountId, packageCode: "sketch" }, "owner");
    const quotesBefore = (await h.db.select().from(schema.quotes)).length;
    const accountsBefore = (await h.db.select().from(schema.accounts)).length;

    const res = await post(fields({ business: "Someone Else Ltd", email: "PAT@existing.example", package: "masterpiece" }));
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain("Check your inbox"); // the same page: it doesn't reveal the email is known
    expect((await h.db.select().from(schema.quotes)).length).toBe(quotesBefore);
    expect((await h.db.select().from(schema.accounts)).length).toBe(accountsBefore);
    const links = (await outbox("email.portal_link")).filter((o) => (o.payload as { engagementId: string }).engagementId === q.engagementId);
    expect(links).toHaveLength(1);

    // Twice in a day is still one email.
    await post(fields({ email: "pat@existing.example" }));
    expect((await outbox("email.portal_link")).filter((o) => (o.payload as { engagementId: string }).engagementId === q.engagementId)).toHaveLength(1);

    const mail = await composeCustomerEmail(h.db, "email.portal_link", links[0]!.payload as Record<string, unknown>, { portalUrl: "https://livearte.example", businessName: "Livearte", businessEmail: "hello@livearte.example" });
    expect(mail.to).toBe("pat@existing.example");
    expect(mail.text).toMatch(/https:\/\/livearte\.example\/portal\/[A-Za-z0-9_-]{40,}/);
  });

  it("limits each connection to a few sign-ups an hour", async () => {
    const strict = buildServer({ version: "t", checkDb: async () => true, portal: portal() as never, site: { human, startsPerHourPerIp: 2 } });
    const send = () => strict.inject({ method: "POST", url: "/start", payload: new URLSearchParams(fields()).toString(), headers: { "content-type": "application/x-www-form-urlencoded" }, remoteAddress: "198.51.100.7" });
    expect((await send()).statusCode).toBe(200);
    expect((await send()).statusCode).toBe(200);
    expect((await send()).statusCode).toBe(429);
    await strict.close();
  });

  it("stops taking new businesses for the day at the daily limit", async () => {
    // Fill the day's allowance directly, then the next start is turned away with nothing saved.
    const already = (await webAccounts()).length;
    for (let i = already; i < WEB_STARTS_PER_DAY; i++) await h.db.insert(schema.accounts).values({ name: `Filler ${i}`, source: "website" });
    const r = await startFromWebsite(h.db, { businessName: "One Too Many", contactName: "Late Comer", email: "late@comer.example", packageCode: "sketch" });
    expect(r).toEqual({ outcome: "busy" });
    expect(await h.db.select().from(schema.accounts).where(eq(schema.accounts.name, "One Too Many"))).toHaveLength(0);
    const res = await post(fields());
    expect(res.statusCode).toBe(503);
    expect(res.body).toContain("paused until tomorrow");
    await h.db.delete(schema.accounts).where(sql`${schema.accounts.name} like 'Filler %'`);
  });
});

describe("without Turnstile keys", () => {
  let off: ReturnType<typeof buildServer>;
  beforeEach(() => {
    off = buildServer({ version: "t", checkDb: async () => true, portal: portal() as never, site: {} });
  });
  it("says sign-up is off and takes nothing", async () => {
    const page = await off.inject({ method: "GET", url: "/start" });
    expect(page.body).toContain("Online sign-up isn't switched on yet");
    const before = (await webAccounts()).length;
    const res = await off.inject({ method: "POST", url: "/start", payload: new URLSearchParams(fields()).toString(), headers: { "content-type": "application/x-www-form-urlencoded" } });
    expect(res.statusCode).toBe(503);
    expect((await webAccounts()).length).toBe(before);
    await off.close();
  });
});
