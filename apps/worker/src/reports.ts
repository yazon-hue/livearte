import type { Db } from "@livearte/db";
import { issueDailyReport, issueWeeklyInsights, raiseEscalation, reconcileWithStripe } from "@livearte/core";
import { MissingIntegrationError, stripeLedger, type StripeLedgerItem } from "@livearte/integrations";

/**
 * M7 reporting jobs: the 07:30 Telegram report, Monday's weekly insights, and the nightly
 * comparison of our payment records with Stripe's (the "numbers reconcile" exit test).
 */

export interface ReportDeps {
  dashboardUrl: string | null;
  ledger: () => { list(window: { from: Date; to: Date }): Promise<StripeLedgerItem[]> };
}

export const productionReports = (dashboardUrl: string | undefined): ReportDeps => ({ dashboardUrl: dashboardUrl ?? null, ledger: () => stripeLedger() });

export async function runDailyReport(db: Db, deps: ReportDeps, now = new Date()) {
  const row = await issueDailyReport(db, now, deps.dashboardUrl);
  return { issued: Boolean(row) };
}

export async function runWeeklyInsights(db: Db, deps: ReportDeps, now = new Date()) {
  const row = await issueWeeklyInsights(db, now, deps.dashboardUrl);
  return { issued: Boolean(row) };
}

/** 03:00: compare the last 7 days (to an hour ago, so in-flight webhooks have landed). */
export async function runStripeReconciliation(db: Db, deps: ReportDeps, now = new Date()) {
  const to = new Date(now.getTime() - 3_600_000);
  const window = { from: new Date(to.getTime() - 7 * 86_400_000), to };
  let items: StripeLedgerItem[];
  try {
    items = await deps.ledger().list(window);
  } catch (err) {
    if (!(err instanceof MissingIntegrationError)) throw err;
    await raiseEscalation(db, { kind: "missing_credential", summary: `${err.message}. The nightly Stripe check is waiting for it.`, dedupeKey: `credential:${err.variable}` });
    return { status: "skipped" as const };
  }
  const r = await reconcileWithStripe(db, items, window);
  return { status: r.status, mismatches: (r.mismatches as unknown[]).length };
}
