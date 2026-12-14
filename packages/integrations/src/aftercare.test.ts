import type Stripe from "stripe";
import { describe, expect, it } from "vitest";
import { porkbunRegistrar, RegistrarError, usdToCents } from "./porkbun";
import { subscriptionEventFrom } from "./stripe";

describe("Porkbun", () => {
  it("reads dollar prices as cents", () => {
    expect(usdToCents("9.73")).toBe(973);
    expect(usdToCents(11)).toBe(1_100);
    expect(usdToCents("$1,234.50")).toBe(123_450);
    expect(usdToCents(undefined)).toBeNull();
  });

  it("sends keys in the body, never the URL, and turns refusals into errors with Porkbun's code", async () => {
    process.env.PORKBUN_API_KEY = "pk1_sb_test";
    process.env.PORKBUN_SECRET_API_KEY = "sk1_sb_test";
    const seen: { url: string; body: Record<string, unknown> }[] = [];
    const reply = (json: object) => new Response(JSON.stringify(json), { headers: { "content-type": "application/json" } });
    const r = porkbunRegistrar(async (url, init) => {
      seen.push({ url: String(url), body: JSON.parse(String(init?.body)) });
      return String(url).includes("checkDomain")
        ? reply({ status: "SUCCESS", response: { avail: "yes", price: "9.73", additional: { renewal: { price: "11.00" } } } })
        : reply({ status: "ERROR", code: "INSUFFICIENT_FUNDS", message: "Not enough credit" });
    });
    expect(await r.check("example.co.uk")).toEqual({ available: true, priceUsdCents: 973, renewalUsdCents: 1_100 });
    expect(seen[0]!.url).toBe("https://api.porkbun.com/api/json/v3/domain/checkDomain/example.co.uk");
    expect(seen[0]!.url).not.toContain("pk1_");
    expect(seen[0]!.body).toMatchObject({ apikey: "pk1_sb_test", secretapikey: "sk1_sb_test" });
    await expect(r.register("example.co.uk", 973)).rejects.toMatchObject({ code: "INSUFFICIENT_FUNDS" });
    await expect(r.register("example.co.uk", 973)).rejects.toBeInstanceOf(RegistrarError);
    expect(seen[1]!.body).toMatchObject({ cost: 973, agreeToTerms: "yes" });
  });
});

describe("care plan events from Stripe", () => {
  const ev = (type: string, object: object) => ({ type, data: { object } }) as unknown as Stripe.Event;

  it("starts, updates and bills only care plans we created", () => {
    const meta = { kind: "care", engagementId: "e", projectId: "p", planCode: "care", pricePence: "2900" };
    expect(subscriptionEventFrom(ev("checkout.session.completed", { mode: "subscription", subscription: "sub_1", metadata: meta }))).toEqual({
      type: "started",
      providerRef: "sub_1",
      engagementId: "e",
      projectId: "p",
      planCode: "care",
      pricePence: 2_900,
    });
    expect(subscriptionEventFrom(ev("checkout.session.completed", { mode: "payment", metadata: { kind: "deposit" } }))).toBeNull();
    expect(subscriptionEventFrom(ev("customer.subscription.updated", { id: "sub_1", status: "past_due", cancel_at_period_end: false, metadata: meta, items: { data: [{ current_period_end: 1_800_000_000 }] } }))).toMatchObject({
      type: "updated",
      status: "past_due",
      currentPeriodEnd: new Date(1_800_000_000_000),
    });
    expect(subscriptionEventFrom(ev("customer.subscription.deleted", { id: "sub_1", status: "canceled", cancel_at_period_end: false, metadata: meta, items: { data: [] } }))).toMatchObject({ status: "cancelled" });
    expect(subscriptionEventFrom(ev("customer.subscription.updated", { id: "sub_x", status: "active", metadata: {}, items: { data: [] } }))).toBeNull();
    expect(subscriptionEventFrom(ev("invoice.paid", { id: "in_1", amount_paid: 2_900, parent: { subscription_details: { subscription: "sub_1", metadata: meta } } }))).toEqual({
      type: "invoice_paid",
      providerRef: "sub_1",
      invoiceRef: "in_1",
      amountPence: 2_900,
    });
  });
});
