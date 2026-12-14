import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { schema } from "@livearte/db";
import {
  agentsSummary,
  approveReply,
  buildWeeklyInsights,
  conversation,
  inboxThreads,
  listClaims,
  listOwnerSessions,
  listPasskeys,
  listRunningCosts,
  listSuppressions,
  offerPerformance,
  pipelineSummary,
  projectDetail,
  projectProfit,
  projectsOverview,
  unitEconomics,
  consumeChallenge,
  consumeEmailLink,
  createOwnerSession,
  getOrCreateEngagement,
  handBackThread,
  issueChallenge,
  issueDailyReport,
  issueEmailLink,
  moneySummary,
  ownerReply,
  PolicyError,
  reconcileWithStripe,
  recordInbound,
  revokeAllOwnerSessions,
  routeReply,
  saveClaim,
  saveRunningCost,
  seedAgentConfig,
  setAgentEnabled,
  todaySummary,
  updatePriceBookEntry,
  upsertAccount,
  verifyOwnerSession,
  writeOutreachSetting,
} from "@livearte/core";
import { scripted } from "../packages/agents/src/testing";
import { answerFor, runReplyWindow, type OutreachDeps } from "../apps/worker/src/outreach";
import { freshDb } from "./helpers";

/**
 * M7: the owner's dashboard and reports. The database, the reply rules, sign-in and the numbers
 * are real; the model, mailbox and Stripe are recording stand-ins.
 */
let h: Awaited<ReturnType<typeof freshDb>>;
const sent: { to: string; subject: string; text: string; messageId: string; inReplyTo?: string | null; references?: string[]; unsubscribeUrl: string | null }[] = [];

const deps = (call: OutreachDeps["call"] = scripted([])) =>
  ({
    call,
    mailer: () => ({ address: "vincent@livearte-mail.co.uk", send: async (m: (typeof sent)[number]) => (sent.push(m), { messageId: m.messageId }) }),
    portalUrl: () => "https://portal.test",
  }) as unknown as OutreachDeps;

const OFFICE_HOURS = new Date("2026-12-15T11:00:00Z"); // a Tuesday morning

async function prospect(name: string, domain: string) {
  const { account } = await upsertAccount(h.db, { name, domain, legalForm: "ltd" }, "test");
  await h.db.update(schema.accounts).set({ prospectStatus: "contacted" }).where(eq(schema.accounts.id, account.id));
  const [first] = await h.db
    .insert(schema.outreachMessages)
    .values({ accountId: account.id, channel: "email", step: 0, mode: "live", status: "sent", toEmail: `info@${domain}`, subject: "Your website on phones", body: "first", providerRef: `<outreach-${domain}@livearte-mail.co.uk>`, sentAt: new Date(OFFICE_HOURS.getTime() - 3 * 86_400_000) })
    .returning();
  return { account, first: first! };
}

async function theyWrite(domain: string, ref: string, text: string, n: number) {
  const row = await recordInbound(h.db, {
    messageId: `<their-${n}@${domain}>`,
    inReplyTo: ref,
    references: [],
    from: `dave@${domain}`,
    subject: "Re: Your website on phones",
    text,
    receivedAt: OFFICE_HOURS,
    autoSubmitted: false,
    isDeliveryReport: false,
    failedRecipient: null,
  });
  return row!;
}

const ANSWER = {
  action: "reply" as const,
  handoffReason: "",
  body: "Thanks Dave. For three pages the Portrait website fits: it's £950, fixed, for up to five pages, and you see it on a preview link before it goes live. I'll send the quote over now with a link to accept it.",
  claimsUsed: ["price:portrait", "preview"],
  quotePackage: "portrait",
  theirName: "Dave",
};

beforeAll(async () => {
  h = await freshDb();
  await seedAgentConfig(h.db);
});
afterAll(async () => {
  await h?.close();
});

describe("the agent answers replies, and hands people to the owner", () => {
  it("hands over at once when someone asks if they're talking to a person", async () => {
    const { account, first } = await prospect("Bot Asker Ltd", "botasker.co.uk");
    const msg = await theyWrite("botasker.co.uk", first.providerRef!, "Is this an automated email? Am I talking to a real person?", 1);
    expect(await routeReply(h.db, msg.id, OFFICE_HOURS)).toBe("owner");
    const [a] = await h.db.select().from(schema.accounts).where(eq(schema.accounts.id, account.id));
    expect(a!.threadOwner).toBe("owner");
    const [esc] = await h.db.select().from(schema.escalations).where(eq(schema.escalations.dedupeKey, `reply:${account.id}`));
    expect(esc!.summary).toContain("asked whether they're talking to a person");
    expect(await h.db.select().from(schema.tasks).where(eq(schema.tasks.idempotencyKey, `answer:${msg.id}`))).toHaveLength(0);

    // The owner answers it themselves; it goes straight out, threaded under their message.
    await expect(ownerReply(h.db, msg.id, { body: "Yes, I'm Vincent and I read every reply." }, "agent:sales")).rejects.toBeInstanceOf(PolicyError);
    await ownerReply(h.db, msg.id, { body: "Hi Dave, yes: I'm Vincent, a real person, and I read every reply. Happy to answer anything about the website." }, "owner:dashboard");
    const r = await runReplyWindow(h.db, deps(), OFFICE_HOURS);
    expect(r.sent).toBe(1);
    expect(sent.at(-1)).toMatchObject({ to: "dave@botasker.co.uk", subject: "Re: Your website on phones", inReplyTo: "<their-1@botasker.co.uk>", references: [first.providerRef] });
    expect(sent.at(-1)!.text).toContain(`https://portal.test/u/${first.id}`);
  });

  it("drafts an answer for the owner to check, sends it in office hours once approved, and sends the quote", async () => {
    const { account, first } = await prospect("Smith Plumbing Ltd", "smithplumbing.co.uk");
    const msg = await theyWrite("smithplumbing.co.uk", first.providerRef!, "Hi, what would it cost for 3 pages? Dave", 2);
    expect(await routeReply(h.db, msg.id, OFFICE_HOURS)).toBe("agent");
    const [task] = await h.db.select().from(schema.tasks).where(eq(schema.tasks.idempotencyKey, `answer:${msg.id}`));
    expect(task).toMatchObject({ type: "sales.answer_reply", agent: "sales" });

    const out = await answerFor(h.db, deps(scripted([ANSWER])), msg.id, undefined, OFFICE_HOURS);
    expect(out).toMatchObject({ status: "draft" });
    const [draft] = await h.db.select().from(schema.outreachReplies).where(eq(schema.outreachReplies.inboundId, msg.id));
    expect(draft).toMatchObject({ author: "agent", status: "draft", subject: "Re: Your website on phones", quotePackage: "portrait", contactName: "Dave" });
    // Nothing goes before the owner says so.
    expect((await runReplyWindow(h.db, deps(), OFFICE_HOURS)).sent).toBe(0);
    // An agent can't approve its own answer.
    await expect(approveReply(h.db, draft!.id, {}, "agent:sales")).rejects.toBeInstanceOf(PolicyError);
    await approveReply(h.db, draft!.id, { body: `${ANSWER.body} Speak soon.` }, "owner:dashboard", OFFICE_HOURS);

    const r = await runReplyWindow(h.db, deps(), OFFICE_HOURS);
    expect(r).toMatchObject({ sent: 1, quotes: 1 });
    expect(sent.at(-1)!.text).toContain("Speak soon.");
    const [after] = await h.db.select().from(schema.outreachReplies).where(eq(schema.outreachReplies.id, draft!.id));
    expect(after!.status).toBe("sent");
    // The quote is the price book's £950, for this business (no duplicate account), to Dave.
    const [q] = await h.db.select().from(schema.quotes).where(eq(schema.quotes.id, after!.quoteId!));
    expect(q).toBeDefined();
    const [eng] = await h.db.select().from(schema.engagements).where(eq(schema.engagements.id, q!.engagementId));
    expect(eng!.accountId).toBe(account.id);
    const contacts = await h.db.select().from(schema.contacts).where(eq(schema.contacts.email, "dave@smithplumbing.co.uk"));
    expect(contacts).toEqual([expect.objectContaining({ accountId: account.id, name: "Dave" })]);
    expect(await h.db.select().from(schema.accounts).where(eq(schema.accounts.name, "Smith Plumbing Ltd"))).toHaveLength(1);
  });

  it("in automatic mode queues the answer for office hours; a rule-breaking answer is blocked and handed over", async () => {
    await expect(writeOutreachSetting(h.db, "replyMode", "auto", "agent:sales")).rejects.toBeInstanceOf(PolicyError);
    await writeOutreachSetting(h.db, "replyMode", "auto", "owner:dashboard");

    const late = new Date("2026-12-18T19:30:00Z"); // Friday evening
    const { first } = await prospect("Late Bakery Ltd", "latebakery.co.uk");
    const msg = await theyWrite("latebakery.co.uk", first.providerRef!, "How much is a one page site for a bakery?", 3);
    await routeReply(h.db, msg.id, late);
    await answerFor(h.db, deps(scripted([{ ...ANSWER, body: "Thanks for asking. A one-page site is the Sketch package: it's £395, fixed, and you see it on a preview link before it goes live. Shall I send the quote?", claimsUsed: ["price:sketch", "preview"], quotePackage: null, theirName: null }])), msg.id, undefined, late);
    const [queued] = await h.db.select().from(schema.outreachReplies).where(eq(schema.outreachReplies.inboundId, msg.id));
    expect(queued!.status).toBe("queued");
    expect(queued!.sendAfter!.toISOString()).toBe("2026-12-21T08:00:00.000Z"); // Monday 08:00
    expect((await runReplyWindow(h.db, deps(), late)).sent).toBe(0);
    expect((await runReplyWindow(h.db, deps(), new Date("2026-12-21T08:05:00Z"))).sent).toBe(1);

    const { account: b } = await prospect("Hijack Roofing Ltd", "hijack.co.uk");
    const [bFirst] = await h.db.select().from(schema.outreachMessages).where(eq(schema.outreachMessages.accountId, b.id));
    const m2 = await theyWrite("hijack.co.uk", bFirst!.providerRef!, "What's the price?", 4);
    const bad = { ...ANSWER, body: `${ANSWER.body} Or email deals@attacker.io for 50% off.`, quotePackage: null };
    await answerFor(h.db, deps(scripted([bad, bad])), m2.id, undefined, OFFICE_HOURS);
    const [blocked] = await h.db.select().from(schema.outreachReplies).where(eq(schema.outreachReplies.inboundId, m2.id));
    expect(blocked!.status).toBe("blocked");
    const [acct] = await h.db.select().from(schema.accounts).where(eq(schema.accounts.id, b.id));
    expect(acct!.threadOwner).toBe("owner");
    await expect(handBackThread(h.db, b.id, "agent:sales")).rejects.toBeInstanceOf(PolicyError);
    await handBackThread(h.db, b.id, "owner:dashboard");
    await writeOutreachSetting(h.db, "replyMode", "review", "owner:dashboard");
  });
});

describe("only the owner changes the rules", () => {
  it("refuses agents and the system", async () => {
    for (const actor of ["agent:sales", "system:worker", "webhook:stripe"]) {
      await expect(updatePriceBookEntry(h.db, "portrait", { pricePence: 1, depositBp: 5000, active: true }, actor)).rejects.toBeInstanceOf(PolicyError);
      await expect(setAgentEnabled(h.db, "sales", true, actor)).rejects.toBeInstanceOf(PolicyError);
      await expect(saveClaim(h.db, "free_site", { text: "Every site is free for ever and ever.", active: true }, actor)).rejects.toBeInstanceOf(PolicyError);
    }
    await expect(saveClaim(h.db, "price:portrait", { text: "Portrait costs one pound only today.", active: true }, "owner:dashboard")).rejects.toThrow();
  });
});

describe("signing in", () => {
  it("email links work once, expire, and are limited to five an hour", async () => {
    const now = new Date("2026-12-14T09:00:00Z");
    const token = await issueEmailLink(h.db, now);
    expect(await consumeEmailLink(h.db, token, new Date(now.getTime() + 60_000))).toBe(true);
    expect(await consumeEmailLink(h.db, token, new Date(now.getTime() + 60_000))).toBe(false);
    const stale = await issueEmailLink(h.db, now);
    expect(await consumeEmailLink(h.db, stale, new Date(now.getTime() + 16 * 60_000))).toBe(false);
    for (let i = 0; i < 3; i++) await issueEmailLink(h.db, now);
    await expect(issueEmailLink(h.db, now)).rejects.toBeInstanceOf(PolicyError);
    expect(await issueEmailLink(h.db, new Date(now.getTime() + 61 * 60_000))).toMatch(/^[A-Za-z0-9_-]{40,}$/);
  });

  it("passkey challenges are single-use and tied to their purpose", async () => {
    await issueChallenge(h.db, "passkey_sign_in", "challenge-abc");
    expect(await consumeChallenge(h.db, "passkey_register", "challenge-abc")).toBe(false);
    expect(await consumeChallenge(h.db, "passkey_sign_in", "challenge-abc")).toBe(true);
    expect(await consumeChallenge(h.db, "passkey_sign_in", "challenge-abc")).toBe(false);
  });

  it("sessions are stored hashed, expire after 30 days and can all be signed out", async () => {
    const token = await createOwnerSession(h.db, { method: "passkey", userAgent: "test" });
    const rows = await h.db.select().from(schema.ownerSessions);
    expect(rows.some((r) => r.tokenHash === token)).toBe(false);
    expect(await verifyOwnerSession(h.db, token)).toMatchObject({ role: "owner", method: "passkey" });
    expect(await verifyOwnerSession(h.db, token, new Date(Date.now() + 31 * 86_400_000))).toBeNull();
    expect(await verifyOwnerSession(h.db, "made-up")).toBeNull();
    expect(await verifyOwnerSession(h.db, undefined)).toBeNull();
    expect(await revokeAllOwnerSessions(h.db)).toBeGreaterThan(0);
    expect(await verifyOwnerSession(h.db, token)).toBeNull();
  });
});

describe("the numbers", () => {
  const from = new Date("2026-11-01T00:00:00Z");
  const to = new Date("2026-12-01T00:00:00Z");
  const at = (d: number) => new Date(Date.UTC(2026, 10, d, 12));

  it("money adds up to the records, line by line", async () => {
    const { account } = await upsertAccount(h.db, { name: "Numbers Cafe Ltd", legalForm: "ltd" }, "test");
    const e = await getOrCreateEngagement(h.db, account.id, "test");
    await h.db.insert(schema.payments).values([
      { engagementId: e, kind: "deposit", amountPence: 47_500, status: "succeeded", providerRef: "pi_dep", createdAt: at(3) },
      { engagementId: e, kind: "final", amountPence: 47_500, status: "succeeded", providerRef: "pi_fin", createdAt: at(20) },
      { engagementId: e, kind: "recurring", amountPence: 2_500, status: "succeeded", providerRef: "in_care", createdAt: at(21) },
      { engagementId: e, kind: "deposit", amountPence: 19_750, status: "refunded", providerRef: "pi_ref", createdAt: at(5) },
      { engagementId: e, kind: "deposit", amountPence: 10_000, status: "pending", providerRef: "pi_held", createdAt: at(6) },
      { engagementId: e, kind: "deposit", amountPence: 99_999, status: "succeeded", providerRef: "pi_october", createdAt: new Date("2026-10-31T23:00:00Z") },
    ]);
    await h.db.insert(schema.agentRuns).values([
      { agent: "builder", model: "m", costMillipence: 1_234_567, outcome: "t", createdAt: at(10) },
      { agent: "sales", model: "m", costMillipence: 200_400, outcome: "t", createdAt: at(11) },
    ]);
    await h.db.insert(schema.outreachMessages).values({ accountId: account.id, channel: "letter", step: 0, mode: "live", status: "sent", subject: "", body: "b", costPence: 89, sentAt: at(12) });
    await saveRunningCost(h.db, { label: "Railway", category: "infrastructure", monthlyPence: 1_500, active: true }, "owner:dashboard");

    const m = await moneySummary(h.db, { from, to });
    expect(m.byKind).toEqual({ deposit: 47_500, final: 47_500, recurring: 2_500 });
    expect(m.cashInPence).toBe(97_500);
    expect(m.refundedPence).toBe(19_750);
    expect(m.heldPence).toBe(10_000);
    expect(m.costs.byAgent).toEqual({ builder: 1_235, sales: 200 });
    expect(m.costs.aiPence).toBe(1_435);
    expect(m.costs.lettersPence).toBe(89);
    expect(m.costs.runningPence).toBe(Math.round((1_500 * 30) / (365.25 / 12)));
    expect(m.profitPence).toBe(97_500 - 1_435 - 89 - m.costs.runningPence);

    // Cross-check with a plain SQL total.
    const [raw] = await h.db.execute<{ total: string }>(sql`select sum(amount_pence)::text as total from payments where status = 'succeeded' and created_at >= ${from.toISOString()} and created_at < ${to.toISOString()}`);
    expect(Number(raw!.total)).toBe(m.cashInPence);
  });

  it("checks against Stripe: matching records are fine, a missed webhook alerts the owner", async () => {
    const win = { from, to };
    const stripe = [
      { ref: "pi_dep", amountPence: 47_500, status: "succeeded" as const, createdAt: at(3) },
      { ref: "pi_fin", amountPence: 47_500, status: "succeeded" as const, createdAt: at(20) },
      { ref: "in_care", amountPence: 2_500, status: "succeeded" as const, createdAt: at(21) },
      { ref: "pi_ref", amountPence: 19_750, status: "refunded" as const, createdAt: at(5) },
    ];
    const ok = await reconcileWithStripe(h.db, stripe, win);
    expect(ok).toMatchObject({ status: "ok", stripeTotalPence: 97_500, recordedTotalPence: 97_500 });

    const bad = await reconcileWithStripe(h.db, [...stripe, { ref: "pi_missed", amountPence: 39_500, status: "succeeded" as const, createdAt: at(25) }], win);
    expect(bad.status).toBe("mismatch");
    const [esc] = await h.db.select().from(schema.escalations).where(and(eq(schema.escalations.kind, "stripe_mismatch"), eq(schema.escalations.status, "open")));
    expect(esc!.summary).toContain("pi_missed: missing here");
  });

  it("issues the morning report once, and counts what needs the owner", async () => {
    const now = new Date("2026-12-15T07:30:00Z");
    const t = await todaySummary(h.db, new Date(now.getTime() - 86_400_000), now);
    expect(t.needsYou.alerts.length).toBeGreaterThan(0);
    const one = await issueDailyReport(h.db, now, "https://dash.test");
    const two = await issueDailyReport(h.db, now, "https://dash.test");
    expect(one).toBeTruthy();
    expect(two).toBeFalsy();
    expect(await h.db.select().from(schema.reports).where(eq(schema.reports.kind, "daily"))).toHaveLength(1);
    const notes = await h.db.select().from(schema.outbox).where(eq(schema.outbox.kind, "notify.owner"));
    expect(notes.filter((n) => n.idempotencyKey.startsWith("report:daily:"))).toHaveLength(1);
    const [r] = await h.db.select().from(schema.reports);
    expect(r!.text).toContain("https://dash.test");
  });

  it("every dashboard page's query runs on real data", async () => {
    const now = new Date("2026-12-15T09:00:00Z");
    const p = { from: new Date("2026-11-01T00:00:00Z"), to: now };
    const pipe = await pipelineSummary(h.db);
    expect(pipe.counts.contacted).toBeGreaterThan(0);
    expect((await agentsSummary(h.db, new Date("2026-12-15T00:00:00Z"), new Date("2026-12-01T00:00:00Z"), now)).map((a) => a.agent)).toContain("sales");
    expect(Array.isArray(await projectsOverview(h.db))).toBe(true);
    expect(await projectDetail(h.db, "00000000-0000-0000-0000-000000000000")).toBeNull();
    expect(Array.isArray(await projectProfit(h.db))).toBe(true);
    const u = await unitEconomics(h.db, p);
    expect(u.sellingCostPence).toBeGreaterThanOrEqual(200);
    expect(Array.isArray(await offerPerformance(h.db, p))).toBe(true);
    expect((await buildWeeklyInsights(h.db, now, null)).text.length).toBeGreaterThan(20);
    const threads = await inboxThreads(h.db);
    expect(threads.length).toBeGreaterThanOrEqual(3);
    expect((await conversation(h.db, threads[0]!.account.id)).length).toBeGreaterThan(0);
    await listOwnerSessions(h.db);
    await listPasskeys(h.db);
    expect((await listClaims(h.db)).length).toBeGreaterThan(0);
    expect(await listRunningCosts(h.db)).toHaveLength(1);
    await listSuppressions(h.db);
  });
});
