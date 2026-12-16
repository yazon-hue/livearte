import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { schema } from "@livearte/db";
import { decideApproval, listPriceBook, quotePackage, quoteTotals, quoteView, registerManualLead, ValidationError } from "@livearte/core";
import { freshDb } from "./helpers";

/**
 * M4: a customer you bring in yourself is quoted from the price book, with no AI, so the
 * first sale can happen before any customer money exists to fund the agents.
 */
let h: Awaited<ReturnType<typeof freshDb>>;
beforeAll(async () => {
  h = await freshDb();
});
afterAll(async () => {
  await h?.close();
});

const lead = (n: number, extra: Partial<Parameters<typeof registerManualLead>[1]> = {}) =>
  registerManualLead(h.db, { businessName: `Test Joinery ${n}`, contactName: "Sam Test", email: `sam${n}@joinery${n}.example`, ...extra }, "owner");
const outbox = async (kind: string) => h.db.select().from(schema.outbox).where(eq(schema.outbox.kind, kind));

describe("price book", () => {
  it("is seeded with the three published packages, 50% deposit", async () => {
    const book = await listPriceBook(h.db, { kind: "package" });
    expect(book.map((p) => [p.code, p.pricePence, p.depositBp])).toEqual([
      ["sketch", 39_500, 5000],
      ["portrait", 95_000, 5000],
      ["masterpiece", 185_000, 5000],
    ]);
  });

  it("Sketch promises a live site in about five days, in the same place on the list (owner decision, 16 Dec 2026)", async () => {
    const [sketch] = await listPriceBook(h.db, { kind: "package" });
    expect(sketch!.inclusions).toEqual(["One custom-designed page", "Contact form", "Mobile-ready layout", "Live in about five days"]);
  });

  it("Masterpiece has four revision rounds, plus a £15 domain add-on and a £29 care plan (owner decisions, 14 Dec 2026)", async () => {
    const book = await listPriceBook(h.db);
    const by = Object.fromEntries(book.map((p) => [p.code, p]));
    expect(by.masterpiece).toMatchObject({ revisionRounds: 4 });
    expect(by.masterpiece!.inclusions).toContain("Four rounds of design revisions");
    expect(by.domain).toMatchObject({ kind: "addon", pricePence: 1_500, maxPages: null });
    expect(by.care).toMatchObject({ kind: "plan", pricePence: 2_900 });
  });

  it("deposits round up to the penny, so they're never short", () => {
    expect(quoteTotals([{ kind: "one_off", unitPricePence: 95_000, quantity: 1, discountBp: 0 }], 5000)).toMatchObject({ depositPence: 47_500, balancePence: 47_500 });
    expect(quoteTotals([{ kind: "one_off", unitPricePence: 10_001, quantity: 1, discountBp: 0 }], 3333)).toMatchObject({ depositPence: 3334, balancePence: 6667 });
  });
});

describe("manual leads", () => {
  it("rejects an incomplete lead with every problem listed", async () => {
    await expect(registerManualLead(h.db, { businessName: " ", contactName: "", email: "not-an-email" }, "owner")).rejects.toSatisfy(
      (e: unknown) => e instanceof ValidationError && e.issues.length === 3,
    );
  });

  it("the same person enquiring twice is one customer", async () => {
    const a = await lead(1, { phone: "0113 496 0001" });
    const b = await registerManualLead(h.db, { businessName: "Test Joinery Ltd", contactName: "Sam", email: "SAM1@Joinery1.example" }, "owner");
    expect(b.accountId).toBe(a.accountId);
    expect(b.contactId).toBe(a.contactId);
  });
});

describe("quoting a package (M4 simulated customers)", () => {
  it("a £950 Portrait is quoted and sent on its own, with a £475 deposit", async () => {
    const { accountId } = await lead(2);
    const r = await quotePackage(h.db, { accountId, packageCode: "portrait" }, "system:sales");
    expect(r.outcome).toBe("sent");
    expect(r.totals).toMatchObject({ oneOffPence: 95_000, depositPence: 47_500 });
    expect((await outbox("email.quote")).some((o) => (o.payload as { quoteId: string }).quoteId === r.quoteId)).toBe(true);
    const view = await quoteView(h.db, r.quoteId);
    expect(view.package?.name).toBe("Portrait");
    expect(view.contact?.email).toBe("sam2@joinery2.example");
  });

  it("a £1,850 Masterpiece waits for your approval, then goes out when you approve", async () => {
    const { accountId } = await lead(3);
    const r = await quotePackage(h.db, { accountId, packageCode: "masterpiece", notes: "Wants a gallery" }, "system:sales");
    expect(r.outcome).toBe("awaiting_approval");
    const [approval] = await h.db.select().from(schema.approvalRequests).where(eq(schema.approvalRequests.engagementId, r.engagementId));
    expect(approval!.pack).toMatchObject({ package: { code: "masterpiece" }, totals: { depositPence: 92_500 }, notes: "Wants a gallery" });
    expect((await outbox("notify.owner")).length).toBeGreaterThan(0);
    const { sentQuoteIds } = await decideApproval(h.db, approval!.id, { approve: true });
    expect(sentQuoteIds).toEqual([r.quoteId]);
  });

  it("splitting work into two packages for one customer still hits the £1,000 gate", async () => {
    const { accountId } = await lead(4);
    expect((await quotePackage(h.db, { accountId, packageCode: "portrait" }, "system:sales")).outcome).toBe("sent");
    const second = await quotePackage(h.db, { accountId, packageCode: "sketch" }, "system:sales"); // £950 + £395
    expect(second.outcome).toBe("awaiting_approval");
  });

  it("adds the £15 domain to a package quote when we're registering one for them", async () => {
    const { accountId } = await lead(6);
    const r = await quotePackage(h.db, { accountId, packageCode: "portrait", withDomain: true }, "system:sales");
    expect(r.outcome).toBe("sent");
    expect(r.totals).toMatchObject({ oneOffPence: 96_500, depositPence: 48_250 });
    const view = await quoteView(h.db, r.quoteId);
    expect(view.lines.map((l) => l.unitPricePence).sort()).toEqual([1_500, 95_000]);
    // An add-on or plan can't be quoted as if it were a website package.
    await expect(quotePackage(h.db, { accountId, packageCode: "domain" }, "system:sales")).rejects.toBeInstanceOf(ValidationError);
  });

  it("refuses packages that aren't in the price book, and uses no AI at all", async () => {
    const { accountId } = await lead(5);
    await expect(quotePackage(h.db, { accountId, packageCode: "platinum" }, "system:sales")).rejects.toBeInstanceOf(ValidationError);
    expect(await h.db.select().from(schema.agentRuns)).toHaveLength(0);
  });
});
