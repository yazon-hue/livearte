import * as cheerio from "cheerio";
import { IntegrationRejectedError, MissingIntegrationError } from "./cloudflare";

/**
 * Prospect research sources (M6): Google Places (finding businesses), Companies House (who they
 * legally are), PageSpeed Insights (how their site performs) and a polite reader for their own
 * website. Google's terms allow keeping only a place's id, so place details are returned for
 * immediate use and the caller stores nothing else from them.
 */

/* ───────────────────────────── Google Places (New) ───────────────────────────── */

export interface PlaceHit {
  id: string;
  website: string | null;
  operational: boolean;
  lat: number | null;
  lng: number | null;
}

export interface PlaceAddress {
  name: string;
  addressLines: string[];
  town: string | null;
  postcode: string | null;
}

export interface PlacesApi {
  /** One page of up to 20 results. Billed as one Text Search (Enterprise) call, because of the website field. */
  search(q: { text: string; lat: number; lng: number; radiusM: number; pageToken?: string }): Promise<{ places: PlaceHit[]; nextPageToken: string | null }>;
  /** Name and postal address, for a letter. For immediate use only: never store the result. */
  address(placeId: string): Promise<PlaceAddress | null>;
}

const PLACES = "https://places.googleapis.com/v1";

export function googlePlaces(fetchImpl: typeof fetch = fetch): PlacesApi {
  const key = process.env.GOOGLE_PLACES_API_KEY?.trim();
  if (!key) throw new MissingIntegrationError("GOOGLE_PLACES_API_KEY", "finding local businesses on Google Maps");
  const call = async (url: string, init: RequestInit, mask: string) => {
    const res = await fetchImpl(url, {
      ...init,
      headers: { "content-type": "application/json", "x-goog-api-key": key, "x-goog-fieldmask": mask },
      signal: AbortSignal.timeout(20_000),
    });
    const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      const msg = JSON.stringify((body as { error?: unknown }).error ?? body).replaceAll(key, "[key]").slice(0, 300);
      throw new Error(`Google Places ${res.status}: ${msg}`);
    }
    return body;
  };
  return {
    async search(q) {
      const body = await call(
        `${PLACES}/places:searchText`,
        {
          method: "POST",
          body: JSON.stringify({
            textQuery: q.text,
            regionCode: "GB",
            languageCode: "en-GB",
            pageSize: 20,
            locationBias: { circle: { center: { latitude: q.lat, longitude: q.lng }, radius: Math.min(50_000, q.radiusM) } },
            ...(q.pageToken ? { pageToken: q.pageToken } : {}),
          }),
        },
        "places.id,places.websiteUri,places.businessStatus,places.location,nextPageToken",
      );
      const places = ((body.places as Record<string, unknown>[] | undefined) ?? []).map((p) => {
        const loc = p.location as { latitude?: number; longitude?: number } | undefined;
        return {
          id: String(p.id),
          website: typeof p.websiteUri === "string" ? p.websiteUri : null,
          operational: (p.businessStatus ?? "OPERATIONAL") === "OPERATIONAL",
          lat: loc?.latitude ?? null,
          lng: loc?.longitude ?? null,
        };
      });
      return { places, nextPageToken: typeof body.nextPageToken === "string" ? body.nextPageToken : null };
    },
    async address(placeId) {
      if (!/^[A-Za-z0-9_-]+$/.test(placeId)) return null;
      const body = await call(`${PLACES}/places/${placeId}?languageCode=en-GB&regionCode=GB`, { method: "GET" }, "displayName,postalAddress,businessStatus");
      if ((body.businessStatus ?? "OPERATIONAL") !== "OPERATIONAL") return null;
      const pa = body.postalAddress as { addressLines?: string[]; locality?: string; postalCode?: string; regionCode?: string } | undefined;
      const name = (body.displayName as { text?: string } | undefined)?.text;
      if (!name || !pa?.postalCode || (pa.regionCode && pa.regionCode !== "GB")) return null;
      return { name, addressLines: pa.addressLines ?? [], town: pa.locality ?? null, postcode: pa.postalCode };
    },
  };
}

/** Distance in km between two points (haversine). */
export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/* ───────────────────────────── Companies House ───────────────────────────── */

export interface CompanyProfile {
  number: string;
  name: string;
  type: string;
  status: string;
  town: string | null;
  postcode: string | null;
}

export interface CompaniesHouseApi {
  profile(companyNumber: string): Promise<CompanyProfile | null>;
}

/** Companies House public data API (free key; the key is the Basic-auth username). 600 calls per 5 minutes. */
export function companiesHouse(fetchImpl: typeof fetch = fetch): CompaniesHouseApi {
  const key = process.env.COMPANIES_HOUSE_API_KEY?.trim();
  if (!key) throw new MissingIntegrationError("COMPANIES_HOUSE_API_KEY", "checking whether a business is a registered company (which decides if we may email it)");
  const auth = `Basic ${Buffer.from(`${key}:`).toString("base64")}`;
  return {
    async profile(companyNumber) {
      const n = companyNumber.trim().toUpperCase();
      if (!/^[A-Z0-9]{8}$/.test(n)) return null;
      const res = await fetchImpl(`https://api.company-information.service.gov.uk/company/${n}`, { headers: { authorization: auth }, signal: AbortSignal.timeout(15_000) });
      if (res.status === 404) return null;
      if (res.status === 401 || res.status === 403) throw new IntegrationRejectedError("COMPANIES_HOUSE_API_KEY", "Companies House", res.status);
      if (!res.ok) throw new Error(`Companies House ${res.status}`);
      const b = (await res.json()) as {
        company_number: string;
        company_name: string;
        type: string;
        company_status: string;
        registered_office_address?: { locality?: string; postal_code?: string };
      };
      return {
        number: b.company_number,
        name: b.company_name,
        type: b.type,
        status: b.company_status,
        town: b.registered_office_address?.locality ?? null,
        postcode: b.registered_office_address?.postal_code ?? null,
      };
    },
  };
}

/* ───────────────────────────── PageSpeed Insights ───────────────────────────── */

export interface SpeedResult {
  performance: number | null;
  lcpMs: number | null;
}

/** Google's lab test on a throttled phone. A key raises the quota; without one, results may be refused (then null). */
export function pageSpeed(fetchImpl: typeof fetch = fetch): { run(url: string): Promise<SpeedResult> } {
  const key = process.env.PAGESPEED_API_KEY?.trim() || undefined;
  return {
    async run(url) {
      const qs = new URLSearchParams({ url, strategy: "MOBILE", category: "PERFORMANCE" });
      if (key) qs.set("key", key);
      try {
        const res = await fetchImpl(`https://www.googleapis.com/pagespeedonline/v5/runPagespeed?${qs}`, { signal: AbortSignal.timeout(90_000) });
        if (!res.ok) return { performance: null, lcpMs: null };
        const b = (await res.json()) as {
          lighthouseResult?: { categories?: { performance?: { score?: number | null } }; audits?: Record<string, { numericValue?: number }> };
        };
        const score = b.lighthouseResult?.categories?.performance?.score;
        const lcp = b.lighthouseResult?.audits?.["largest-contentful-paint"]?.numericValue;
        return { performance: typeof score === "number" ? Math.round(score * 100) : null, lcpMs: typeof lcp === "number" ? Math.round(lcp) : null };
      } catch {
        return { performance: null, lcpMs: null };
      }
    },
  };
}

/* ───────────────────────────── Their own website ───────────────────────────── */

export interface SiteFacts {
  siteName: string | null;
  emails: string[];
  companyNumber: string | null;
  mobileViewport: boolean;
  copyrightYear: number | null;
  hasContactForm: boolean;
  contactUrl: string | null;
}

const IGNORED_EMAIL_DOMAINS = /(^|\.)(example\.(com|org|co\.uk)|domain\.com|email\.com|yourdomain\.com|sentry\.io|wixpress\.com|sentry-next\.wixpress\.com|godaddy\.com|squarespace\.com)$/i;

/**
 * Facts from a page of their site. Only structured facts are kept; the page's own wording is
 * never passed to an agent, so text planted on a site can't instruct one.
 */
export function parseSite(html: string, pageUrl: string): SiteFacts {
  const $ = cheerio.load(html);
  $("script,style,noscript,template").remove();
  const text = $("body").text().replace(/\s+/g, " ");
  const host = new URL(pageUrl).hostname.replace(/^www\./, "");

  const emails = new Set<string>();
  $('a[href^="mailto:"]').each((_, el) => {
    const addr = decodeURIComponent(($(el).attr("href") ?? "").slice(7).split("?")[0] ?? "").trim().toLowerCase();
    if (addr) emails.add(addr);
  });
  for (const m of text.matchAll(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g)) emails.add(m[0].toLowerCase());
  const cleanEmails = [...emails].filter((e) => /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(e) && !/\.(png|jpe?g|gif|webp|svg)$/.test(e) && !IGNORED_EMAIL_DOMAINS.test(e.split("@")[1]!));

  let companyNumber: string | null = null;
  const cn = /(?<!vat\s{0,3})\b(?:company|registration|registered|reg\.?|crn)\b[^0-9]{0,40}?\b((?:SC|NI|OC|SO|NC|R0)?\s?\d{6,8})\b(?!\d)/i.exec(text);
  if (cn) {
    const raw = cn[1]!.replace(/\s/g, "").toUpperCase();
    const padded = /^\d+$/.test(raw) ? raw.padStart(8, "0") : raw.slice(0, 2) + raw.slice(2).padStart(6, "0");
    if (/^([A-Z]{2}\d{6}|\d{8})$/.test(padded)) companyNumber = padded;
  }

  const years = [...text.matchAll(/(?:©|\(c\)|copyright)\s*(?:\d{4}\s*[-–—]\s*)?((?:19|20)\d{2})/gi)].map((m) => Number(m[1]));
  const viewport = ($('meta[name="viewport"]').attr("content") ?? "").toLowerCase();
  const hasContactForm = $("form").toArray().some((f) => $(f).find('textarea, input[type="email"]').length > 0);
  let contactUrl: string | null = null;
  $("a[href]").each((_, el) => {
    if (contactUrl) return;
    const href = $(el).attr("href") ?? "";
    const label = `${href} ${$(el).text()}`;
    if (!/contact/i.test(label) || href.startsWith("mailto:") || href.startsWith("tel:")) return;
    try {
      const u = new URL(href, pageUrl);
      if (u.hostname.replace(/^www\./, "") === host) contactUrl = u.toString();
    } catch {
      /* not a URL */
    }
  });
  const og = $('meta[property="og:site_name"]').attr("content")?.trim();
  const title = $("title").first().text().trim().split(/\s[|–—-]\s/)[0]?.trim();
  const siteName = [...(og || title || "")].filter((c) => c.charCodeAt(0) >= 32).join("").slice(0, 120) || null;

  return {
    siteName,
    emails: cleanEmails.slice(0, 10),
    companyNumber,
    mobileViewport: viewport.includes("width=device-width"),
    copyrightYear: years.length ? Math.max(...years) : null,
    hasContactForm,
    contactUrl,
  };
}

/** True if robots.txt tells every robot (or ours) to stay off the whole site. */
export function robotsBlocksAll(robots: string): boolean {
  let applies = false;
  let inGroupHeader = false;
  for (const raw of robots.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, "").trim();
    if (!line) continue;
    const [field, ...rest] = line.split(":");
    const key = field!.trim().toLowerCase();
    const value = rest.join(":").trim();
    if (key === "user-agent") {
      if (!inGroupHeader) applies = false;
      inGroupHeader = true;
      if (value === "*" || /livearte/i.test(value)) applies = true;
    } else {
      inGroupHeader = false;
      if (applies && key === "disallow" && value === "/") return true;
    }
  }
  return false;
}

export interface SiteVisit {
  status: "ok" | "unreachable" | "blocked";
  finalUrl: string | null;
  httpStatus: number | null;
  https: boolean | null;
  facts: SiteFacts | null;
  error: string | null;
}

const UA = "Mozilla/5.0 (compatible; LivearteBot/1.0; one-page website check)";

async function getText(fetchImpl: typeof fetch, url: string): Promise<{ res: Response; text: string }> {
  const res = await fetchImpl(url, { headers: { "user-agent": UA, accept: "text/html,*/*;q=0.5" }, redirect: "follow", signal: AbortSignal.timeout(15_000) });
  const text = (await res.text()).slice(0, 2_000_000);
  return { res, text };
}

/**
 * Visit their homepage (and contact page) once, as a polite robot: robots.txt is honoured and
 * nothing else is crawled. Reports whether it loads securely and what it publishes.
 */
export async function visitSite(website: string, fetchImpl: typeof fetch = fetch): Promise<SiteVisit> {
  let start: URL;
  try {
    start = new URL(/^https?:\/\//i.test(website) ? website : `https://${website}`);
  } catch {
    return { status: "unreachable", finalUrl: null, httpStatus: null, https: null, facts: null, error: "Not a valid web address" };
  }
  const origins = [`https://${start.host}`, `http://${start.host}`];
  for (const origin of origins) {
    try {
      const robots = await fetchImpl(`${origin}/robots.txt`, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(10_000) })
        .then(async (r) => (r.ok ? (await r.text()).slice(0, 100_000) : ""))
        .catch(() => "");
      if (robotsBlocksAll(robots)) return { status: "blocked", finalUrl: origin, httpStatus: null, https: origin.startsWith("https"), facts: null, error: null };
      const { res, text } = await getText(fetchImpl, `${origin}${start.pathname === "/" ? "/" : start.pathname}`);
      const finalUrl = res.url || origin;
      if (res.status >= 400) {
        if (origin.startsWith("https")) continue;
        return { status: "unreachable", finalUrl, httpStatus: res.status, https: null, facts: null, error: `HTTP ${res.status}` };
      }
      const facts = parseSite(text, finalUrl);
      if (facts.contactUrl && (!facts.emails.length || !facts.companyNumber || !facts.hasContactForm)) {
        try {
          const contact = await getText(fetchImpl, facts.contactUrl);
          if (contact.res.ok) {
            const more = parseSite(contact.text, contact.res.url || facts.contactUrl);
            facts.emails = [...new Set([...facts.emails, ...more.emails])].slice(0, 10);
            facts.companyNumber ??= more.companyNumber;
            facts.hasContactForm ||= more.hasContactForm;
          }
        } catch {
          /* the homepage is enough */
        }
      }
      return { status: "ok", finalUrl, httpStatus: res.status, https: finalUrl.startsWith("https:"), facts, error: null };
    } catch (err) {
      if (origin.startsWith("https")) continue;
      return { status: "unreachable", finalUrl: null, httpStatus: null, https: null, facts: null, error: err instanceof Error ? err.message.slice(0, 200) : "Failed" };
    }
  }
  return { status: "unreachable", finalUrl: null, httpStatus: null, https: null, facts: null, error: "Didn't load" };
}
