import { afterEach, describe, expect, it } from "vitest";
import { MissingIntegrationError } from "./cloudflare";
import { r2Store, sniffUpload } from "./storage";

const bytes = (...parts: (number[] | string)[]) =>
  new Uint8Array(parts.flatMap((p) => (typeof p === "string" ? [...p].map((c) => c.charCodeAt(0)) : p)));
const pad = (n: number) => Array(n).fill(0);

const TINY_JPEG = bytes([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10], "JFIF", pad(10), [0xff, 0xc0, 0x00, 0x11, 0x08, 0x01, 0xe0, 0x02, 0x80], pad(20));

describe("upload checks", () => {
  it("reads the real type and size from the file, not its name", () => {
    expect(sniffUpload(TINY_JPEG)).toEqual({ mime: "image/jpeg", ext: "jpg", width: 640, height: 480 });
    const png = bytes([0x89], "PNG\r\n\x1a\n", [0, 0, 0, 13], "IHDR", [0, 0, 4, 0, 0, 0, 3, 0], pad(8));
    expect(sniffUpload(png)).toEqual({ mime: "image/png", ext: "png", width: 1024, height: 768 });
    const webp = bytes("RIFF", pad(4), "WEBP", "VP8X", pad(8), [0x7f, 0x07, 0x00, 0xdf, 0x04, 0x00], pad(4));
    expect(sniffUpload(webp)).toEqual({ mime: "image/webp", ext: "webp", width: 1920, height: 1248 });
    expect(sniffUpload(bytes(pad(4), "ftypheic", pad(8)))?.mime).toBe("image/heic");
    expect(sniffUpload(bytes("%PDF-1.7\n", pad(8)))?.mime).toBe("application/pdf");
  });

  it("refuses SVG, HTML and anything else", () => {
    expect(sniffUpload(bytes('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'))).toBeNull();
    expect(sniffUpload(bytes("<!doctype html><p>hi</p>"))).toBeNull();
    expect(sniffUpload(bytes("tiny"))).toBeNull();
  });
});

describe("R2 store", () => {
  const saved = { ...process.env };
  afterEach(() => {
    process.env = { ...saved };
  });

  it("says which setting is missing instead of pretending to store", async () => {
    delete process.env.R2_ACCOUNT_ID;
    await expect(r2Store().put("k", TINY_JPEG, "image/jpeg")).rejects.toBeInstanceOf(MissingIntegrationError);
  });

  it("sends a signed PUT to the private bucket", async () => {
    Object.assign(process.env, { R2_ACCOUNT_ID: "acct", R2_BUCKET: "livearte-assets", R2_ACCESS_KEY_ID: "AKIDTEST", R2_SECRET_ACCESS_KEY: "secret" });
    const seen: Request[] = [];
    const store = r2Store(async (input) => {
      seen.push(input as Request);
      return new Response("", { status: 200 });
    });
    await store.put("projects/p1/a b.jpg", TINY_JPEG, "image/jpeg");
    expect(seen[0]!.method).toBe("PUT");
    expect(seen[0]!.url).toBe("https://acct.r2.cloudflarestorage.com/livearte-assets/projects/p1/a%20b.jpg");
    expect(seen[0]!.headers.get("authorization")).toMatch(/^AWS4-HMAC-SHA256 Credential=AKIDTEST\/\d{8}\/auto\/s3\/aws4_request/);
  });

  it("reports a failed upload", async () => {
    Object.assign(process.env, { R2_ACCOUNT_ID: "acct", R2_BUCKET: "b", R2_ACCESS_KEY_ID: "k", R2_SECRET_ACCESS_KEY: "s" });
    const store = r2Store(async () => new Response("AccessDenied", { status: 403 }));
    await expect(store.put("x", TINY_JPEG, "image/jpeg")).rejects.toThrow(/403 AccessDenied/);
  });
});
