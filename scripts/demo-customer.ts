// Local walkthrough only: adds two simulated customers to your LOCAL database and prints their
// portal links. Run against `pnpm db:local`, never production:
//   pnpm exec tsx --env-file=.env scripts/demo-customer.ts
import { createDb, runMigrations } from "@livearte/db";
import {
  acceptQuoteWithTerms,
  applyPaymentEvent,
  EXAMPLE_BRIEF,
  EXAMPLE_REQUIREMENTS,
  finishBuild,
  issuePortalLink,
  quotePackage,
  recordQaRun,
  registerManualLead,
  saveBrief,
  saveRequirements,
  startBuild,
} from "@livearte/core";

const url = process.env.DATABASE_URL ?? "";
if (!/@localhost:|@127\.0\.0\.1:/.test(url)) throw new Error("demo-customer only runs against a local database");
await runMigrations(url);
const { db, close } = createDb(url);
const stamp = Date.now().toString(36);
const base = process.env.PUBLIC_URL ?? "http://localhost:3000";

for (const [pkg, name] of [
  ["portrait", "Kirkstall Heating (demo)"],
  ["masterpiece", "Headingley Bistro (demo)"],
] as const) {
  const { accountId } = await registerManualLead(db, { businessName: name, contactName: "Demo Customer", email: `demo+${pkg}-${stamp}@example.com` }, "owner");
  const q = await quotePackage(db, { accountId, packageCode: pkg, notes: "Simulated customer for a local walkthrough" }, "owner");
  const token = await issuePortalLink(db, q.engagementId, "owner");
  console.log(`${name}: ${q.outcome}, total £${q.totals.oneOffPence / 100}, deposit £${q.totals.depositPence / 100}`);
  console.log(`  portal: ${base}/portal/${token}`);
}
// A third customer whose first build has passed QA, to see the review page (M5). Nothing here
// touches Stripe or Cloudflare: the deposit and the build are recorded as if they had happened.
{
  const { accountId } = await registerManualLead(db, { businessName: "Poole Joinery (demo)", contactName: "Demo Customer", email: `demo+review-${stamp}@example.com` }, "owner");
  const q = await quotePackage(db, { accountId, packageCode: "portrait", withDomain: true }, "owner");
  await acceptQuoteWithTerms(db, { engagementId: q.engagementId, quoteId: q.quoteId, signerName: "Demo Customer", termsVersion: "demo" }, "owner");
  const paid = await applyPaymentEvent(
    db,
    { status: "succeeded", kind: "deposit", engagementId: q.engagementId, quoteId: q.quoteId, amountPence: q.totals.depositPence, expectedPence: q.totals.depositPence, providerRef: `pi_demo_${stamp}` },
    "owner",
  );
  const projectId = paid.projectId!;
  const r = await saveRequirements(db, projectId, EXAMPLE_REQUIREMENTS, "owner");
  const b = await saveBrief(db, projectId, r.id, EXAMPLE_BRIEF, "owner");
  const build = await startBuild(db, projectId, b.id, null, "owner");
  await finishBuild(db, build.id, { ok: true, previewUrl: "https://example.com/", artifactKey: `builds/${projectId}/${build.id}` }, "owner");
  await recordQaRun(db, build.id, { rubricVersion: "demo", findings: [], report: {} }, "owner");
  const token = await issuePortalLink(db, q.engagementId, "owner");
  console.log(`Poole Joinery (demo): ready to review`);
  console.log(`  portal: ${base}/portal/${token}`);
}
await close();
