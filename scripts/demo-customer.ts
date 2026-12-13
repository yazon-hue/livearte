// Local walkthrough only: adds two simulated customers to your LOCAL database and prints their
// portal links. Run against `pnpm db:local`, never production:
//   pnpm exec tsx --env-file=.env scripts/demo-customer.ts
import { createDb, runMigrations } from "@livearte/db";
import { issuePortalLink, quotePackage, registerManualLead } from "@livearte/core";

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
await close();
