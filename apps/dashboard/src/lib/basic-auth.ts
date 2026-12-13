/** Constant-time string comparison so response timing doesn't leak the password. */
function safeEqual(a: string, b: string): boolean {
  const len = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < len; i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

/**
 * Validate an `Authorization: Basic …` header. Returns false when no password is
 * configured or it is shorter than 16 characters (fail closed).
 */
export function checkBasicAuth(header: string | null, user: string, password: string | undefined): boolean {
  if (!password || password.length < 16) return false;
  if (!header?.startsWith("Basic ")) return false;
  let decoded: string;
  try {
    decoded = atob(header.slice(6).trim());
  } catch {
    return false;
  }
  const idx = decoded.indexOf(":");
  if (idx < 0) return false;
  const okUser = safeEqual(decoded.slice(0, idx), user);
  const okPass = safeEqual(decoded.slice(idx + 1), password);
  return okUser && okPass;
}
