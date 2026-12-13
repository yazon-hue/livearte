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
    for (const k of ["GMAIL_USER", "GMAIL_APP_PASSWORD", "TELEGRAM_BOT_TOKEN", "TELEGRAM_CHAT_ID"]) delete process.env[k];
    const ch = productionChannels(undefined);
    expect(ch.email).toBeUndefined();
    expect(ch.notify).toBeUndefined();
    expect(ch.missing.map((m) => m.variable)).toEqual(["GMAIL_USER", "TELEGRAM_BOT_TOKEN"]);
    expect(() => gmailSender()).toThrow(MissingIntegrationError);

    Object.assign(process.env, { GMAIL_USER: "livearte.test@gmail.com", GMAIL_APP_PASSWORD: "abcd efgh ijkl mnop" });
    expect(productionChannels(undefined).missing.map((m) => m.variable)).toEqual(["PUBLIC_PORTAL_URL", "TELEGRAM_BOT_TOKEN"]);
    expect(productionChannels("https://portal.example").email).toBeDefined();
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
