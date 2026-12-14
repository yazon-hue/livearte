import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, evaluateCommit, type ApprovalRecord } from "./gate";
import { committedValuePence, lineValuePence, LIVE_QUOTE_STATUSES, type QuoteStatus, type ValueLine, type ValueQuote } from "./value";
import { AUTONOMY, autonomyOf } from "./autonomy";
import { costMillipence, evaluateBudget, fundedAiCapPence, projectAiCapPence } from "./budget";
import { evaluateDomainPurchase } from "./spend";
import {
  emailDomain,
  isCorporateSubscriber,
  normaliseCompanyNumber,
  normaliseDomain,
  normaliseEmail,
  normalisePhoneUk,
} from "./normalise";

const S = DEFAULT_SETTINGS;
const line = (pence: number, extra: Partial<ValueLine> = {}): ValueLine => ({ kind: "one_off", unitPricePence: pence, quantity: 1, discountBp: 0, ...extra });
const quote = (status: QuoteStatus, ...lines: ValueLine[]): ValueQuote => ({ status, lines });

describe("engagement value", () => {
  it("counts monthly lines as twelve months", () => {
    expect(lineValuePence(line(5_000, { kind: "monthly" }))).toBe(60_000);
  });

  it("applies quantity and discount", () => {
    expect(lineValuePence(line(10_000, { quantity: 3, discountBp: 1_000 }))).toBe(27_000);
  });

  it("ignores dead quotes but counts drafts", () => {
    const v = committedValuePence([quote("draft", line(30_000)), quote("withdrawn", line(99_999)), quote("superseded", line(99_999)), quote("sent", line(20_000))]);
    expect(v).toBe(50_000);
  });
});

describe("£1,000 gate: examples from the spec", () => {
  it("£800 project proceeds autonomously", () => {
    expect(evaluateCommit([quote("draft", line(80_000))], [], S)).toEqual({ allowed: true, valuePence: 80_000, coveredBy: "threshold" });
  });

  it("exactly £1,000 proceeds (the rule is 'above £1,000')", () => {
    expect(evaluateCommit([quote("draft", line(100_000))], [], S).allowed).toBe(true);
  });

  it("£1,500 project needs approval", () => {
    const d = evaluateCommit([quote("draft", line(150_000))], [], S);
    expect(d.allowed).toBe(false);
    if (!d.allowed) expect(d.reasons[0]).toContain("over the £1000.00 threshold");
  });

  it("splitting £1,200 into two £600 quotes still needs approval", () => {
    expect(evaluateCommit([quote("sent", line(60_000)), quote("draft", line(60_000))], [], S).allowed).toBe(false);
  });

  it("£700 site + £50/month maintenance (= £1,300) needs approval", () => {
    expect(evaluateCommit([quote("draft", line(70_000), line(5_000, { kind: "monthly" }))], [], S).allowed).toBe(false);
  });

  it("an approval covers the engagement up to its approved value only", () => {
    const approved: ApprovalRecord[] = [{ status: "approved", approvedValuePence: 150_000 }];
    expect(evaluateCommit([quote("draft", line(150_000))], approved, S)).toMatchObject({ allowed: true, coveredBy: "approval" });
    expect(evaluateCommit([quote("sent", line(150_000)), quote("draft", line(10_000))], approved, S).allowed).toBe(false);
  });

  it("pending, rejected and expired approvals cover nothing", () => {
    for (const status of ["pending", "rejected", "expired"] as const) {
      expect(evaluateCommit([quote("draft", line(150_000))], [{ status, approvedValuePence: 999_999 }], S).allowed).toBe(false);
    }
    expect(evaluateCommit([quote("draft", line(150_000))], [{ status: "approved", approvedValuePence: null }], S).allowed).toBe(false);
  });

  it("a discount deeper than the floor needs approval even on a small job", () => {
    const d = evaluateCommit([quote("draft", line(50_000, { discountBp: 2_500 }))], [], S);
    expect(d.allowed).toBe(false);
    if (!d.allowed) expect(d.reasons.join()).toContain("floor");
    expect(evaluateCommit([quote("withdrawn", line(50_000, { discountBp: 2_500 }))], [], S).allowed).toBe(true);
    expect(evaluateCommit([quote("draft", line(50_000, { discountBp: 2_500 }))], [{ status: "approved", approvedValuePence: 50_000 }], S).allowed).toBe(true);
  });
});

/* Property tests: the gate can't be beaten by any way of slicing the work. */
const lineArb = fc.record({
  kind: fc.constantFrom<"one_off" | "monthly">("one_off", "monthly"),
  unitPricePence: fc.integer({ min: 0, max: 200_000 }),
  quantity: fc.integer({ min: 1, max: 5 }),
  discountBp: fc.integer({ min: 0, max: S.discountFloorBp }),
});
const liveStatusArb = fc.constantFrom(...LIVE_QUOTE_STATUSES);
const quoteArb = fc.record({ status: liveStatusArb, lines: fc.array(lineArb, { minLength: 1, maxLength: 4 }) });

describe("£1,000 gate: properties", () => {
  it("allowed without approval ⇔ total live value ≤ threshold", () => {
    fc.assert(
      fc.property(fc.array(quoteArb, { minLength: 1, maxLength: 6 }), (quotes) => {
        const total = quotes.flatMap((q) => q.lines).reduce((s, l) => s + lineValuePence(l), 0);
        expect(evaluateCommit(quotes, [], S).allowed).toBe(total <= S.approvalThresholdPence);
      }),
    );
  });

  it("splitting any set of lines across any number of quotes never changes the decision", () => {
    fc.assert(
      fc.property(fc.array(lineArb, { minLength: 1, maxLength: 10 }), fc.integer({ min: 1, max: 10 }), (lines, parts) => {
        const one = evaluateCommit([{ status: "draft", lines }], [], S);
        const split: ValueQuote[] = Array.from({ length: parts }, () => ({ status: "draft" as const, lines: [] as ValueLine[] }));
        lines.forEach((l, i) => split[i % parts]!.lines.push(l));
        expect(evaluateCommit(split.filter((q) => q.lines.length), [], S).allowed).toBe(one.allowed);
      }),
    );
  });

  it("adding work never turns a refusal into an approval", () => {
    fc.assert(
      fc.property(fc.array(quoteArb, { minLength: 1, maxLength: 4 }), quoteArb, (quotes, extra) => {
        if (!evaluateCommit(quotes, [], S).allowed) expect(evaluateCommit([...quotes, extra], [], S).allowed).toBe(false);
      }),
    );
  });
});

describe("autonomy table", () => {
  it("refunds, spending and contracts are owner-only", () => {
    for (const a of ["issue_refund", "spend_money", "sign_contract", "issue_credit_note", "cancel_paid_invoice"] as const) {
      expect(autonomyOf(a)).toBe("owner_only");
    }
    expect(autonomyOf("send_quote")).toBe("gated");
    expect(Object.keys(AUTONOMY).length).toBeGreaterThan(5);
  });
});

describe("AI cost and budget", () => {
  it("prices Opus 5.5 usage in millipence", () => {
    // 1M in ($4) + 100k out ($2) = $6 → £4.62 at 0.77 → 462 pence → 462,000 millipence
    expect(costMillipence("claude-opus-5-5", { inputTokens: 1_000_000, outputTokens: 100_000 }, 0.77)).toBe(462_000);
  });

  it("includes cache and session runtime", () => {
    const c = costMillipence("claude-haiku-5-5", { inputTokens: 0, outputTokens: 0, cacheReadTokens: 1_000_000, cacheWriteTokens: 1_000_000, runtimeSeconds: 3600 }, 1);
    expect(c).toBe(Math.ceil((0.01 + 0.125 + 0.08) * 100 * 1000));
  });

  it("refuses unknown models rather than guessing a price", () => {
    expect(() => costMillipence("mystery-model", { inputTokens: 1, outputTokens: 1 }, 1)).toThrow(/No price/);
  });

  const base = {
    agentSpentTodayMillipence: 0,
    agentDailyCapPence: 500,
    globalSpentMonthMillipence: 0,
    globalMonthlyCapPence: 30_000,
    allTimeSpentMillipence: 0,
    fundedCapPence: 10_000,
  };

  it("stops at the agent's daily cap, then at the global monthly cap", () => {
    expect(evaluateBudget(base)).toEqual({ ok: true });
    expect(evaluateBudget({ ...base, agentSpentTodayMillipence: 500_000 })).toMatchObject({ ok: false, scope: "agent_daily" });
    expect(evaluateBudget({ ...base, globalSpentMonthMillipence: 30_000_000 })).toMatchObject({ ok: false, scope: "global_monthly" });
  });

  it("with no customer money in, nothing may be spent (agents sell first)", () => {
    expect(fundedAiCapPence(0, DEFAULT_SETTINGS.aiRevenueShareBp, DEFAULT_SETTINGS.aiSeedPence)).toBe(0);
    expect(evaluateBudget({ ...base, fundedCapPence: 0 })).toMatchObject({ ok: false, scope: "revenue_funded", capPence: 0 });
  });

  it("AI spend ever stays within a share of cleared revenue, plus any owner seed", () => {
    expect(fundedAiCapPence(47_500, 1_500, 0)).toBe(7_125); // 15% of a £475 deposit
    expect(fundedAiCapPence(47_500, 1_500, 1_000)).toBe(8_125);
    expect(fundedAiCapPence(-5, 1_500, -5)).toBe(0); // refunds or bad settings never create budget
    expect(evaluateBudget({ ...base, fundedCapPence: 7_125, allTimeSpentMillipence: 7_124_000 })).toEqual({ ok: true });
    expect(evaluateBudget({ ...base, fundedCapPence: 7_125, allTimeSpentMillipence: 7_125_000 })).toMatchObject({ ok: false, scope: "revenue_funded" });
  });

  it("a project spends only its own allowance: a share of what that customer paid, up to a ceiling", () => {
    expect(projectAiCapPence(47_500, 1_000, 5_000)).toBe(4_750);
    expect(projectAiCapPence(200_000, 1_000, 5_000)).toBe(5_000);
    expect(projectAiCapPence(0, 1_000, 5_000)).toBe(0);
    expect(evaluateBudget({ ...base, project: { spentMillipence: 4_749_000, capPence: 4_750 } })).toEqual({ ok: true });
    expect(evaluateBudget({ ...base, project: { spentMillipence: 4_750_000, capPence: 4_750 } })).toMatchObject({ ok: false, scope: "project" });
  });
});

describe("normalisation (dedupe and suppression keys)", () => {
  it("domains", () => {
    expect(normaliseDomain("https://WWW.Example.co.uk:443/contact?x=1")).toBe("example.co.uk");
    expect(normaliseDomain("example.com.")).toBe("example.com");
  });

  it("emails", () => {
    expect(normaliseEmail("  Bob@Example.COM ")).toBe("bob@example.com");
    expect(emailDomain("bob@www.example.com")).toBe("example.com");
    expect(emailDomain("not-an-email")).toBe("");
  });

  it("UK phone numbers to E.164", () => {
    expect(normalisePhoneUk("01632 960 123")).toBe("+441632960123");
    expect(normalisePhoneUk("+44 (0)1632 960123")).toBe("+441632960123");
    expect(normalisePhoneUk("0044 1632 960123")).toBe("+441632960123");
    expect(normalisePhoneUk("441632960123")).toBe("+441632960123");
    expect(normalisePhoneUk("+1 415 555 0100")).toBe("+14155550100");
    expect(normalisePhoneUk("+12")).toBeNull();
    expect(normalisePhoneUk("123")).toBeNull();
  });

  it("company numbers", () => {
    expect(normaliseCompanyNumber(" 1234567 ")).toBe("01234567");
    expect(normaliseCompanyNumber("sc123456")).toBe("SC123456");
  });

  it("PECR: only corporate subscribers may get cold email", () => {
    expect(isCorporateSubscriber("ltd")).toBe(true);
    expect(isCorporateSubscriber("llp")).toBe(true);
    expect(isCorporateSubscriber("plc")).toBe(true);
    expect(isCorporateSubscriber("sole_trader")).toBe(false);
    expect(isCorporateSubscriber("partnership")).toBe(false);
    expect(isCorporateSubscriber("unknown")).toBe(false);
  });
});

describe("evaluateDomainPurchase", () => {
  const base = { paidPence: 1_500, paymentCleared: true, costUsdCents: 973, gbpPerUsd: 0.77, alreadyBought: false };
  it("allows a paid-for domain that costs no more than the customer paid", () => {
    expect(evaluateDomainPurchase(base)).toEqual({ allowed: true, costPence: 750 });
  });
  it("refuses anything not paid for, not cleared, bought twice, unpriced or dearer than paid", () => {
    expect(evaluateDomainPurchase({ ...base, paidPence: 0 }).allowed).toBe(false);
    expect(evaluateDomainPurchase({ ...base, paymentCleared: false }).allowed).toBe(false);
    expect(evaluateDomainPurchase({ ...base, alreadyBought: true }).allowed).toBe(false);
    expect(evaluateDomainPurchase({ ...base, costUsdCents: null }).allowed).toBe(false);
    expect(evaluateDomainPurchase({ ...base, costUsdCents: 1_949 })).toMatchObject({ allowed: false });
    expect(evaluateDomainPurchase({ ...base, costUsdCents: 1_948 })).toMatchObject({ allowed: true, costPence: 1_500 });
  });
});
