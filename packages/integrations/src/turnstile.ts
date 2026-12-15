import { MissingIntegrationError } from "./cloudflare";

/**
 * Cloudflare Turnstile: the free, cookie-free check that a form was filled in by a person.
 * The site key is public (it goes in the page); the secret key stays on the server.
 * Cloudflare publishes test keys that always pass, for local development:
 * https://developers.cloudflare.com/turnstile/troubleshooting/testing/
 */
export interface HumanCheck {
  /** The public key the page's widget needs. */
  siteKey: string;
  /** True when Cloudflare confirms the token for this visitor. */
  verify(token: string, ip?: string): Promise<boolean>;
}

const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

/** Turnstile from TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY. Throws when either is missing. */
export function turnstile(env: { TURNSTILE_SITE_KEY?: string; TURNSTILE_SECRET_KEY?: string } = process.env, fetcher: typeof fetch = fetch): HumanCheck {
  const siteKey = env.TURNSTILE_SITE_KEY?.trim();
  const secret = env.TURNSTILE_SECRET_KEY?.trim();
  if (!siteKey) throw new MissingIntegrationError("TURNSTILE_SITE_KEY", "the bot check on the website's start form");
  if (!secret) throw new MissingIntegrationError("TURNSTILE_SECRET_KEY", "the bot check on the website's start form");
  return {
    siteKey,
    async verify(token, ip) {
      if (!token || token.length > 2048) return false;
      const body = new URLSearchParams({ secret, response: token });
      if (ip) body.set("remoteip", ip);
      try {
        const res = await fetcher(VERIFY_URL, { method: "POST", body, signal: AbortSignal.timeout(8_000) });
        if (!res.ok) return false;
        const data = (await res.json()) as { success?: boolean };
        return data.success === true;
      } catch {
        // Cloudflare unreachable: fail closed. The page asks them to try again or email us.
        return false;
      }
    },
  };
}
