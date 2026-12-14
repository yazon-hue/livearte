import { and, desc, eq } from "drizzle-orm";
import { schema, type Executor } from "@livearte/db";
import { enqueueOutbox } from "../ops/outbox";
import { salesPot } from "../ops/agents";
import { ukDayStart, ukMonthStart, ukWeekStart } from "../policy/schedule";
import { moneySummary, offerPerformance, pipelineSummary, todaySummary, unitEconomics, type FunnelRow } from "./metrics";

/**
 * The morning report and the weekly insights. Written by code from the same queries as the
 * dashboard: no AI, so they cost nothing and can't misstate a number.
 */

export const gbp = (p: number) => `£${(p / 100).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const pct = (bp: number | null) => (bp === null ? "not enough data" : `${(bp / 100).toFixed(1)}%`);
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Plain-English names for the audit findings a first message opens with. */
export const OPENING_LABELS: Record<string, string> = {
  no_website: "no website",
  site_unreachable: "website down",
  no_https: "not secure",
  not_mobile: "not built for phones",
  slow: "slow on mobile",
  slow_main_content: "slow to show content",
  old_copyright: "old copyright year",
  no_contact_form: "no enquiry form",
  none: "no finding",
};

export async function buildDailyReport(db: Executor, now: Date, dashboardUrl: string | null) {
  const since = new Date(now.getTime() - 86_400_000);
  const today = await todaySummary(db, since, now);
  const month = await moneySummary(db, { from: ukMonthStart(now), to: now });
  const pot = await salesPot(db);
  const lines: string[] = [];
  lines.push(`Livearte, last 24 hours`);
  lines.push("");
  lines.push(`Cash in: ${gbp(today.cashInPence)}${today.deals ? ` · ${plural(today.deals, "new deal")} worth ${gbp(today.dealsValuePence)}` : ""}`);
  lines.push(`Sites gone live: ${today.sitesLive}`);
  lines.push(
    `Prospects: ${today.newProspects} found, ${today.qualified} worth contacting · sent ${plural(today.outreachSent.emails, "email")}, ${plural(today.outreachSent.letters, "letter")}`,
  );
  lines.push(`Replies: ${today.replies}${today.interested ? ` (${today.interested} interested)` : ""} · quotes sent: ${today.quotesSent}`);
  lines.push(`AI spend: ${gbp(today.aiSpendPence)} · selling pot left: ${gbp(pot.remainingPence)}`);
  lines.push("");
  lines.push(`This month so far: ${gbp(month.cashInPence)} in, ${gbp(month.costs.aiPence + month.costs.lettersPence + month.costs.runningPence)} costs, ${gbp(month.profitPence)} profit. Care plans: ${gbp(month.mrrPence)} a month.`);
  const needs: string[] = [];
  if (today.needsYou.approvals) needs.push(plural(today.needsYou.approvals, "quote", "quotes") + " to approve");
  if (today.needsYou.answersToApprove) needs.push(plural(today.needsYou.answersToApprove, "answer") + " to a prospect to check");
  if (today.needsYou.draftsToReview) needs.push(plural(today.needsYou.draftsToReview, "outreach draft") + " to judge");
  if (today.needsYou.alerts.length) needs.push(plural(today.needsYou.alerts.length, "alert"));
  lines.push("");
  lines.push(needs.length ? `Needs you: ${needs.join(", ")}.` : "Nothing needs you today.");
  for (const a of today.needsYou.alerts.slice(0, 5)) lines.push(`• ${a.summary.slice(0, 160)}`);
  if (dashboardUrl) lines.push("", dashboardUrl.replace(/\/$/, ""));
  return { data: { today, month, pot }, text: lines.join("\n") };
}

function best(rows: FunnelRow[], label: (k: string) => string): string | null {
  const rated = rows.filter((r) => r.replyRateBp !== null).sort((a, b) => b.replyRateBp! - a.replyRateBp!);
  if (rated.length < 2) return null;
  const [top, bottom] = [rated[0]!, rated[rated.length - 1]!];
  return `${label(top.key)} gets the most replies (${pct(top.replyRateBp)} of ${top.contacted}); ${label(bottom.key)} the fewest (${pct(bottom.replyRateBp)} of ${bottom.contacted}).`;
}

export async function buildWeeklyInsights(db: Executor, now: Date, dashboardUrl: string | null) {
  const to = ukWeekStart(now);
  const from = new Date(to.getTime() - 7 * 86_400_000);
  const quarter = { from: new Date(to.getTime() - 84 * 86_400_000), to };
  const week = await moneySummary(db, { from, to });
  const economics = await unitEconomics(db, { from, to });
  const pipeline = await pipelineSummary(db);
  const offers = await offerPerformance(db, quarter);
  const lines: string[] = [`Livearte, week ending ${new Date(to.getTime() - 1).toLocaleDateString("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short" })}`, ""];
  lines.push(`Money: ${gbp(week.cashInPence)} in, ${gbp(week.profitPence)} profit after AI, letters and running costs.`);
  lines.push(
    `Selling: ${gbp(economics.sellingCostPence)} spent, ${plural(economics.qualifiedLeads, "lead")} qualified${economics.costPerLeadPence !== null ? ` (${gbp(economics.costPerLeadPence)} each)` : ""}, ${plural(economics.newCustomers, "new customer")}${economics.averageProjectValuePence !== null ? ` averaging ${gbp(economics.averageProjectValuePence)}` : ""}.`,
  );
  const o = pipeline.overall;
  lines.push(`Outreach so far: ${o.contacted} contacted, reply rate ${pct(o.replyRateBp)}, ${o.converted} became customers.`);
  const insights = [
    best(pipeline.bySector, (k) => (k === "trades" ? "Trades" : k === "retail" ? "Shops and salons" : k)),
    best(pipeline.byOpening, (k) => `Opening with "${OPENING_LABELS[k] ?? k}"`),
    best(pipeline.byChannel, (k) => (k === "email" ? "Email" : "Letters")),
  ].filter(Boolean) as string[];
  const sold = offers.filter((x) => x.quoted > 0);
  if (sold.length) insights.push(`Packages quoted in the last 12 weeks: ${sold.map((x) => `${x.code} ${x.accepted}/${x.quoted} accepted`).join(", ")}.`);
  lines.push("");
  if (insights.length) lines.push("What's working:", ...insights.map((i) => `• ${i}`));
  else lines.push("Not enough results yet to compare sectors, openings or channels (each needs at least 10 contacted).");
  if (economics.carePlans.started) lines.push("", `Care plans: ${economics.carePlans.active} of ${economics.carePlans.started} still active.`);
  if (dashboardUrl) lines.push("", `${dashboardUrl.replace(/\/$/, "")}/reports`);
  return { from, to, data: { week, economics, pipeline, offers }, text: lines.join("\n") };
}

/** Save the morning report, send it to Telegram once, and return it. Safe to run twice. */
export async function issueDailyReport(db: Executor, now: Date, dashboardUrl: string | null) {
  const r = await buildDailyReport(db, now, dashboardUrl);
  const periodStart = ukDayStart(now);
  const [row] = await db
    .insert(schema.reports)
    .values({ kind: "daily", periodStart, periodEnd: now, data: r.data, text: r.text })
    .onConflictDoNothing()
    .returning();
  if (row) await enqueueOutbox(db, { kind: "notify.owner", idempotencyKey: `report:daily:${periodStart.toISOString()}`, payload: { message: r.text } });
  return row ?? null;
}

export async function issueWeeklyInsights(db: Executor, now: Date, dashboardUrl: string | null) {
  const r = await buildWeeklyInsights(db, now, dashboardUrl);
  const [row] = await db
    .insert(schema.reports)
    .values({ kind: "weekly", periodStart: r.from, periodEnd: r.to, data: r.data, text: r.text })
    .onConflictDoNothing()
    .returning();
  if (row) await enqueueOutbox(db, { kind: "notify.owner", idempotencyKey: `report:weekly:${r.from.toISOString()}`, payload: { message: r.text } });
  return row ?? null;
}

export async function listReports(db: Executor, kind: "daily" | "weekly", limit = 30) {
  return db.select().from(schema.reports).where(eq(schema.reports.kind, kind)).orderBy(desc(schema.reports.periodStart)).limit(limit);
}

export async function latestReconciliation(db: Executor) {
  const [r] = await db.select().from(schema.reconciliations).orderBy(desc(schema.reconciliations.createdAt)).limit(1);
  return r ?? null;
}

export async function reportById(db: Executor, id: string) {
  const [r] = await db.select().from(schema.reports).where(and(eq(schema.reports.id, id)));
  return r ?? null;
}
