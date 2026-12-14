import { MissingIntegrationError } from "./cloudflare";

/**
 * Porkbun (API v3): domain availability, registration from prepaid account credit, the
 * registrant contact, and DNS. Sandbox keys (pk1_sb_…) run the same calls against fake credit,
 * so the whole flow can be tested without buying anything.
 */

const BASE = "https://api.porkbun.com/api/json/v3";

export class RegistrarError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
    this.name = "RegistrarError";
  }
}

export interface DomainQuote {
  available: boolean;
  /** First-year price in US cents, as Porkbun charges it from account credit. */
  priceUsdCents: number | null;
  renewalUsdCents: number | null;
}

export interface Registrant {
  firstName: string;
  lastName: string;
  organization?: string;
  address1: string;
  city: string;
  postalCode: string;
  /** Two-letter country code, e.g. GB. */
  country: string;
  /** UK number in +44 form; sent to Porkbun as country code and national number. */
  phoneE164: string;
  email: string;
}

export interface DomainRegistrar {
  check(name: string): Promise<DomainQuote>;
  /** Buy the domain for exactly costUsdCents (Porkbun refuses any other figure). */
  register(name: string, costUsdCents: number): Promise<{ orderRef: string }>;
  setRegistrant(name: string, contact: Registrant): Promise<void>;
  /** www → target (a CNAME). */
  addCname(name: string, subdomain: string, target: string): Promise<void>;
  /** The bare domain forwards permanently to the www address. */
  forwardApex(name: string, location: string): Promise<void>;
}

function keys() {
  const apikey = process.env.PORKBUN_API_KEY;
  const secretapikey = process.env.PORKBUN_SECRET_API_KEY;
  if (!apikey) throw new MissingIntegrationError("PORKBUN_API_KEY", "registering customer domains at Porkbun");
  if (!secretapikey) throw new MissingIntegrationError("PORKBUN_SECRET_API_KEY", "registering customer domains at Porkbun");
  return { apikey, secretapikey };
}

/** "9.73" → 973. */
export function usdToCents(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v.replace(/[$,\s]/g, "")) : NaN;
  return Number.isFinite(n) ? Math.round(n * 100) : null;
}

export function porkbunRegistrar(fetchImpl: typeof fetch = fetch): DomainRegistrar {
  const call = async (path: string, body: Record<string, unknown> = {}, idempotencyKey?: string) => {
    const res = await fetchImpl(`${BASE}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", ...(idempotencyKey ? { "idempotency-key": idempotencyKey } : {}) },
      body: JSON.stringify({ ...keys(), ...body }),
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown> & { status?: string; message?: string; code?: string };
    if (json.status !== "SUCCESS") throw new RegistrarError(String(json.code ?? res.status), `Porkbun ${path.split("/").slice(0, 3).join("/")}: ${json.message ?? res.statusText}`);
    return json;
  };
  const enc = encodeURIComponent;
  return {
    async check(name) {
      const r = await call(`/domain/checkDomain/${enc(name)}`);
      const resp = (r.response ?? {}) as { avail?: string; price?: unknown; additional?: { renewal?: { price?: unknown } } };
      return { available: resp.avail === "yes", priceUsdCents: usdToCents(resp.price), renewalUsdCents: usdToCents(resp.additional?.renewal?.price) };
    },
    async register(name, costUsdCents) {
      const r = await call(`/domain/create/${enc(name)}`, { cost: costUsdCents, agreeToTerms: "yes" }, `register:${name}`);
      return { orderRef: String(r.orderId ?? "") };
    },
    async setRegistrant(name, c) {
      const national = c.phoneE164.replace(/^\+44/, "").replace(/\D/g, "");
      await call(`/domain/updateContacts/${enc(name)}`, {
        contact: {
          firstName: c.firstName,
          lastName: c.lastName,
          organization: c.organization ?? "",
          address1: c.address1,
          city: c.city,
          state: "",
          postalCode: c.postalCode,
          country: c.country,
          phone: national,
          phoneCountryCode: "44",
          email: c.email,
        },
        addressValidationChoice: "use_as_entered",
      });
    },
    async addCname(name, subdomain, target) {
      try {
        await call(`/dns/create/${enc(name)}`, { name: subdomain, type: "CNAME", content: target, ttl: 600 }, `cname:${name}:${subdomain}:${target}`);
      } catch (err) {
        if (!(err instanceof RegistrarError && err.code === "DUPLICATE_RECORD")) throw err;
      }
    },
    async forwardApex(name, location) {
      await call(`/domain/addUrlForward/${enc(name)}`, { subdomain: "", location, type: "permanent", includePath: "yes", wildcard: "no" }, `forward:${name}:${location}`);
    },
  };
}
