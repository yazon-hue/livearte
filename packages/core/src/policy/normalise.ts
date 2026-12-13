/** Canonical forms used for deduplication and suppression matching. */

export function normaliseDomain(input: string): string {
  let s = input.trim().toLowerCase();
  s = s.replace(/^[a-z]+:\/\//, "");
  s = s.replace(/[/?#].*$/, "");
  s = s.replace(/:\d+$/, "");
  s = s.replace(/^www\./, "");
  s = s.replace(/\.$/, "");
  return s;
}

export function normaliseEmail(input: string): string {
  return input.trim().toLowerCase();
}

export function emailDomain(email: string): string {
  const at = email.lastIndexOf("@");
  return at < 0 ? "" : normaliseDomain(email.slice(at + 1));
}

/** UK-first E.164 normalisation. Returns null when it can't be a valid number. */
export function normalisePhoneUk(input: string): string | null {
  let digits = input.replace(/[^\d+]/g, "");
  if (digits.startsWith("00")) digits = `+${digits.slice(2)}`;
  if (digits.startsWith("+")) {
    const rest = digits.slice(1).replace(/\D/g, "");
    if (rest.startsWith("440")) return `+44${rest.slice(3)}`;
    return rest.length >= 8 && rest.length <= 15 ? `+${rest}` : null;
  }
  if (digits.startsWith("0") && digits.length >= 10 && digits.length <= 11) return `+44${digits.slice(1)}`;
  if (digits.startsWith("44") && digits.length >= 11 && digits.length <= 12) return `+${digits}`;
  return null;
}

export function normaliseCompanyNumber(input: string): string {
  const s = input.trim().toUpperCase().replace(/\s+/g, "");
  // Companies House numbers are 8 characters; pure numeric ones are zero-padded.
  return /^\d+$/.test(s) ? s.padStart(8, "0") : s;
}

/** PECR: unsolicited marketing email is only allowed to corporate subscribers. */
export function isCorporateSubscriber(legalForm: string): boolean {
  return legalForm === "ltd" || legalForm === "llp" || legalForm === "plc";
}
