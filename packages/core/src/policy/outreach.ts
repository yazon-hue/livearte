/**
 * Outreach rules as pure functions: who may be contacted and how (PECR), how much a prospect
 * needs a new site, how many emails a warming mailbox may send, and what a draft may say.
 * The Sales agent writes drafts; these rules decide whether any of it is sent.
 */
import { emailDomain, isCorporateSubscriber, normaliseDomain, normaliseEmail } from "./normalise";

/* ───────────────────────────── Audit findings ───────────────────────────── */

/** One fact from our own audit of a prospect's website. Only these (and approved claims) may be cited. */
export interface Finding {
  key: string;
  detail: string;
}

export interface AuditFacts {
  status: "ok" | "no_site" | "unreachable" | "blocked";
  url?: string | null;
  https?: boolean | null;
  mobileViewport?: boolean | null;
  /** PageSpeed mobile performance, 0–100. */
  performance?: number | null;
  lcpMs?: number | null;
  copyrightYear?: number | null;
  hasContactForm?: boolean | null;
}

/** Turn an audit into citable facts. Wording is fixed here, so the agent can't overstate them. */
export function auditFindings(a: AuditFacts, now: Date): Finding[] {
  const out: Finding[] = [];
  const site = a.url ? normaliseDomain(a.url) : null;
  if (a.status === "no_site") out.push({ key: "no_website", detail: "The business has no website listed." });
  if (a.status === "unreachable" && site) out.push({ key: "site_unreachable", detail: `Their website (${site}) didn't load when we checked it.` });
  if (a.status !== "ok") return out;
  if (a.https === false) out.push({ key: "no_https", detail: `${site ? `Their website (${site})` : "Their website"} isn't served securely, so browsers label it "Not secure".` });
  if (a.mobileViewport === false)
    out.push({ key: "not_mobile", detail: "Their website isn't set up for phones: it shows as a shrunken desktop page on a mobile." });
  if (typeof a.performance === "number" && a.performance < 70)
    out.push({ key: "slow", detail: `Google's PageSpeed test scored their homepage ${a.performance} out of 100 for speed on mobile.` });
  if (typeof a.lcpMs === "number" && a.lcpMs >= 4000)
    out.push({ key: "slow_main_content", detail: `In Google's mobile test the main content took ${(a.lcpMs / 1000).toFixed(1)} seconds to appear.` });
  const year = now.getUTCFullYear();
  if (typeof a.copyrightYear === "number" && a.copyrightYear <= year - 3)
    out.push({ key: "old_copyright", detail: `The footer of their website still says © ${a.copyrightYear}.` });
  if (a.hasContactForm === false) out.push({ key: "no_contact_form", detail: "Their website has no enquiry form, so visitors have to phone or email." });
  return out;
}

/* ───────────────────────────── Scoring ───────────────────────────── */

/**
 * 0–100: how much a new website would help them, from our own audit only. No site at all scores
 * highest; a fast, secure, phone-friendly, current site scores low and isn't contacted.
 */
export function scoreProspect(a: AuditFacts, now: Date): { score: number | null; reasons: string[] } {
  if (a.status === "blocked") return { score: null, reasons: ["Their site asks robots not to visit it, so it wasn't audited"] };
  if (a.status === "no_site") return { score: 85, reasons: ["No website"] };
  if (a.status === "unreachable") return { score: 70, reasons: ["Website didn't load"] };
  let score = 20;
  const reasons: string[] = [];
  if (a.mobileViewport === false) {
    score += 25;
    reasons.push("Not set up for phones");
  }
  if (a.https === false) {
    score += 15;
    reasons.push("Not secure (no HTTPS)");
  }
  if (typeof a.performance === "number") {
    if (a.performance < 50) {
      score += 20;
      reasons.push(`Slow on mobile (${a.performance}/100)`);
    } else if (a.performance < 70) {
      score += 10;
      reasons.push(`Slowish on mobile (${a.performance}/100)`);
    }
  }
  const year = now.getUTCFullYear();
  if (typeof a.copyrightYear === "number" && a.copyrightYear <= year - 3) {
    score += a.copyrightYear <= year - 6 ? 20 : 15;
    reasons.push(`Footer says © ${a.copyrightYear}`);
  }
  if (a.hasContactForm === false) {
    score += 5;
    reasons.push("No enquiry form");
  }
  if (reasons.length === 0) reasons.push("Website looks current");
  return { score: Math.min(100, score), reasons };
}

/* ───────────────────────────── PECR eligibility ───────────────────────────── */

/** Webmail and consumer ISP domains: the subscriber is an individual, so PECR treats them as such. */
const CONSUMER_MAIL = new Set([
  "gmail.com", "googlemail.com", "hotmail.com", "hotmail.co.uk", "outlook.com", "live.com", "live.co.uk", "msn.com",
  "yahoo.com", "yahoo.co.uk", "ymail.com", "icloud.com", "me.com", "mac.com", "aol.com", "aol.co.uk", "btinternet.com",
  "btopenworld.com", "sky.com", "talktalk.net", "virginmedia.com", "ntlworld.com", "blueyonder.co.uk", "tiscali.co.uk",
  "protonmail.com", "proton.me", "gmx.com", "gmx.co.uk", "mail.com", "zoho.com", "plus.net", "fsnet.co.uk", "orange.net",
]);

const ROLE_PREFIXES = ["info", "hello", "enquiries", "enquiry", "contact", "office", "sales", "admin", "bookings", "team", "mail"];

export interface EligibilityInput {
  kind: string;
  legalForm: string;
  companyStatus: string | null;
  /** Their website's domain, from our own visit. */
  websiteDomain: string | null;
  /** Addresses published on their own site. */
  emails: string[];
  suppressed: boolean;
  /** We can get a postal address when sending (a Google place id to look up). */
  postalRoute: boolean;
}

export type Eligibility =
  | { channel: "email"; email: string; reason: string }
  | { channel: "letter"; reason: string }
  | { channel: "none"; reason: string };

/**
 * PECR regulation 22: unsolicited marketing email only to corporate subscribers. That means a
 * registered, active company or LLP, written to at an address on its own domain (a Gmail or ISP
 * address belongs to a person). Everyone else may only get a letter, which PECR doesn't cover.
 */
export function outreachEligibility(p: EligibilityInput): Eligibility {
  if (p.suppressed) return { channel: "none", reason: "Opted out (on the suppression list)" };
  if (p.kind !== "prospect") return { channel: "none", reason: "Already a customer" };
  if (p.companyStatus && p.companyStatus !== "active") return { channel: "none", reason: `Company is ${p.companyStatus}, not trading` };

  if (isCorporateSubscriber(p.legalForm) && p.companyStatus === "active" && p.websiteDomain) {
    const site = normaliseDomain(p.websiteDomain);
    const own = p.emails
      .map(normaliseEmail)
      .filter((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e))
      .filter((e) => {
        const d = emailDomain(e);
        return !CONSUMER_MAIL.has(d) && (d === site || d.endsWith(`.${site}`) || site.endsWith(`.${d}`));
      });
    const role = own.find((e) => ROLE_PREFIXES.includes(e.slice(0, e.indexOf("@"))));
    const email = role ?? own[0];
    if (email) return { channel: "email", email, reason: `Registered ${p.legalForm.toUpperCase()}, writing to its own business address` };
  }
  if (p.postalRoute) {
    const why = isCorporateSubscriber(p.legalForm) ? "Company without a business email address on its own domain" : "Not a registered company, so no cold email (PECR)";
    return { channel: "letter", reason: `${why}: letter only` };
  }
  return { channel: "none", reason: "No lawful way to contact them" };
}

/* ───────────────────────────── Sending caps ───────────────────────────── */

const WARMUP_WEEKS = [5, 10, 15, 20];

/** A new mailbox earns trust slowly: 5 a day in week one, rising by 5 a week to the cap. */
export function dailySendCap(warmupStart: Date | null, now: Date, maxPerDay: number): number {
  if (!warmupStart) return 0;
  const days = Math.floor((now.getTime() - warmupStart.getTime()) / 86_400_000);
  if (days < 0) return 0;
  return Math.min(maxPerDay, WARMUP_WEEKS[Math.floor(days / 7)] ?? maxPerDay);
}

/** Bounces over 5% of the last 7 days' sends (once there are 20) stop sending: a sign of bad addresses. */
export function bounceRateTooHigh(sent7d: number, bounced7d: number): boolean {
  return sent7d >= 20 && bounced7d / sent7d > 0.05;
}

/* ───────────────────────────── Draft checks ───────────────────────────── */

export interface DraftFacts {
  findings: Finding[];
  /** Approved claims about Livearte, prices included. */
  claims: { id: string; text: string }[];
  businessName: string | null;
  theirDomain: string | null;
  /** For a reply: what they wrote, so numbers they gave can be repeated back. */
  theirMessage?: string;
  /** For a reply: their address, which may be mentioned. */
  theirEmail?: string;
}

export interface Draft {
  subject: string | null;
  body: string;
  factsUsed: string[];
  claimsUsed: string[];
}

const BANNED: [RegExp, string][] = [
  [/\b(testimonials?|reviews?|rated|five[- ]star|5[- ]star|★|awards?|award-winning)\b/i, "mentions reviews, ratings or awards (none are approved)"],
  [/\b(guarantee[ds]?|risk[- ]free|no[- ]obligation|money[- ]back)\b/i, "makes a promise that isn't an approved claim"],
  [/\b(limited time|act now|urgent|last chance|hurry|only today|this week only|expires)\b/i, "uses pressure or urgency"],
  [/\b(discount|special offer|half price)\b|% off\b/i, "offers a discount (prices come only from the price book)"],
  [/\bfree\b/i, "offers something free"],
  [/\b(the best|cheapest|market[- ]leading|industry[- ]leading|top[- ]rated|number one|world[- ]class|unbeatable|ultimate)\b|(^|\s)#1\b/i, "uses a superlative we can't prove"],
  [/\b(as (we )?discussed|following (up on )?our (call|conversation|chat|meeting)|as promised|you (asked|requested|enquired)|thanks for (your|getting))\b/i, "pretends there was earlier contact"],
  [/^\s*(re|fwd?|fw)\s*:/i, "fakes a reply or forward"],
  [/\b(i hope this (email|letter|message) finds you well|in today's digital (age|world|landscape)|take your business to the next level|digital landscape)\b/i, "uses a stock marketing phrase"],
  [/\b(artificial intelligence|\bAI\b|chatgpt|language model)\b/i, "talks about AI"],
  [/\[[^\]]*\]|\{\{|\}\}|lorem ipsum|<[a-z/][^>]*>/i, "contains a placeholder or markup"],
];

const URLISH = /\b(?:https?:\/\/[^\s)]+|www\.[^\s)]+|[a-z0-9][a-z0-9-]*(?:\.[a-z0-9-]+)*\.(?:co\.uk|org\.uk|me\.uk|uk|com|net|org|io|biz|info|co)\b)/gi;
const EMAILISH = /[^\s@<>()]+@[^\s@<>()]+\.[a-z]{2,}/gi;
const NUMBERISH = /\d+(?:[.,]\d+)*/g;

function numbersIn(text: string): Set<string> {
  return new Set([...text.matchAll(NUMBERISH)].map((m) => m[0].replace(/,/g, "")));
}

function words(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

/**
 * Everything wrong with a draft, or an empty list. The agent's words are only sent if this is
 * empty: every number and price must come from our audit or an approved claim, the only web
 * address allowed is their own, and there are no promises, discounts, reviews or fake familiarity.
 * Text injected into a prospect's website can't get an offer, link or address past these rules.
 */
export function checkDraft(d: Draft, f: DraftFacts, o: { channel: "email" | "letter" | "reply"; step: number; extraBannedPhrases?: string[] }): string[] {
  const reply = o.channel === "reply";
  const problems: string[] = [];
  const findingKeys = new Set(f.findings.map((x) => x.key));
  const claimIds = new Set(f.claims.map((x) => x.id));
  for (const k of d.factsUsed) if (!findingKeys.has(k)) problems.push(`cites an audit fact that doesn't exist: ${k}`);
  for (const k of d.claimsUsed) if (!claimIds.has(k)) problems.push(`cites a claim that isn't approved: ${k}`);
  if (!reply && o.step === 0 && d.factsUsed.length === 0) problems.push("doesn't use anything from their own audit (not personalised)");

  const text = `${d.subject ?? ""}\n${d.body}`;
  const allowedText = [...f.findings.map((x) => x.detail), ...f.claims.map((x) => x.text), f.businessName ?? "", f.theirDomain ?? "", f.theirMessage ?? ""].join("\n");
  const allowedNumbers = numbersIn(allowedText);
  for (const n of numbersIn(text)) if (!allowedNumbers.has(n)) problems.push(`states a number that isn't in our facts: ${n}`);

  const theirs = f.theirDomain ? normaliseDomain(f.theirDomain) : null;
  const theirEmail = f.theirEmail?.toLowerCase();
  for (const m of text.matchAll(EMAILISH)) if (m[0].toLowerCase() !== theirEmail) problems.push(`contains an email address: ${m[0]}`);
  const withoutEmails = text.replace(EMAILISH, " ");
  for (const m of withoutEmails.matchAll(URLISH)) {
    if (!theirs || normaliseDomain(m[0]) !== theirs) problems.push(`contains a web address other than theirs: ${m[0]}`);
  }

  const scrubbed = text
    .replace(/\bfeel free\b/gi, "")
    .replace(/\bfree to\b/gi, "")
    .replace(/\b(all the best|best wishes|best regards|kind regards)\b/gi, "");
  // A real reply may say "Re:" and "thanks for your email": there was earlier contact.
  const rules = reply ? BANNED.filter(([, why]) => why !== "fakes a reply or forward" && why !== "pretends there was earlier contact") : BANNED;
  for (const [re, why] of rules) if (re.test(scrubbed)) problems.push(why);
  for (const phrase of o.extraBannedPhrases ?? []) {
    if (phrase && new RegExp(`\\b${phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(text)) problems.push(`uses a banned word: ${phrase}`);
  }
  if (/\b(vincent|livearte)\b[\s,.!]*$/i.test(d.body.trim())) problems.push("signs off itself (the signature is added automatically)");

  const n = words(d.body);
  const [min, max] = o.channel === "letter" ? [80, 300] : reply ? [15, 220] : o.step === 0 ? [50, 170] : [20, 110];
  if (n < min || n > max) problems.push(`is ${n} words; it should be ${min}–${max}`);
  if (o.channel !== "letter") {
    const s = (d.subject ?? "").trim();
    if (!s) problems.push("has no subject");
    else {
      if (s.length > 70) problems.push("subject is over 70 characters");
      if (/!/.test(s)) problems.push("subject has an exclamation mark");
      if (s === s.toUpperCase() && /[A-Z]{4}/.test(s)) problems.push("subject is in capitals");
    }
  }
  return [...new Set(problems)];
}

/* ───────────────────────────── Answering replies ───────────────────────────── */

/** The most answers the agent gives in one conversation before the owner takes it over. */
export const MAX_AGENT_REPLIES = 4;

const HANDOFF: [RegExp, string][] = [
  [/\b(are you (a |an )?(real|human|person|bot|robot|ai|machine)|is this (a |an )?(bot|robot|ai|automated|real person)|real person|human being|chat ?gpt|automated (email|message|reply)|written by (a |an )?(ai|bot|computer)|artificial intelligence)\b|\b(a|an) (bot|robot)\b|\bai\b/i, "asked whether they're talking to a person"],
  [/\b(solicitor|lawyer|legal action|court|sue|gdpr|data protection|ico\b|information commissioner|trading standards|harass|report you|spam)\b/i, "mentions a legal or data protection matter"],
  [/\b(complain|complaint|unacceptable|disgusting|rude|angry|furious|how dare|stop pestering|leave me alone)\b/i, "sounds unhappy or wants to complain"],
  [/\b(call me|ring me|phone me|give me a (call|ring)|my (number|mobile) is|meet (up|in person)|pop (in|round|over)|come (in|round|over)|visit (us|me|the shop)|face to face)\b/i, "wants a call or a meeting"],
  [/\b(refund|invoice|paid|payment|bank|contract|terms and conditions)\b/i, "talks about money already paid or a contract"],
];

/**
 * Whether the owner must take this conversation over instead of the agent, and why. Code decides,
 * before the model sees anything: the agent never answers "are you a person?", never handles a
 * complaint or a legal matter, and stops after a few answers so a long conversation reaches a human.
 */
export function replyHandoffReason(theirText: string, agentRepliesSoFar: number): string | null {
  if (agentRepliesSoFar >= MAX_AGENT_REPLIES) return `the agent has already answered ${agentRepliesSoFar} times`;
  for (const [re, why] of HANDOFF) if (re.test(theirText)) return why;
  return null;
}

/** The subject for a reply in the same thread. */
export function replySubject(theirSubject: string | null): string {
  const s = (theirSubject ?? "").replace(/^(\s*(re|fwd?|fw)\s*:\s*)+/i, "").trim();
  return `Re: ${s || "your website"}`.slice(0, 70);
}
