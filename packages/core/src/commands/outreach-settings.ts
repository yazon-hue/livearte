import { schema, type Executor } from "@livearte/db";
import { audit } from "../ops/audit";
import { assertOwner } from "../ops/roles";

export type OutreachMode = "off" | "shadow" | "live";

export interface TargetSector {
  key: string;
  label: string;
  /** Google Maps searches, e.g. "plumber". */
  queries: string[];
}

export interface OutreachSettings {
  /** off: nothing drafted. shadow: drafts go to the owner, nothing is sent. live: sent within the caps. */
  mode: OutreachMode;
  /** When live sending started: the mailbox warm-up counts from here. Set by the switch to live. */
  warmupStart: Date | null;
  maxEmailsPerDay: number;
  /** Owner budget for posted letters each month, in pence. 0 = no letters. */
  lettersMonthlyCapPence: number;
  /** A letter costing more than this is refused (Stannp prices change). */
  letterMaxCostPence: number;
  /** New businesses looked up per day. */
  discoveryPerDay: number;
  /** Google Places calls per month: Google's free allowance is 1,000 for the fields we need. */
  placesMonthlyCap: number;
  minScoreEmail: number;
  minScoreLetter: number;
  /** First-contact drafts per day (each costs a little AI from the selling pot). */
  draftsPerDay: number;
  /** review: the agent's answers to replies wait for the owner's OK. auto: they're sent. */
  replyMode: "review" | "auto";
  /** The ICO data protection fee registration number. Live sending needs it. */
  icoRegistration: string | null;
  area: { label: string; lat: number; lng: number; radiusKm: number };
  sectors: TargetSector[];
}

/** Owner decisions, 14 Dec 2026: trades and retail, within 30 miles of Bournemouth. */
export const DEFAULT_OUTREACH: OutreachSettings = {
  mode: "shadow",
  warmupStart: null,
  maxEmailsPerDay: 25,
  lettersMonthlyCapPence: 0,
  letterMaxCostPence: 150,
  discoveryPerDay: 20,
  placesMonthlyCap: 900,
  minScoreEmail: 50,
  minScoreLetter: 70,
  draftsPerDay: 10,
  replyMode: "review",
  icoRegistration: null,
  area: { label: "Bournemouth and 30 miles around", lat: 50.7192, lng: -1.8808, radiusKm: 48 },
  sectors: [
    {
      key: "trades",
      label: "trades",
      queries: ["plumber", "electrician", "builder", "roofer", "heating engineer", "carpenter", "painter and decorator", "plasterer", "landscaper", "locksmith"],
    },
    {
      key: "retail",
      label: "independent shops and salons",
      queries: ["florist", "gift shop", "clothing boutique", "hair salon", "barber", "beauty salon", "nail salon", "bike shop", "pet shop", "delicatessen"],
    },
  ],
};

const KEYS: Record<keyof OutreachSettings, string> = {
  mode: "outreach_mode",
  warmupStart: "outreach_warmup_start",
  maxEmailsPerDay: "outreach_max_per_day",
  lettersMonthlyCapPence: "letters_monthly_cap_pence",
  letterMaxCostPence: "letter_max_cost_pence",
  discoveryPerDay: "discovery_per_day",
  placesMonthlyCap: "places_monthly_cap",
  minScoreEmail: "min_score_email",
  minScoreLetter: "min_score_letter",
  draftsPerDay: "drafts_per_day",
  replyMode: "reply_mode",
  icoRegistration: "ico_registration",
  area: "target_area",
  sectors: "target_sectors",
};

export async function loadOutreachSettings(db: Executor): Promise<OutreachSettings> {
  const rows = await db.select().from(schema.policySettings);
  const byKey = new Map(rows.map((r) => [r.key, r.value as unknown]));
  const out: OutreachSettings = { ...DEFAULT_OUTREACH };
  const num = (k: keyof OutreachSettings) => {
    const v = byKey.get(KEYS[k]);
    if (typeof v === "number" && Number.isFinite(v) && v >= 0) (out as unknown as Record<string, unknown>)[k] = v;
  };
  for (const k of ["maxEmailsPerDay", "lettersMonthlyCapPence", "letterMaxCostPence", "discoveryPerDay", "placesMonthlyCap", "minScoreEmail", "minScoreLetter", "draftsPerDay"] as const) num(k);
  const mode = byKey.get(KEYS.mode);
  if (mode === "off" || mode === "shadow" || mode === "live") out.mode = mode;
  const ws = byKey.get(KEYS.warmupStart);
  if (typeof ws === "string" && !Number.isNaN(Date.parse(ws))) out.warmupStart = new Date(ws);
  if (byKey.get(KEYS.replyMode) === "auto") out.replyMode = "auto";
  const ico = byKey.get(KEYS.icoRegistration);
  if (typeof ico === "string" && ico.trim()) out.icoRegistration = ico.trim();
  const area = byKey.get(KEYS.area) as OutreachSettings["area"] | undefined;
  if (area && typeof area.lat === "number" && typeof area.lng === "number" && typeof area.radiusKm === "number" && typeof area.label === "string") out.area = area;
  const sectors = byKey.get(KEYS.sectors) as TargetSector[] | undefined;
  if (Array.isArray(sectors) && sectors.every((s) => typeof s.key === "string" && Array.isArray(s.queries))) out.sectors = sectors;
  return out;
}

/**
 * The owner's own settings change, from the dashboard. Agents never call this: they can read
 * the rules but not write them. Mode changes go through setOutreachMode, which checks readiness.
 */
export async function writeOutreachSetting<K extends Exclude<keyof OutreachSettings, "mode" | "warmupStart">>(
  db: Executor,
  key: K,
  value: OutreachSettings[K],
  actor: string,
): Promise<void> {
  assertOwner(actor, "change outreach settings");
  await saveSetting(db, KEYS[key], value as unknown);
  await audit(db, { actor, action: "settings.outreach", data: { key: KEYS[key], value } });
}

export async function saveSetting(db: Executor, key: string, value: unknown): Promise<void> {
  await db
    .insert(schema.policySettings)
    .values({ key, value: value as never })
    .onConflictDoUpdate({ target: schema.policySettings.key, set: { value: value as never, updatedAt: new Date() } });
}

export const OUTREACH_KEYS = KEYS;
