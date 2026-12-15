import { describe, expect, it } from "vitest";
import { MissingIntegrationError } from "./cloudflare";
import { turnstile } from "./turnstile";

const env = { TURNSTILE_SITE_KEY: "0x4AAA-site", TURNSTILE_SECRET_KEY: " 0x4AAA-secret " };
const reply = (body: unknown, status = 200) => async () => new Response(JSON.stringify(body), { status });

describe("Cloudflare Turnstile", () => {
  it("needs both keys", () => {
    expect(() => turnstile({ TURNSTILE_SITE_KEY: "x" })).toThrow(MissingIntegrationError);
    expect(() => turnstile({ TURNSTILE_SECRET_KEY: "x" })).toThrow(MissingIntegrationError);
  });

  it("sends the trimmed secret, the token and the visitor's address", async () => {
    let sent: URLSearchParams | undefined;
    const t = turnstile(env, (async (_url: string, init: RequestInit) => {
      sent = init.body as URLSearchParams;
      return new Response(JSON.stringify({ success: true }));
    }) as typeof fetch);
    expect(t.siteKey).toBe("0x4AAA-site");
    expect(await t.verify("tok", "203.0.113.1")).toBe(true);
    expect(sent?.get("secret")).toBe("0x4AAA-secret");
    expect(sent?.get("response")).toBe("tok");
    expect(sent?.get("remoteip")).toBe("203.0.113.1");
  });

  it("fails closed", async () => {
    expect(await turnstile(env, reply({ success: false }) as typeof fetch).verify("tok")).toBe(false);
    expect(await turnstile(env, reply({}, 500) as typeof fetch).verify("tok")).toBe(false);
    expect(await turnstile(env, (async () => { throw new Error("offline"); }) as typeof fetch).verify("tok")).toBe(false);
    expect(await turnstile(env, reply({ success: true }) as typeof fetch).verify("")).toBe(false);
  });
});
