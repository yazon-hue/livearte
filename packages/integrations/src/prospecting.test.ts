import { afterEach, describe, expect, it } from "vitest";
import { companiesHouse, distanceKm, googlePlaces, pageSpeed, parseSite, robotsBlocksAll, visitSite } from "./prospecting";
import { stannpLetters } from "./outreach";
import { IntegrationRejectedError } from "./cloudflare";

const PAGE = `<!doctype html><html><head><title>Smith Plumbing | Poole heating engineers</title>
<meta name="viewport" content="width=device-width, initial-scale=1"></head><body>
<nav><a href="/contact-us">Contact</a></nav>
<p>Call us or email <a href="mailto:info@smithplumbing.co.uk?subject=Hi">info@smithplumbing.co.uk</a></p>
<img src="logo@2x.png" alt="">
<footer>© 2015 - 2019 Smith Plumbing Ltd. Registered in England and Wales, company number 0123 4567. VAT No. 123456789. Tel 01202 123456</footer>
<script>var x = "ignore@script.com";</script>
</body></html>`;

describe("reading a prospect's own website", () => {
  it("pulls out the facts we use and nothing else", () => {
    const f = parseSite(PAGE, "https://www.smithplumbing.co.uk/");
    expect(f).toMatchObject({
      siteName: "Smith Plumbing",
      emails: ["info@smithplumbing.co.uk"],
      mobileViewport: true,
      copyrightYear: 2019,
      hasContactForm: false,
      contactUrl: "https://www.smithplumbing.co.uk/contact-us",
    });
    expect(f.emails).not.toContain("ignore@script.com");
  });

  it("finds company numbers in the usual wordings, and not VAT or phone numbers", () => {
    const cn = (t: string) => parseSite(`<body>${t}</body>`, "https://a.co.uk/").companyNumber;
    expect(cn("Company No. 12345678")).toBe("12345678");
    expect(cn("Registered in England & Wales No: 1234567")).toBe("01234567");
    expect(cn("Company registration number SC123456")).toBe("SC123456");
    expect(cn("LLP registration number OC401234")).toBe("OC401234");
    expect(cn("VAT registration 123456789")).toBeNull();
    expect(cn("Registered office tel 01202 123456")).toBeNull();
  });

  it("notices an enquiry form", () => {
    expect(parseSite(`<body><form><input type="email"><textarea></textarea></form></body>`, "https://a.co.uk/").hasContactForm).toBe(true);
  });

  it("honours robots.txt asking every robot (or ours) to stay away", () => {
    expect(robotsBlocksAll("User-agent: *\nDisallow: /")).toBe(true);
    expect(robotsBlocksAll("User-agent: LivearteBot\nDisallow: /\n\nUser-agent: *\nAllow: /")).toBe(true);
    expect(robotsBlocksAll("User-agent: Googlebot\nDisallow: /\n\nUser-agent: *\nDisallow: /admin")).toBe(false);
    expect(robotsBlocksAll("")).toBe(false);
  });

  it("visits once over HTTPS, falls back to HTTP, and reads the contact page only if needed", async () => {
    const seen: string[] = [];
    const fake = (async (url: string) => {
      seen.push(url);
      if (url.startsWith("https://")) throw new Error("certificate expired");
      if (url.endsWith("/robots.txt")) return new Response("", { status: 404 });
      if (url.endsWith("/contact-us")) return new Response(`<body><form><textarea></textarea></form></body>`, { status: 200 });
      return new Response(PAGE, { status: 200 });
    }) as typeof fetch;
    const v = await visitSite("smithplumbing.co.uk", fake);
    expect(v).toMatchObject({ status: "ok", https: false });
    expect(v.facts?.hasContactForm).toBe(true);
    expect(seen.filter((u) => u.startsWith("http://"))).toEqual([
      "http://smithplumbing.co.uk/robots.txt",
      "http://smithplumbing.co.uk/",
      "http://smithplumbing.co.uk/contact-us",
    ]);
  });

  it("reports a site that won't load, and one that asks not to be visited", async () => {
    expect((await visitSite("gone.co.uk", (async () => { throw new Error("ENOTFOUND"); }) as typeof fetch)).status).toBe("unreachable");
    const blocked = (async (u: string) => new Response(u.endsWith("robots.txt") ? "User-agent: *\nDisallow: /" : PAGE)) as typeof fetch;
    expect((await visitSite("private.co.uk", blocked)).status).toBe("blocked");
  });
});

describe("outside services, with recorded requests and no network", () => {
  const env = { ...process.env };
  afterEach(() => {
    process.env = { ...env };
  });

  it("Google Places asks only for the id, website, status and location, biased to the area", async () => {
    process.env.GOOGLE_PLACES_API_KEY = "test-key";
    let req: { url: string; init: RequestInit } | undefined;
    const fake = (async (url: string, init: RequestInit) => {
      req = { url, init };
      return Response.json({ places: [{ id: "ChIJ1", websiteUri: "https://smith.co.uk/", businessStatus: "OPERATIONAL", location: { latitude: 50.72, longitude: -1.9 } }], nextPageToken: "p2" });
    }) as typeof fetch;
    const r = await googlePlaces(fake).search({ text: "plumber near Bournemouth", lat: 50.7192, lng: -1.8808, radiusM: 48_000 });
    expect(r).toEqual({ places: [{ id: "ChIJ1", website: "https://smith.co.uk/", operational: true, lat: 50.72, lng: -1.9 }], nextPageToken: "p2" });
    const headers = req!.init.headers as Record<string, string>;
    expect(headers["x-goog-fieldmask"]).toBe("places.id,places.websiteUri,places.businessStatus,places.location,nextPageToken");
    expect(JSON.parse(String(req!.init.body))).toMatchObject({ textQuery: "plumber near Bournemouth", regionCode: "GB", locationBias: { circle: { radius: 48_000 } } });
  });

  it("says exactly which key is missing", () => {
    delete process.env.GOOGLE_PLACES_API_KEY;
    delete process.env.COMPANIES_HOUSE_API_KEY;
    delete process.env.STANNP_API_KEY;
    expect(() => googlePlaces()).toThrow(/GOOGLE_PLACES_API_KEY/);
    expect(() => companiesHouse()).toThrow(/COMPANIES_HOUSE_API_KEY/);
    expect(() => stannpLetters()).toThrow(/STANNP_API_KEY/);
  });

  it("Companies House: the key is the Basic-auth username; unknown numbers are null", async () => {
    process.env.COMPANIES_HOUSE_API_KEY = "ch-key";
    let auth = "";
    const fake = (async (url: string, init: RequestInit) => {
      auth = (init.headers as Record<string, string>).authorization!;
      if (url.endsWith("/00000000")) return new Response("", { status: 404 });
      return Response.json({ company_number: "12345678", company_name: "SMITH PLUMBING LTD", type: "ltd", company_status: "active", registered_office_address: { locality: "Poole", postal_code: "BH15 1AA" } });
    }) as typeof fetch;
    const ch = companiesHouse(fake);
    expect(await ch.profile("12345678")).toEqual({ number: "12345678", name: "SMITH PLUMBING LTD", type: "ltd", status: "active", town: "Poole", postcode: "BH15 1AA" });
    expect(auth).toBe(`Basic ${Buffer.from("ch-key:").toString("base64")}`);
    expect(await ch.profile("00000000")).toBeNull();
    expect(await ch.profile("not a number")).toBeNull();
  });

  it("Companies House: a turned-down key is its own error, naming the key to replace", async () => {
    process.env.COMPANIES_HOUSE_API_KEY = "bad-key";
    const ch = companiesHouse((async () => new Response("", { status: 401 })) as typeof fetch);
    const err = await ch.profile("12345678").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(IntegrationRejectedError);
    expect(err).toMatchObject({ variable: "COMPANIES_HOUSE_API_KEY", status: 401 });
  });

  it("PageSpeed: score out of 100, and null rather than a guess when it fails", async () => {
    const ok = (async () => Response.json({ lighthouseResult: { categories: { performance: { score: 0.34 } }, audits: { "largest-contentful-paint": { numericValue: 6210.4 } } } })) as typeof fetch;
    expect(await pageSpeed(ok).run("https://a.co.uk/")).toEqual({ performance: 34, lcpMs: 6210 });
    expect(await pageSpeed((async () => new Response("quota", { status: 429 })) as typeof fetch).run("https://a.co.uk/")).toEqual({ performance: null, lcpMs: null });
  });

  it("Stannp: one letter, not posted unless Royal Mail verifies the address, cost in pence", async () => {
    process.env.STANNP_API_KEY = "st-key";
    let form: FormData | undefined;
    let headers: Record<string, string> = {};
    const fake = (async (_url: string, init: RequestInit) => {
      form = init.body as FormData;
      headers = init.headers as Record<string, string>;
      return Response.json({ success: true, data: { id: 991, cost: "0.89", pdf: "https://stannp/preview.pdf" } });
    }) as typeof fetch;
    const r = await stannpLetters(fake).send({
      recipient: { company: "J Smith Joinery", addressLines: ["4 High Street"], town: "Wimborne", postcode: "BH21 1AA" },
      pdf: Buffer.from("%PDF-1.7"),
      idempotencyKey: "msg-1",
      test: true,
    });
    expect(r).toEqual({ id: "991", costPence: 89, previewUrl: "https://stannp/preview.pdf" });
    expect(form!.get("post_unverified")).toBe("false");
    expect(form!.get("test")).toBe("true");
    expect(form!.get("recipient[postcode]")).toBe("BH21 1AA");
    expect(headers["x-idempotency-key"]).toBe("msg-1");
  });

  it("measures distance for the 30-mile area", () => {
    expect(Math.round(distanceKm({ lat: 50.7192, lng: -1.8808 }, { lat: 50.7151, lng: -1.9873 }))).toBe(8); // Bournemouth → Poole
  });
});
