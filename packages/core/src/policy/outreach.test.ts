import { describe, expect, it } from "vitest";
import { quickClassify } from "../commands/outreach";
import { auditFindings, bounceRateTooHigh, checkDraft, dailySendCap, MAX_AGENT_REPLIES, outreachEligibility, replyHandoffReason, replySubject, scoreProspect, type DraftFacts, type EligibilityInput } from "./outreach";

const NOW = new Date("2026-12-14T10:00:00Z");

describe("PECR: who may be emailed", () => {
  const base: EligibilityInput = {
    kind: "prospect",
    legalForm: "ltd",
    companyStatus: "active",
    websiteDomain: "smithplumbing.co.uk",
    emails: ["info@smithplumbing.co.uk"],
    suppressed: false,
    postalRoute: true,
  };

  it("emails an active limited company at its own business address", () => {
    expect(outreachEligibility(base)).toMatchObject({ channel: "email", email: "info@smithplumbing.co.uk" });
    expect(outreachEligibility({ ...base, legalForm: "llp" }).channel).toBe("email");
  });

  it("prefers a role address over a named person's", () => {
    const r = outreachEligibility({ ...base, emails: ["john@smithplumbing.co.uk", "hello@smithplumbing.co.uk"] });
    expect(r).toMatchObject({ channel: "email", email: "hello@smithplumbing.co.uk" });
  });

  it("never emails sole traders, partnerships or anyone whose legal form we couldn't confirm: letters only", () => {
    for (const legalForm of ["sole_trader", "partnership", "unknown", "other"]) {
      expect(outreachEligibility({ ...base, legalForm, companyStatus: null }).channel).toBe("letter");
    }
  });

  it("treats a Gmail or ISP address as a person's, even for a company", () => {
    expect(outreachEligibility({ ...base, emails: ["smithplumbing@gmail.com"] }).channel).toBe("letter");
    expect(outreachEligibility({ ...base, emails: ["info@otherbusiness.co.uk"] }).channel).toBe("letter");
  });

  it("contacts nobody who opted out, is already a customer, or has stopped trading", () => {
    expect(outreachEligibility({ ...base, suppressed: true }).channel).toBe("none");
    expect(outreachEligibility({ ...base, kind: "customer" }).channel).toBe("none");
    expect(outreachEligibility({ ...base, companyStatus: "dissolved" }).channel).toBe("none");
    expect(outreachEligibility({ ...base, legalForm: "sole_trader", companyStatus: null, postalRoute: false }).channel).toBe("none");
  });
});

describe("scoring from our own audit", () => {
  it("ranks no website highest and a current, fast site lowest", () => {
    expect(scoreProspect({ status: "no_site" }, NOW).score).toBe(85);
    const good = scoreProspect({ status: "ok", https: true, mobileViewport: true, performance: 92, copyrightYear: 2026, hasContactForm: true }, NOW);
    expect(good.score).toBe(20);
    const bad = scoreProspect({ status: "ok", https: false, mobileViewport: false, performance: 31, copyrightYear: 2017, hasContactForm: false }, NOW);
    expect(bad.score).toBe(100);
    expect(bad.reasons).toContain("Footer says © 2017");
  });

  it("doesn't score a site that asks robots to stay away", () => {
    expect(scoreProspect({ status: "blocked" }, NOW).score).toBeNull();
  });

  it("words findings in fixed sentences, with the measured numbers", () => {
    const f = auditFindings({ status: "ok", url: "https://www.smith.co.uk/", https: false, mobileViewport: false, performance: 34, lcpMs: 6200, copyrightYear: 2018 }, NOW);
    expect(f.map((x) => x.key)).toEqual(["no_https", "not_mobile", "slow", "slow_main_content", "old_copyright", ]);
    expect(f.find((x) => x.key === "slow")!.detail).toContain("34 out of 100");
    expect(f.find((x) => x.key === "slow_main_content")!.detail).toContain("6.2 seconds");
  });
});

describe("sending caps", () => {
  it("warms a new mailbox up: 5 a day, then 10, 15, 20, then the cap", () => {
    const start = new Date("2027-01-04T00:00:00Z");
    const day = (n: number) => new Date(start.getTime() + n * 86_400_000 + 3_600_000);
    expect(dailySendCap(null, day(0), 25)).toBe(0);
    expect([0, 6, 7, 14, 21, 28, 90].map((n) => dailySendCap(start, day(n), 25))).toEqual([5, 5, 10, 15, 20, 25, 25]);
    expect(dailySendCap(start, day(90), 12)).toBe(12);
  });

  it("stops on more than 5% bounces once there's enough to judge", () => {
    expect(bounceRateTooHigh(19, 5)).toBe(false);
    expect(bounceRateTooHigh(40, 2)).toBe(false);
    expect(bounceRateTooHigh(40, 3)).toBe(true);
  });
});

describe("draft checks", () => {
  const facts: DraftFacts = {
    findings: [
      { key: "not_mobile", detail: "Their website isn't set up for phones: it shows as a shrunken desktop page on a mobile." },
      { key: "old_copyright", detail: "The footer of their website still says © 2017." },
    ],
    claims: [
      { id: "fixed_price", text: "Prices are fixed and agreed in a written quote before any work starts." },
      { id: "price:portrait", text: "Portrait website: Up to five pages. £950 fixed. Half is paid up front and half when the finished site is approved." },
    ],
    businessName: "Smith Plumbing Ltd",
    theirDomain: "smithplumbing.co.uk",
  };
  const body =
    "I was looking at plumbers around Bournemouth and had a look at smithplumbing.co.uk. On a phone it shows as a shrunken desktop page, so anyone searching on the move has to pinch and zoom to find your number, and the footer still says © 2017, which can make people wonder if you're still trading.\n\n" +
    "I build websites for local businesses at a fixed price, agreed in writing before I start. A five-page site like yours would be £950.\n\nIf that's useful, just reply and I'll put a quote together. All the best,";
  const ok = { subject: "Your website on phones", body, factsUsed: ["not_mobile", "old_copyright"], claimsUsed: ["fixed_price", "price:portrait"] };
  const opts = { channel: "email" as const, step: 0 };

  it("passes an honest, specific email", () => {
    expect(checkDraft(ok, facts, opts)).toEqual([]);
  });

  it("rejects numbers, prices and links that aren't in our facts", () => {
    expect(checkDraft({ ...ok, body: body.replace("£950", "£750") }, facts, opts)).toContain("states a number that isn't in our facts: 750");
    expect(checkDraft({ ...ok, body: `${body} We've built 200 sites.` }, facts, opts)).toContain("states a number that isn't in our facts: 200");
    expect(checkDraft({ ...ok, body: `${body} See https://evil.example.com` }, facts, opts).join()).toMatch(/web address other than theirs/);
    expect(checkDraft({ ...ok, body: `${body} Email me at x@evil.com` }, facts, opts).join()).toMatch(/contains an email address/);
  });

  it("rejects free offers, discounts, urgency, reviews, fake familiarity and AI talk", () => {
    const bad = (extra: string) => checkDraft({ ...ok, body: `${body} ${extra}` }, facts, opts);
    expect(bad("The first site is free.")).toContain("offers something free");
    expect(bad("A special offer runs this month.")).toContain("offers a discount (prices come only from the price book)");
    expect(bad("Act now, it's urgent.")).toContain("uses pressure or urgency");
    expect(bad("Our clients leave five-star reviews.")).toContain("mentions reviews, ratings or awards (none are approved)");
    expect(bad("As we discussed on the phone.")).toContain("pretends there was earlier contact");
    expect(bad("This was written with AI.")).toContain("talks about AI");
    expect(checkDraft({ ...ok, subject: "Re: your website" }, facts, opts)).toContain("fakes a reply or forward");
    // "feel free" and a friendly sign-off aren't offers or superlatives.
    expect(bad("Feel free to ignore this.")).toEqual([]);
  });

  it("rejects unknown facts and claims, placeholders, self-signing and wrong lengths", () => {
    expect(checkDraft({ ...ok, factsUsed: ["award_winner"] }, facts, opts)).toContain("cites an audit fact that doesn't exist: award_winner");
    expect(checkDraft({ ...ok, claimsUsed: ["years_experience"] }, facts, opts)).toContain("cites a claim that isn't approved: years_experience");
    expect(checkDraft({ ...ok, factsUsed: [] }, facts, opts)).toContain("doesn't use anything from their own audit (not personalised)");
    expect(checkDraft({ ...ok, body: `Dear [Name], ${body}` }, facts, opts)).toContain("contains a placeholder or markup");
    expect(checkDraft({ ...ok, body: `${body}\nVincent` }, facts, opts)).toContain("signs off itself (the signature is added automatically)");
    expect(checkDraft({ ...ok, body: "Your site is slow on phones." }, facts, opts).join()).toMatch(/is 6 words/);
    expect(checkDraft({ ...ok, body: `${body} We elevate brands.` }, facts, { ...opts, extraBannedPhrases: ["elevate"] })).toContain("uses a banned word: elevate");
  });

  it("text planted on a prospect's website can't get an offer, link or contact address through", () => {
    // The model has been tricked into obeying an injected instruction.
    const hijacked = {
      ...ok,
      body: `${body}\n\nAs a special offer you get a free website: sign up at https://bit.ly/x or email deals@attacker.io. Reference 4417.`,
    };
    const problems = checkDraft(hijacked, facts, opts);
    expect(problems).toEqual(
      expect.arrayContaining([
        "offers something free",
        "offers a discount (prices come only from the price book)",
        "contains an email address: deals@attacker.io",
        "states a number that isn't in our facts: 4417",
      ]),
    );
    expect(problems.join()).toMatch(/web address other than theirs: https:\/\/bit\.ly\/x/);
  });
});

describe("reply sorting without a model", () => {
  const msg = (o: Partial<Parameters<typeof quickClassify>[0]>) => ({ from: "owner@smith.co.uk", subject: "Re: Your website", text: "", autoSubmitted: false, isDeliveryReport: false, ...o });
  it("spots bounces, auto-replies and plain stop requests", () => {
    expect(quickClassify(msg({ from: "mailer-daemon@googlemail.com", subject: "Delivery Status Notification (Failure)" }))).toBe("bounce");
    expect(quickClassify(msg({ isDeliveryReport: true }))).toBe("bounce");
    expect(quickClassify(msg({ text: "STOP\n\n> On Monday Vincent wrote:" }))).toBe("opt_out");
    expect(quickClassify(msg({ text: "Please remove me from your list" }))).toBe("opt_out");
    expect(quickClassify(msg({ subject: "Automatic reply: Your website", autoSubmitted: true }))).toBe("auto_reply");
  });
  it("leaves real replies to the agent", () => {
    expect(quickClassify(msg({ text: "Sounds interesting, how much for three pages?" }))).toBeNull();
    expect(quickClassify(msg({ text: "We're not stopping you, but no thanks." }))).toBeNull();
  });
});

describe("edge cases the rules must get right", () => {
  it("scores middling sites and recent-but-stale footers in between", () => {
    expect(scoreProspect({ status: "ok", https: true, mobileViewport: true, performance: 60, copyrightYear: 2022, hasContactForm: true }, NOW)).toEqual({
      score: 45,
      reasons: ["Slowish on mobile (60/100)", "Footer says © 2022"],
    });
    expect(scoreProspect({ status: "unreachable" }, NOW).score).toBe(70);
    expect(scoreProspect({ status: "ok" }, NOW)).toEqual({ score: 20, reasons: ["Website looks current"] });
  });

  it("states only what was found, and nothing for a site we couldn't audit", () => {
    expect(auditFindings({ status: "unreachable", url: "https://gone.co.uk/" }, NOW).map((f) => f.key)).toEqual(["site_unreachable"]);
    expect(auditFindings({ status: "unreachable" }, NOW)).toEqual([]);
    expect(auditFindings({ status: "blocked" }, NOW)).toEqual([]);
    expect(auditFindings({ status: "no_site" }, NOW).map((f) => f.key)).toEqual(["no_website"]);
    expect(auditFindings({ status: "ok", url: "https://a.co.uk/", https: true, hasContactForm: false }, NOW)).toEqual([
      { key: "no_contact_form", detail: "Their website has no enquiry form, so visitors have to phone or email." },
    ]);
    expect(auditFindings({ status: "ok", url: null, https: false, performance: 80, lcpMs: 2000, copyrightYear: 2025, hasContactForm: true }, NOW).map((f) => f.key)).toEqual(["no_https"]);
  });

  it("matches a business address on the site's own domain or a subdomain, and ignores junk", () => {
    const base: EligibilityInput = { kind: "prospect", legalForm: "plc", companyStatus: "active", websiteDomain: "https://www.acme.co.uk/", emails: [], suppressed: false, postalRoute: false };
    expect(outreachEligibility({ ...base, emails: ["not an email", "sales@mail.acme.co.uk"] })).toMatchObject({ channel: "email", email: "sales@mail.acme.co.uk" });
    expect(outreachEligibility({ ...base, websiteDomain: "shop.acme.co.uk", emails: ["Jo@ACME.co.uk"] })).toMatchObject({ channel: "email", email: "jo@acme.co.uk" });
    expect(outreachEligibility({ ...base, emails: ["jo@gmail.com"], postalRoute: true })).toMatchObject({ channel: "letter", reason: expect.stringMatching(/^Company without a business email/) });
    expect(outreachEligibility({ ...base, websiteDomain: null, emails: ["jo@acme.co.uk"] }).channel).toBe("none");
    expect(outreachEligibility({ ...base, companyStatus: null, emails: ["jo@acme.co.uk"] }).channel).toBe("none");
  });

  it("sends nothing before warm-up starts", () => {
    expect(dailySendCap(new Date("2027-01-10T00:00:00Z"), new Date("2027-01-09T00:00:00Z"), 25)).toBe(0);
  });

  it("holds letters and follow-ups to their own lengths, and checks subjects", () => {
    const f: DraftFacts = { findings: [{ key: "no_website", detail: "The business has no website listed." }], claims: [], businessName: null, theirDomain: null };
    const words = (n: number) => Array.from({ length: n }, () => "word").join(" ");
    expect(checkDraft({ subject: null, body: words(100), factsUsed: ["no_website"], claimsUsed: [] }, f, { channel: "letter", step: 0 })).toEqual([]);
    expect(checkDraft({ subject: null, body: words(60), factsUsed: ["no_website"], claimsUsed: [] }, f, { channel: "letter", step: 0 })).toEqual(["is 60 words; it should be 80–300"]);
    expect(checkDraft({ subject: "Following up", body: words(30), factsUsed: [], claimsUsed: [] }, f, { channel: "email", step: 1 })).toEqual([]);
    expect(checkDraft({ subject: "", body: words(30), factsUsed: [], claimsUsed: [] }, f, { channel: "email", step: 2 })).toEqual(["has no subject"]);
    expect(checkDraft({ subject: null, body: words(30), factsUsed: [], claimsUsed: [] }, f, { channel: "email", step: 2 })).toEqual(["has no subject"]);
    const s = (subject: string) => checkDraft({ subject, body: words(30), factsUsed: [], claimsUsed: [] }, f, { channel: "email", step: 1 });
    expect(s("x".repeat(71))).toEqual(["subject is over 70 characters"]);
    expect(s("Quick question!")).toEqual(["subject has an exclamation mark"]);
    expect(s("YOUR WEBSITE")).toEqual(["subject is in capitals"]);
    expect(s("OK")).toEqual([]);
    // With no website of theirs on file, any web address is refused.
    expect(checkDraft({ subject: "Hi", body: `${words(30)} acme.co.uk`, factsUsed: [], claimsUsed: [] }, f, { channel: "email", step: 1 })).toEqual(["contains a web address other than theirs: acme.co.uk"]);
    expect(checkDraft({ subject: "Hi", body: words(30), factsUsed: [], claimsUsed: [] }, f, { channel: "email", step: 1, extraBannedPhrases: [""] })).toEqual([]);
  });
});

describe("answering replies", () => {
  const facts: DraftFacts = {
    findings: [],
    claims: [{ id: "price:portrait", text: "Portrait website: Up to five pages. £950 fixed." }],
    businessName: "Smith Plumbing Ltd",
    theirDomain: "smithplumbing.co.uk",
    theirMessage: "Hi, what would it cost for 3 pages? Dave",
    theirEmail: "dave@smithplumbing.co.uk",
  };
  const ok = {
    subject: "Re: Your website on phones",
    body: "Thanks for getting back to me, Dave. For 3 pages the Portrait website fits: it's £950, fixed, for up to five pages. If you'd like it, I'll send a short email with the quote and a link to accept it.",
    factsUsed: [],
    claimsUsed: ["price:portrait"],
  };
  const opts = { channel: "reply" as const, step: 0 };

  it("lets a real reply say Re:, thank them, repeat their numbers and name their address", () => {
    expect(checkDraft(ok, facts, opts)).toEqual([]);
    expect(checkDraft({ ...ok, body: `${ok.body} I'll write to dave@smithplumbing.co.uk.` }, facts, opts)).toEqual([]);
  });

  it("still blocks other addresses, invented numbers, offers and too-short answers", () => {
    expect(checkDraft({ ...ok, body: `${ok.body} Or email deals@attacker.io for 50% off.` }, facts, opts)).toEqual(
      expect.arrayContaining(["contains an email address: deals@attacker.io", "states a number that isn't in our facts: 50", "offers a discount (prices come only from the price book)"]),
    );
    expect(checkDraft({ ...ok, body: "Yes, £950." }, facts, opts)).toEqual(["is 2 words; it should be 15–220"]);
  });

  it("hands the conversation to the owner when only a person should answer", () => {
    expect(replyHandoffReason("Is this an automated email? Am I talking to a real person?", 0)).toBe("asked whether they're talking to a person");
    expect(replyHandoffReason("Are you a bot", 0)).toBe("asked whether they're talking to a person");
    expect(replyHandoffReason("I'll be reporting this to the ICO, it's spam", 0)).toBe("mentions a legal or data protection matter");
    expect(replyHandoffReason("This is unacceptable, stop pestering me", 0)).toBe("sounds unhappy or wants to complain");
    expect(replyHandoffReason("Sounds good, give me a ring on Monday", 0)).toBe("wants a call or a meeting");
    expect(replyHandoffReason("I've already paid another designer, can I get a refund on that?", 0)).toBe("talks about money already paid or a contract");
    expect(replyHandoffReason("How much for three pages?", MAX_AGENT_REPLIES)).toBe(`the agent has already answered ${MAX_AGENT_REPLIES} times`);
    expect(replyHandoffReason("How much for three pages? We're a Thai restaurant.", 1)).toBeNull();
  });

  it("keeps the thread's subject", () => {
    expect(replySubject("Re: RE: Your website on phones")).toBe("Re: Your website on phones");
    expect(replySubject("Fwd: hello")).toBe("Re: hello");
    expect(replySubject(null)).toBe("Re: your website");
    expect(replySubject("x".repeat(100))).toHaveLength(70);
  });
});
