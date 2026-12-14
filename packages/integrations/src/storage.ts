import { AwsClient } from "aws4fetch";
import { MissingIntegrationError } from "./cloudflare";

/**
 * Customer files (photos, logos, menus) in Cloudflare R2 through its S3-compatible API.
 * The bucket stays private; the Builder reads files with the same credentials.
 */
export interface AssetStore {
  put(key: string, bytes: Uint8Array, contentType: string): Promise<void>;
  get(key: string): Promise<Uint8Array>;
  /** Throws MissingIntegrationError if storage isn't set up, so callers can stop before spending money. */
  ready?(): void;
}

function r2() {
  const need = (name: string) => {
    const v = process.env[name];
    if (!v) throw new MissingIntegrationError(name, "storing customer photos and logos in Cloudflare R2");
    return v;
  };
  const account = need("R2_ACCOUNT_ID");
  const bucket = need("R2_BUCKET");
  const client = new AwsClient({ accessKeyId: need("R2_ACCESS_KEY_ID"), secretAccessKey: need("R2_SECRET_ACCESS_KEY"), service: "s3", region: "auto" });
  const url = (key: string) => `https://${account}.r2.cloudflarestorage.com/${bucket}/${key.split("/").map(encodeURIComponent).join("/")}`;
  return { client, url };
}

export function r2Store(fetchImpl: typeof fetch = fetch): AssetStore {
  return {
    ready() {
      r2();
    },
    async put(key, bytes, contentType) {
      const { client, url } = r2();
      const signed = await client.sign(url(key), { method: "PUT", body: bytes, headers: { "content-type": contentType } });
      const res = await fetchImpl(signed);
      if (!res.ok) throw new Error(`R2 upload failed: ${res.status} ${(await res.text()).slice(0, 300)}`);
    },
    async get(key) {
      const { client, url } = r2();
      const res = await fetchImpl(await client.sign(url(key), { method: "GET" }));
      if (!res.ok) throw new Error(`R2 download failed: ${res.status}`);
      return new Uint8Array(await res.arrayBuffer());
    },
  };
}

export type UploadType = { mime: "image/jpeg" | "image/png" | "image/webp" | "image/heic" | "application/pdf"; ext: string; width?: number; height?: number };

/**
 * What a file really is, from its first bytes; the browser's claimed type and the filename are
 * ignored. Anything that isn't a photo format or a PDF is refused (no SVG: it can carry script).
 */
export function sniffUpload(b: Uint8Array): UploadType | null {
  const at = (i: number, s: string) => [...s].every((c, j) => b[i + j] === c.charCodeAt(0));
  const u16be = (i: number) => (b[i]! << 8) | b[i + 1]!;
  const u32be = (i: number) => ((b[i]! << 24) >>> 0) + (b[i + 1]! << 16) + (b[i + 2]! << 8) + b[i + 3]!;
  if (b.length < 12) return null;

  if (b[0] === 0x89 && at(1, "PNG\r\n\x1a\n")) return { mime: "image/png", ext: "png", width: u32be(16), height: u32be(20) };

  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) {
    // Walk the JPEG segments to the frame header for the real dimensions.
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) break;
      const marker = b[i + 1]!;
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker))
        return { mime: "image/jpeg", ext: "jpg", height: u16be(i + 5), width: u16be(i + 7) };
      i += 2 + u16be(i + 2);
    }
    return { mime: "image/jpeg", ext: "jpg" };
  }

  if (at(0, "RIFF") && at(8, "WEBP")) {
    const le24 = (i: number) => b[i]! | (b[i + 1]! << 8) | (b[i + 2]! << 16);
    if (at(12, "VP8X")) return { mime: "image/webp", ext: "webp", width: le24(24) + 1, height: le24(27) + 1 };
    if (at(12, "VP8L")) {
      const bits = b[21]! | (b[22]! << 8) | (b[23]! << 16) | (b[24]! << 24);
      return { mime: "image/webp", ext: "webp", width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
    }
    if (at(12, "VP8 ")) return { mime: "image/webp", ext: "webp", width: (b[26]! | (b[27]! << 8)) & 0x3fff, height: (b[28]! | (b[29]! << 8)) & 0x3fff };
    return { mime: "image/webp", ext: "webp" };
  }

  if (at(4, "ftyp") && ["heic", "heix", "mif1", "msf1", "hevc"].some((brand) => at(8, brand))) return { mime: "image/heic", ext: "heic" };
  if (at(0, "%PDF-")) return { mime: "application/pdf", ext: "pdf" };
  return null;
}
