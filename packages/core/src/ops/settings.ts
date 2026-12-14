import { schema, type Executor } from "@livearte/db";
import { DEFAULT_SETTINGS, type PolicySettings } from "../policy/gate";

const KEYS: Record<keyof PolicySettings, string> = {
  approvalThresholdPence: "approval_threshold_pence",
  discountFloorBp: "discount_floor_bp",
  approvalTtlHours: "approval_ttl_hours",
  engagementWindowDays: "engagement_window_days",
  monthlyAiCapPence: "monthly_ai_cap_pence",
  gbpPerUsd: "gbp_per_usd",
  aiRevenueShareBp: "ai_revenue_share_bp",
  aiSeedPence: "ai_seed_pence",
  projectAiShareBp: "project_ai_share_bp",
  projectAiCeilingPence: "project_ai_ceiling_pence",
  salesPotShareBp: "sales_pot_share_bp",
  testAllowancePence: "test_allowance_pence",
};

/** Current owner-set rules, falling back to defaults for anything unset. */
export async function loadSettings(db: Executor): Promise<PolicySettings> {
  const rows = await db.select().from(schema.policySettings);
  const byKey = new Map(rows.map((r) => [r.key, r.value]));
  const out = { ...DEFAULT_SETTINGS };
  for (const [field, key] of Object.entries(KEYS) as [keyof PolicySettings, string][]) {
    const v = byKey.get(key);
    if (typeof v === "number") out[field] = v;
  }
  return out;
}
