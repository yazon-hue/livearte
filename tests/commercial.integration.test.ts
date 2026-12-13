import fc from "fast-check";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { schema } from "@livearte/db";
import {
  acceptQuote,
  committedValuePence,
  createProject,
  createQuote,
  decideApproval,
  evaluateEngagement,
  expireApprovals,
  getOrCreateEngagement,
  loadEngagementQuotes,
  PolicyError,
  recordPayment,
  requestSendQuote,
  transitionProject,
  upsertAccount,
} from "@livearte/core";
import { expectGuard, freshDb } from "./helpers";

let h: Awaited<ReturnType<typeof freshDb>>;
beforeAll(async () => {
  h = await freshDb();
});
afterAll(async () => {
  await h?.close();
});

let n = 0;
async function newEngagement() {
  n++;
  const { account } = await upsertAccount(h.db, { name: `Test Co ${n}`, domain: `test${n}.example`, legalForm: "ltd" }, "test");
  return getOrCreateEngagement(h.db, account.id, "agent:sales");
}
const outbox = (key: string) => h.db.select().from(schema.outbox).where(eq(schema.outbox.idempotencyKey, key));
const quoteStatus = async (id: string) => (await h.db.select().from(schema.quotes).where(eq(schema.quotes.id, id)))[0]!.status;

describe("Phase 9 scenario 6: an £800 project proceeds autonomously", () => {
  it("sends the quote, takes the deposit and starts building with no owner involvement", async () => {
    const e = await newEngagement();
    const q = await createQuote(h.db, { engagementId: e, lines: [{ description: "5-page website", unitPricePence: 80_000 }] }, "agent:sales");
    expect(await requestSendQuote(h.db, q, "agent:sales")).toEqual({ outcome: "sent" });
    expect(await outbox(`quote-sent:${q}`)).toHaveLength(1);

    await acceptQuote(h.db, q, "webhook:portal");
    await recordPayment(h.db, { engagementId: e, kind: "deposit", amountPence: 40_000, status: "succeeded", providerRef: `pi_${e}` }, "webhook:stripe");
    const [eng] = await h.db.select().from(schema.engagements).where(eq(schema.engagements.id, e));
    expect(eng!.status).toBe("won");

    const p = await createProject(h.db, e, "agent:crm");
    await transitionProject(h.db, p, "brief", "agent:strategist");
    expect(await transitionProject(h.db, p, "building", "agent:builder")).toBe("building");
  });
});

describe("Phase 9 scenario 7: a £1,500 project triggers owner approval", () => {
  it("holds the quote, asks the owner, and sends only after approval", async () => {
    const e = await newEngagement();
    const q = await createQuote(h.db, { engagementId: e, lines: [{ description: "E-commerce site", unitPricePence: 150_000 }] }, "agent:sales");
    const r = await requestSendQuote(h.db, q, "agent:sales", { why: "Strong lead" });
    expect(r.outcome).toBe("awaiting_approval");
    expect(await quoteStatus(q)).toBe("awaiting_approval");
    expect(await outbox(`quote-sent:${q}`)).toHaveLength(0);
    if (r.outcome !== "awaiting_approval") return;
    expect(await outbox(`approval-requested:${r.approvalId}`)).toHaveLength(1);

    // Asking again doesn't create a second request.
    expect(await requestSendQuote(h.db, q, "agent:sales")).toMatchObject({ outcome: "awaiting_approval", approvalId: r.approvalId });
    const approvals = await h.db.select().from(schema.approvalRequests).where(eq(schema.approvalRequests.engagementId, e));
    expect(approvals).toHaveLength(1);

    const { sentQuoteIds } = await decideApproval(h.db, r.approvalId, { approve: true, note: "Go" });
    expect(sentQuoteIds).toEqual([q]);
    expect(await quoteStatus(q)).toBe("sent");
    expect(await outbox(`quote-sent:${q}`)).toHaveLength(1);
  });

  it("rejection closes the held quote", async () => {
    const e = await newEngagement();
    const q = await createQuote(h.db, { engagementId: e, lines: [{ description: "Big job", unitPricePence: 300_000 }] }, "agent:sales");
    const r = await requestSendQuote(h.db, q, "agent:sales");
    if (r.outcome !== "awaiting_approval") throw new Error("expected approval");
    await decideApproval(h.db, r.approvalId, { approve: false, note: "Not for us" });
    expect(await quoteStatus(q)).toBe("rejected");
    await expect(decideApproval(h.db, r.approvalId, { approve: true })).rejects.toThrow(/already rejected/);
  });

  it("unanswered approvals lapse as 'not pursued', never auto-approved", async () => {
    const e = await newEngagement();
    const q = await createQuote(h.db, { engagementId: e, lines: [{ description: "Big job", unitPricePence: 200_000 }] }, "agent:sales");
    const r = await requestSendQuote(h.db, q, "agent:sales");
    if (r.outcome !== "awaiting_approval") throw new Error("expected approval");
    await h.db.update(schema.approvalRequests).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(schema.approvalRequests.id, r.approvalId));
    expect(await expireApprovals(h.db)).toBeGreaterThanOrEqual(1);
    expect(await quoteStatus(q)).toBe("expired");
    expect(await outbox(`approval-lapsed:${r.approvalId}`)).toHaveLength(1);
  });
});

describe("anti-splitting and scope creep", () => {
  it("two £600 quotes: the first goes out, the second is held", async () => {
    const e = await newEngagement();
    const q1 = await createQuote(h.db, { engagementId: e, lines: [{ description: "Phase 1", unitPricePence: 60_000 }] }, "agent:sales");
    expect((await requestSendQuote(h.db, q1, "agent:sales")).outcome).toBe("sent");
    const q2 = await createQuote(h.db, { engagementId: e, lines: [{ description: "Phase 2", unitPricePence: 60_000 }] }, "agent:sales");
    expect((await requestSendQuote(h.db, q2, "agent:sales")).outcome).toBe("awaiting_approval");
  });

  it("new work from the same customer within 12 months joins the same engagement", async () => {
    const { account } = await upsertAccount(h.db, { name: "Repeat Ltd", domain: "repeat.example" }, "test");
    const e1 = await getOrCreateEngagement(h.db, account.id, "agent:sales");
    await h.db.update(schema.engagements).set({ status: "complete" }).where(eq(schema.engagements.id, e1));
    expect(await getOrCreateEngagement(h.db, account.id, "agent:sales")).toBe(e1);
    // …but after the window, it's genuinely new work.
    await h.db
      .update(schema.engagements)
      .set({ status: "complete", lastActivityAt: sql`now() - interval '400 days'` })
      .where(eq(schema.engagements.id, e1));
    expect(await getOrCreateEngagement(h.db, account.id, "agent:sales")).not.toBe(e1);
  });

  it("a variation that pushes an approved engagement past its approved value needs re-approval", async () => {
    const e = await newEngagement();
    const q = await createQuote(h.db, { engagementId: e, lines: [{ description: "Site", unitPricePence: 120_000 }] }, "agent:sales");
    const r = await requestSendQuote(h.db, q, "agent:sales");
    if (r.outcome !== "awaiting_approval") throw new Error("expected approval");
    await decideApproval(h.db, r.approvalId, { approve: true });
    const v = await createQuote(h.db, { engagementId: e, lines: [{ description: "Extra page", unitPricePence: 15_000 }] }, "agent:crm");
    expect((await requestSendQuote(h.db, v, "agent:crm")).outcome).toBe("awaiting_approval");
  });

  it("the owner can approve a higher ceiling up front", async () => {
    const e = await newEngagement();
    const q = await createQuote(h.db, { engagementId: e, lines: [{ description: "Site", unitPricePence: 120_000 }] }, "agent:sales");
    const r = await requestSendQuote(h.db, q, "agent:sales");
    if (r.outcome !== "awaiting_approval") throw new Error("expected approval");
    await decideApproval(h.db, r.approvalId, { approve: true, approvedValuePence: 200_000 });
    const v = await createQuote(h.db, { engagementId: e, lines: [{ description: "Extra page", unitPricePence: 15_000 }] }, "agent:crm");
    expect((await requestSendQuote(h.db, v, "agent:crm")).outcome).toBe("sent");
  });
});

describe("database guards hold even if application code is bypassed", () => {
  it("a raw UPDATE cannot send a £1,500 quote without approval", async () => {
    const e = await newEngagement();
    const q = await createQuote(h.db, { engagementId: e, lines: [{ description: "Big", unitPricePence: 150_000 }] }, "agent:sales");
    await expectGuard(h.db.update(schema.quotes).set({ status: "sent" }).where(eq(schema.quotes.id, q)), /LIVEARTE_APPROVAL_REQUIRED/);
    await expectGuard(h.db.update(schema.quotes).set({ status: "accepted" }).where(eq(schema.quotes.id, q)), /LIVEARTE_APPROVAL_REQUIRED/);
  });

  it("quotes can't be inserted already sent", async () => {
    const e = await newEngagement();
    await expectGuard(h.db.insert(schema.quotes).values({ engagementId: e, createdBy: "x", status: "sent" }), /created as draft/);
  });

  it("a sent quote's prices are frozen", async () => {
    const e = await newEngagement();
    const q = await createQuote(h.db, { engagementId: e, lines: [{ description: "Small", unitPricePence: 50_000 }] }, "agent:sales");
    await requestSendQuote(h.db, q, "agent:sales");
    await expectGuard(h.db.update(schema.quoteLines).set({ unitPricePence: 500_000 }).where(eq(schema.quoteLines.quoteId, q)), /cannot change/);
    await expectGuard(h.db.insert(schema.quoteLines).values({ quoteId: q, description: "sneaky", unitPricePence: 500_000 }), /cannot change/);
    await expectGuard(h.db.delete(schema.quoteLines).where(eq(schema.quoteLines.quoteId, q)), /cannot change/);
  });

  it("a deep discount can't be pushed through with a raw UPDATE", async () => {
    const e = await newEngagement();
    const q = await createQuote(h.db, { engagementId: e, lines: [{ description: "Cheap", unitPricePence: 50_000, discountBp: 3_000 }] }, "agent:sales");
    expect((await requestSendQuote(h.db, q, "agent:sales")).outcome).toBe("awaiting_approval");
    await expectGuard(h.db.update(schema.quotes).set({ status: "sent" }).where(eq(schema.quotes.id, q)), /LIVEARTE_APPROVAL_REQUIRED/);
  });

  it("building can't start without a cleared deposit, by command or by raw UPDATE", async () => {
    const e = await newEngagement();
    const q = await createQuote(h.db, { engagementId: e, lines: [{ description: "Site", unitPricePence: 60_000 }] }, "agent:sales");
    await requestSendQuote(h.db, q, "agent:sales");
    const p = await createProject(h.db, e, "agent:crm");
    await transitionProject(h.db, p, "brief", "agent:strategist");
    await expect(transitionProject(h.db, p, "building", "agent:builder")).rejects.toBeInstanceOf(PolicyError);
    await expectGuard(h.db.update(schema.projects).set({ status: "building" }).where(eq(schema.projects.id, p)), /no cleared deposit/);
    await recordPayment(h.db, { engagementId: e, kind: "deposit", amountPence: 30_000, status: "pending", providerRef: `pi_pending_${e}` }, "webhook:stripe");
    await expect(transitionProject(h.db, p, "building", "agent:builder")).rejects.toThrow(/deposit/);
  });

  it("building can't start on an over-threshold engagement without approval, even with a deposit", async () => {
    const e = await newEngagement();
    await createQuote(h.db, { engagementId: e, lines: [{ description: "Big", unitPricePence: 150_000 }] }, "agent:sales");
    await h.db.insert(schema.payments).values({ engagementId: e, kind: "deposit", amountPence: 1, status: "succeeded", providerRef: `pi_x_${e}` });
    const p = await createProject(h.db, e, "agent:crm");
    await transitionProject(h.db, p, "brief", "agent:strategist");
    await expect(transitionProject(h.db, p, "building", "agent:builder")).rejects.toThrow(/threshold/);
    await expectGuard(h.db.update(schema.projects).set({ status: "building" }).where(eq(schema.projects.id, p)), /LIVEARTE_APPROVAL_REQUIRED/);
  });

  it("the audit log can't be edited or deleted", async () => {
    await expectGuard(h.db.update(schema.auditLog).set({ actor: "someone-else" }), /append-only/);
    await expectGuard(h.db.delete(schema.auditLog), /append-only/);
    await expectGuard(h.db.execute(sql`truncate audit_log`), /append-only/);
  });
});

describe("the TypeScript and SQL value calculations agree", () => {
  it("for random engagements", async () => {
    const lineArb = fc.record({
      kind: fc.constantFrom<"one_off" | "monthly">("one_off", "monthly"),
      unitPricePence: fc.integer({ min: 0, max: 99_999 }),
      quantity: fc.integer({ min: 1, max: 4 }),
      discountBp: fc.integer({ min: 0, max: 10_000 }),
    });
    await fc.assert(
      fc.asyncProperty(fc.array(fc.array(lineArb, { minLength: 1, maxLength: 3 }), { minLength: 1, maxLength: 3 }), async (quotes) => {
        const e = await newEngagement();
        for (const lines of quotes) {
          await createQuote(h.db, { engagementId: e, lines: lines.map((l) => ({ ...l, description: "x" })) }, "test");
        }
        const ts = committedValuePence(await loadEngagementQuotes(h.db, e));
        const [row] = await h.db.execute<{ v: string }>(sql`select engagement_committed_value(${e}::uuid) as v`);
        expect(Number(row!.v)).toBe(ts);
        expect((await evaluateEngagement(h.db, e)).valuePence).toBe(ts);
      }),
      { numRuns: 25 },
    );
  });
});
