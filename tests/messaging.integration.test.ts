import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { schema } from "@livearte/db";
import { applyPaymentEvent, countUnhandled, flushOutbox, quotePackage, registerManualLead, resolvePortalToken } from "@livearte/core";
import { gmailSender, MissingIntegrationError, telegramNotifier, type EmailSender } from "@livearte/integrations";
import { outboxHandlers, productionChannels } from "../apps/worker/src/messaging";
import { freshDb } from "./helpers";

/**
 * M4 messaging: quote and deposit emails to the customer, alerts to you. The senders here
 * record instead of sending; the composition, portal links and outbox are the real ones.
 */
const GMAIL_API_ENV = {
  GMAIL_USER: "livearte.test@gmail.com",
  GMAIL_CLIENT_ID: "cid.apps.googleusercontent.com",
  GMAIL_CLIENT_SECRET: "SECRET-xyz",
  GMAIL_REFRESH_TOKEN: "1//REFRESH",
};

let h: Awaited<ReturnType<typeof freshDb>>;
beforeAll(async () => {
  h = await freshDb();
});
afterAll(async () => {
  await h?.close();
});

const sent: Parameters<EmailSender["send"]>[0][] = [];
const alerts: string[] = [];
const ctx = { portalUrl: "https://portal.example/", businessName: "Livearte", businessEmail: "hello@livearte.example" };
const handlers = () =>
  outboxHandlers(h.db, {
    email: { send: async (m) => (sent.push(m), { messageId: "x" }) },
    notify: { notify: async (t) => void alerts.push(t) },
    ctx,
  });

describe("customer emails", () => {
  it("nothing is sent without a channel: it waits, visibly", async () => {
    const { accountId } = await registerManualLead(h.db, { businessName: "Waiting Ltd", contactName: "Wendy Wait", email: "wendy@waiting.example" }, "owner");
    await quotePackage(h.db, { accountId, packageCode: "sketch" }, "system:sales");
    const r = await flushOutbox(h.db, outboxHandlers(h.db, { ctx }));
    expect(r.sent).toBe(0);
    expect(await countUnhandled(h.db, [])).toBeGreaterThan(0);
  });

  it("a quote email has the numbers and a working private link", async () => {
    const { accountId } = await registerManualLead(h.db, { businessName: "Quote Joinery", contactName: "Jo Bloggs", email: "jo@quotejoinery.example" }, "owner");
    const q = await quotePackage(h.db, { accountId, packageCode: "portrait" }, "system:sales");
    await flushOutbox(h.db, handlers());
    const mail = sent.find((m) => m.to === "jo@quotejoinery.example")!;
    expect(mail.subject).toBe("Your quote for a Portrait website: £950.00");
    expect(mail.text).toMatch(/^Hi Jo,/);
    expect(mail.text).toContain("Deposit to start: £475.00");
    expect(mail.idempotencyKey).toBe(`quote-sent:${q.quoteId}`);
    const token = /https:\/\/portal\.example\/portal\/([A-Za-z0-9_-]+)/.exec(mail.text)![1]!;
    expect(await resolvePortalToken(h.db, token)).toBe(q.engagementId);
  });

  it("a cleared deposit sends the details and photos links, and tells you", async () => {
    const { accountId } = await registerManualLead(h.db, { businessName: "Deposit Decor", contactName: "Dee", email: "dee@decor.example" }, "owner");
    const q = await quotePackage(h.db, { accountId, packageCode: "sketch" }, "system:sales");
    await h.db.update(schema.quotes).set({ status: "accepted" }).where(eq(schema.quotes.id, q.quoteId));
    await applyPaymentEvent(h.db, { status: "succeeded", kind: "deposit", engagementId: q.engagementId, quoteId: q.quoteId, amountPence: 19_750, expectedPence: 19_750, providerRef: "pi_msg_1" }, "test");
    await flushOutbox(h.db, handlers());
    const mail = sent.find((m) => m.subject.startsWith("Deposit received"))!;
    expect(mail.to).toBe("dee@decor.example");
    expect(mail.text).toMatch(/\/portal\/[A-Za-z0-9_-]+\/details/);
    expect(alerts).toContain("Deposit of £197.50 received from Deposit Decor");
  });

  it("a job over £1,000 pings your phone to decide", async () => {
    const { accountId } = await registerManualLead(h.db, { businessName: "Big Bistro", contactName: "Bea", email: "bea@bistro.example" }, "owner");
    await quotePackage(h.db, { accountId, packageCode: "masterpiece" }, "system:sales");
    await flushOutbox(h.db, handlers());
    expect(alerts.some((a) => a.startsWith("Approval needed: £1,850.00"))).toBe(true);
    expect(sent.some((m) => m.to === "bea@bistro.example")).toBe(false);
  });
});

describe("channels", () => {
  const saved = { ...process.env };
  afterEach(() => {
    process.env = { ...saved };
  });

  it("lists each missing setting instead of pretending", () => {
    for (const k of ["GMAIL_USER", "GMAIL_CLIENT_ID", "GMAIL_CLIENT_SECRET", "GMAIL_REFRESH_TOKEN", "TELEGRAM_BOT_TOKEN", "TELEGRAM_CHAT_ID"]) delete process.env[k];
    const ch = productionChannels(undefined);
    expect(ch.email).toBeUndefined();
    expect(ch.notify).toBeUndefined();
    expect(ch.missing.map((m) => m.variable)).toEqual(["GMAIL_USER", "TELEGRAM_BOT_TOKEN"]);
    expect(() => gmailSender()).toThrow(MissingIntegrationError);

    // An app password alone is no longer enough: Railway blocks SMTP, so sending needs the API.
    Object.assign(process.env, { GMAIL_USER: "livearte.test@gmail.com", GMAIL_APP_PASSWORD: "abcd efgh ijkl mnop" });
    expect(productionChannels(undefined).missing.map((m) => m.variable)).toEqual(["GMAIL_CLIENT_ID", "TELEGRAM_BOT_TOKEN"]);

    Object.assign(process.env, GMAIL_API_ENV);
    expect(productionChannels(undefined).missing.map((m) => m.variable)).toEqual(["PUBLIC_PORTAL_URL", "TELEGRAM_BOT_TOKEN"]);
    expect(productionChannels("https://portal.example").email).toBeDefined();
  });

  it("sends through the Gmail API with one token refresh, as the business address", async () => {
    Object.assign(process.env, GMAIL_API_ENV);
    const calls: { url: string; init: RequestInit }[] = [];
    const sender = gmailSender(async (url, init) => {
      calls.push({ url: String(url), init: init! });
      return String(url).includes("oauth2")
        ? new Response(JSON.stringify({ access_token: "at-1", expires_in: 3600 }))
        : new Response(JSON.stringify({ id: "gm-1" }));
    });
    const sent = await sender.send({ to: "ann@plumbing.example", subject: "Your quote", text: "Hello Ann", idempotencyKey: "outbox:42" });
    await sender.send({ to: "ann@plumbing.example", subject: "Again", text: "Hi", idempotencyKey: "outbox:43" });

    expect(calls.map((c) => c.url)).toEqual([
      "https://oauth2.googleapis.com/token",
      "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
      "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
    ]);
    const refresh = new URLSearchParams(String(calls[0]!.init.body));
    expect(Object.fromEntries(refresh)).toMatchObject({ grant_type: "refresh_token", client_id: "cid.apps.googleusercontent.com", refresh_token: "1//REFRESH" });
    expect((calls[1]!.init.headers as Record<string, string>).authorization).toBe("Bearer at-1");
    const mime = Buffer.from(JSON.parse(String(calls[1]!.init.body)).raw, "base64url").toString();
    expect(mime).toContain("From: Livearte <livearte.test@gmail.com>");
    expect(mime).toContain("To: ann@plumbing.example");
    expect(mime).toContain("Subject: Your quote");
    expect(mime).toContain("Message-ID: <outbox-42@livearte.mail>");
    expect(mime).toContain("Hello Ann");
    expect(sent.messageId).toBe("<outbox-42@livearte.mail>");
  });

  it("Gmail errors never reveal the secrets, and a revoked token says how to fix it", async () => {
    Object.assign(process.env, GMAIL_API_ENV);
    const msg = { to: "a@b.example", subject: "s", text: "t", idempotencyKey: "k" };
    const revoked = gmailSender(async () => new Response('{"error":"invalid_grant"}', { status: 400 }));
    await expect(revoked.send(msg)).rejects.toThrow(/pnpm gmail:authorize/);

    const leaky = gmailSender(async () => new Response("bad client SECRET-xyz token 1//REFRESH", { status: 401 }));
    const err = await leaky.send(msg).catch((e: Error) => e.message);
    expect(err).toContain("401");
    expect(err).not.toContain("SECRET-xyz");
    expect(err).not.toContain("1//REFRESH");

    const refused = gmailSender(async (url) =>
      String(url).includes("oauth2") ? new Response(JSON.stringify({ access_token: "at", expires_in: 3600 })) : new Response("quota", { status: 429 }),
    );
    await expect(refused.send(msg)).rejects.toThrow(/Gmail refused the email: 429 quota/);
  });

  it("Telegram errors never reveal the bot token", async () => {
    Object.assign(process.env, { TELEGRAM_BOT_TOKEN: "123:SECRET", TELEGRAM_CHAT_ID: "42" });
    const calls: { url: string; body: string }[] = [];
    const ok = telegramNotifier(async (url, init) => (calls.push({ url: String(url), body: String(init?.body) }), new Response("{}")));
    await ok.notify("hello");
    expect(JSON.parse(calls[0]!.body)).toEqual({ chat_id: "42", text: "hello", disable_web_page_preview: true });
    const bad = telegramNotifier(async () => new Response("bad token 123:SECRET", { status: 401 }));
    await expect(bad.notify("x")).rejects.toThrow(/401 bad token \[token\]/);
  });
});
