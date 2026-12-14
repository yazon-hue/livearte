import { sql } from "drizzle-orm";
import {
  bigint,
  bigserial,
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();
const id = () => uuid("id").primaryKey().defaultRandom();

/* ───────────────────────────── System ───────────────────────────── */

/** Liveness of each long-running service, written by the service itself. */
export const serviceHeartbeats = pgTable("service_heartbeats", {
  service: text("service").primaryKey(),
  version: text("version").notNull(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Owner-controlled business rules (threshold, caps…). Agents can read but never write. */
export const policySettings = pgTable("policy_settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  updatedAt: updatedAt(),
});

/* ───────────────────────────── Accounts & leads ───────────────────────────── */

export const accounts = pgTable(
  "accounts",
  {
    id: id(),
    name: text("name").notNull(),
    /** Decides PECR eligibility: only corporate subscribers may receive cold email. */
    legalForm: text("legal_form").notNull().default("unknown"),
    companyNumber: text("company_number"),
    domain: text("domain"),
    placeId: text("place_id"),
    phoneE164: text("phone_e164"),
    postcode: text("postcode"),
    sector: text("sector"),
    kind: text("kind").notNull().default("prospect"),
    prospectStatus: text("prospect_status").notNull().default("discovered"),
    statusChangedAt: timestamp("status_changed_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("accounts_company_number_uq").on(t.companyNumber),
    uniqueIndex("accounts_domain_uq").on(t.domain),
    uniqueIndex("accounts_place_id_uq").on(t.placeId),
    uniqueIndex("accounts_phone_uq").on(t.phoneE164),
    check("accounts_legal_form_ck", sql`${t.legalForm} in ('ltd','llp','plc','sole_trader','partnership','other','unknown')`),
    check("accounts_kind_ck", sql`${t.kind} in ('prospect','customer')`),
  ],
);

export const contacts = pgTable(
  "contacts",
  {
    id: id(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    name: text("name"),
    email: text("email"),
    phoneE164: text("phone_e164"),
    role: text("role"),
    createdAt: createdAt(),
  },
  (t) => [index("contacts_account_idx").on(t.accountId), uniqueIndex("contacts_account_email_uq").on(t.accountId, t.email)],
);

/** Permanent opt-outs. Checked at send time, survives deletion of the prospect. */
export const suppressionList = pgTable(
  "suppression_list",
  {
    id: id(),
    type: text("type").notNull(),
    value: text("value").notNull(),
    reason: text("reason").notNull(),
    source: text("source").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("suppression_type_value_uq").on(t.type, t.value),
    check("suppression_type_ck", sql`${t.type} in ('email','domain','phone','company_number')`),
  ],
);

/* ───────────────────────────── Commercial ───────────────────────────── */

/** All related work for one customer. The £1,000 rule is measured per engagement. */
export const engagements = pgTable(
  "engagements",
  {
    id: id(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id),
    status: text("status").notNull().default("open"),
    closedReason: text("closed_reason"),
    lastActivityAt: timestamp("last_activity_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("engagements_account_idx").on(t.accountId),
    check("engagements_status_ck", sql`${t.status} in ('open','won','complete','lost','cancelled')`),
  ],
);

/**
 * What Livearte sells, at what price. Owner-edited (dashboard); agents quote only from this,
 * so no agent can invent a price. Deposit is a share of the quote, in basis points.
 */
export const priceBook = pgTable(
  "price_book",
  {
    code: text("code").primaryKey(),
    /** package: a website; addon: a one-off extra on a quote (domain); plan: a monthly subscription (care). */
    kind: text("kind").notNull().default("package"),
    name: text("name").notNull(),
    description: text("description").notNull(),
    pricePence: integer("price_pence").notNull(),
    depositBp: integer("deposit_bp").notNull().default(5000),
    /** Packages only. */
    maxPages: integer("max_pages"),
    /** Design revision rounds included; null means unlimited. */
    revisionRounds: integer("revision_rounds"),
    /** What the customer gets, as shown on the quote. */
    inclusions: jsonb("inclusions").notNull().default([]),
    active: boolean("active").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("price_book_price_ck", sql`${t.pricePence} > 0`),
    check("price_book_deposit_ck", sql`${t.depositBp} between 1 and 10000`),
    check("price_book_pages_ck", sql`${t.kind} <> 'package' or ${t.maxPages} >= 1`),
    check("price_book_kind_ck", sql`${t.kind} in ('package','addon','plan')`),
  ],
);

export const quotes = pgTable(
  "quotes",
  {
    id: id(),
    engagementId: uuid("engagement_id")
      .notNull()
      .references(() => engagements.id),
    /** The package quoted, if any (custom quotes have none). */
    packageCode: text("package_code").references(() => priceBook.code),
    /** Share of the total due upfront, in basis points. Building can't start until it clears. */
    depositBp: integer("deposit_bp").notNull().default(5000),
    status: text("status").notNull().default("draft"),
    supersedesId: uuid("supersedes_id"),
    createdBy: text("created_by").notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("quotes_engagement_idx").on(t.engagementId),
    check("quotes_deposit_ck", sql`${t.depositBp} between 1 and 10000`),
    check(
      "quotes_status_ck",
      sql`${t.status} in ('draft','awaiting_approval','approved','sent','accepted','declined','rejected','expired','withdrawn','superseded')`,
    ),
  ],
);

export const quoteLines = pgTable(
  "quote_lines",
  {
    id: id(),
    quoteId: uuid("quote_id")
      .notNull()
      .references(() => quotes.id, { onDelete: "cascade" }),
    description: text("description").notNull(),
    /** monthly lines count 12× towards the engagement value. */
    kind: text("kind").notNull().default("one_off"),
    unitPricePence: integer("unit_price_pence").notNull(),
    quantity: integer("quantity").notNull().default(1),
    /** Discount in basis points (1000 = 10%). */
    discountBp: integer("discount_bp").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [
    index("quote_lines_quote_idx").on(t.quoteId),
    check("quote_lines_kind_ck", sql`${t.kind} in ('one_off','monthly')`),
    check("quote_lines_price_ck", sql`${t.unitPricePence} >= 0`),
    check("quote_lines_qty_ck", sql`${t.quantity} >= 1`),
    check("quote_lines_discount_ck", sql`${t.discountBp} between 0 and 10000`),
  ],
);

export const approvalRequests = pgTable(
  "approval_requests",
  {
    id: id(),
    engagementId: uuid("engagement_id")
      .notNull()
      .references(() => engagements.id),
    status: text("status").notNull().default("pending"),
    reason: text("reason").notNull(),
    requestedValuePence: bigint("requested_value_pence", { mode: "number" }).notNull(),
    approvedValuePence: bigint("approved_value_pence", { mode: "number" }),
    /** The proposal pack shown in the Approval Centre. */
    pack: jsonb("pack").notNull().default({}),
    requestedBy: text("requested_by").notNull(),
    decidedBy: text("decided_by"),
    decisionNote: text("decision_note"),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("approvals_engagement_idx").on(t.engagementId),
    uniqueIndex("approvals_one_pending_uq").on(t.engagementId).where(sql`${t.status} = 'pending'`),
    check("approvals_status_ck", sql`${t.status} in ('pending','approved','rejected','expired')`),
    check("approvals_value_ck", sql`${t.status} <> 'approved' or ${t.approvedValuePence} is not null`),
  ],
);

export const payments = pgTable(
  "payments",
  {
    id: id(),
    engagementId: uuid("engagement_id")
      .notNull()
      .references(() => engagements.id),
    kind: text("kind").notNull(),
    amountPence: integer("amount_pence").notNull(),
    status: text("status").notNull(),
    providerRef: text("provider_ref").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("payments_provider_ref_uq").on(t.providerRef),
    index("payments_engagement_idx").on(t.engagementId),
    check("payments_kind_ck", sql`${t.kind} in ('deposit','final','recurring')`),
    check("payments_status_ck", sql`${t.status} in ('pending','succeeded','failed','refunded','disputed')`),
  ],
);

/**
 * A customer's private link into the portal. Only a SHA-256 of the token is stored, so a
 * database leak doesn't leak working links. Links expire and can be revoked.
 */
export const portalTokens = pgTable(
  "portal_tokens",
  {
    id: id(),
    engagementId: uuid("engagement_id")
      .notNull()
      .references(() => engagements.id),
    tokenHash: text("token_hash").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("portal_tokens_hash_uq").on(t.tokenHash), index("portal_tokens_engagement_idx").on(t.engagementId)],
);

/** Proof the customer accepted your terms before paying: who, when, from where, which version. */
export const termsAcceptances = pgTable(
  "terms_acceptances",
  {
    id: id(),
    quoteId: uuid("quote_id")
      .notNull()
      .references(() => quotes.id),
    termsVersion: text("terms_version").notNull(),
    signerName: text("signer_name").notNull(),
    ip: text("ip"),
    userAgent: text("user_agent"),
    acceptedAt: createdAt(),
  },
  (t) => [uniqueIndex("terms_acceptances_quote_version_uq").on(t.quoteId, t.termsVersion)],
);

/* ───────────────────────────── Delivery ───────────────────────────── */

export const projects = pgTable(
  "projects",
  {
    id: id(),
    engagementId: uuid("engagement_id")
      .notNull()
      .references(() => engagements.id),
    status: text("status").notNull().default("requirements"),
    statusChangedAt: timestamp("status_changed_at", { withTimezone: true }).notNull().defaultNow(),
    qaLoops: integer("qa_loops").notNull().default(0),
    /** Revision rounds included, copied from the package when the project opens; null means unlimited. */
    revisionAllowance: integer("revision_allowance"),
    /** The production address once live (pages.dev until a custom domain is active). */
    liveUrl: text("live_url"),
    wentLiveAt: timestamp("went_live_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("projects_engagement_uq").on(t.engagementId), check("projects_revision_allowance_ck", sql`${t.revisionAllowance} is null or ${t.revisionAllowance} >= 0`)],
);

/* ───────────────────────────── Delivery (M3) ───────────────────────────── */

/** What the customer supplied. Versioned: each save is a new row; the latest is current. */
export const requirements = pgTable(
  "requirements",
  {
    id: id(),
    projectId: uuid("project_id").notNull().references(() => projects.id),
    version: integer("version").notNull(),
    data: jsonb("data").notNull(),
    complete: boolean("complete").notNull(),
    missing: jsonb("missing").notNull().default([]),
    createdBy: text("created_by").notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("requirements_project_version_uq").on(t.projectId, t.version)],
);

/** Client files (photos, logos, documents). Bytes live in object storage; this is the record. */
export const assets = pgTable(
  "assets",
  {
    id: id(),
    projectId: uuid("project_id").notNull().references(() => projects.id),
    kind: text("kind").notNull(),
    storageKey: text("storage_key").notNull(),
    filename: text("filename").notNull(),
    mime: text("mime").notNull(),
    width: integer("width"),
    height: integer("height"),
    source: text("source").notNull(),
    description: text("description"),
    createdAt: createdAt(),
  },
  (t) => [index("assets_project_idx").on(t.projectId)],
);

/** The Strategist's design brief, validated against the requirements it was built from. */
export const briefs = pgTable(
  "briefs",
  {
    id: id(),
    projectId: uuid("project_id").notNull().references(() => projects.id),
    requirementsId: uuid("requirements_id").notNull().references(() => requirements.id),
    version: integer("version").notNull(),
    data: jsonb("data").notNull(),
    createdBy: text("created_by").notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("briefs_project_version_uq").on(t.projectId, t.version)],
);

/** One build attempt: a Builder session that produced (or failed to produce) a preview. */
export const builds = pgTable(
  "builds",
  {
    id: id(),
    projectId: uuid("project_id").notNull().references(() => projects.id),
    briefId: uuid("brief_id").notNull().references(() => briefs.id),
    attempt: integer("attempt").notNull(),
    status: text("status").notNull().default("running"),
    sessionId: text("session_id"),
    repo: text("repo"),
    commitSha: text("commit_sha"),
    previewUrl: text("preview_url"),
    /** The built site archive in private storage, so the approved build can be published unchanged. */
    artifactKey: text("artifact_key"),
    /** Set when this build applies a customer's revision round or a care-plan change. */
    revisionId: uuid("revision_id"),
    /** Requests the Builder declined as outside the agreed scope. */
    outOfScope: jsonb("out_of_scope"),
    error: text("error"),
    createdAt: createdAt(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (t) => [uniqueIndex("builds_project_attempt_uq").on(t.projectId, t.attempt)],
);

export const qaRuns = pgTable(
  "qa_runs",
  {
    id: id(),
    buildId: uuid("build_id").notNull().references(() => builds.id),
    verdict: text("verdict").notNull(),
    blockers: integer("blockers").notNull(),
    standardFailures: integer("standard_failures").notNull(),
    rubricVersion: text("rubric_version").notNull(),
    report: jsonb("report").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("qa_runs_build_idx").on(t.buildId)],
);

export const qaFindings = pgTable(
  "qa_findings",
  {
    id: id(),
    qaRunId: uuid("qa_run_id").notNull().references(() => qaRuns.id),
    ruleId: text("rule_id").notNull(),
    severity: text("severity").notNull(),
    level: text("level").notNull(),
    source: text("source").notNull(),
    page: text("page"),
    viewport: text("viewport"),
    message: text("message").notNull(),
    evidence: text("evidence"),
    selector: text("selector"),
    screenshotKey: text("screenshot_key"),
  },
  (t) => [index("qa_findings_run_idx").on(t.qaRunId)],
);

/* ───────────────────────────── Operations ───────────────────────────── */

/** Durable work items. Workers claim with SKIP LOCKED and hold a lease while running. */
export const tasks = pgTable(
  "tasks",
  {
    id: id(),
    type: text("type").notNull(),
    agent: text("agent"),
    entityType: text("entity_type"),
    entityId: uuid("entity_id"),
    payload: jsonb("payload").notNull().default({}),
    status: text("status").notNull().default("queued"),
    attempts: integer("attempts").notNull().default(0),
    maxAttempts: integer("max_attempts").notNull().default(5),
    runAt: timestamp("run_at", { withTimezone: true }).notNull().defaultNow(),
    leaseOwner: text("lease_owner"),
    leaseExpiresAt: timestamp("lease_expires_at", { withTimezone: true }),
    lastError: text("last_error"),
    result: jsonb("result"),
    idempotencyKey: text("idempotency_key"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("tasks_idempotency_uq").on(t.idempotencyKey),
    index("tasks_claim_idx").on(t.status, t.runAt),
    index("tasks_entity_idx").on(t.entityType, t.entityId),
    check("tasks_status_ck", sql`${t.status} in ('queued','running','succeeded','dead_letter','cancelled')`),
  ],
);

export const taskEvents = pgTable(
  "task_events",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    taskId: uuid("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    event: text("event").notNull(),
    detail: jsonb("detail"),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("task_events_task_idx").on(t.taskId)],
);

/** External side effects, written in the same transaction as the state change. */
export const outbox = pgTable(
  "outbox",
  {
    id: id(),
    kind: text("kind").notNull(),
    payload: jsonb("payload").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    status: text("status").notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }).notNull().defaultNow(),
    leaseExpiresAt: timestamp("lease_expires_at", { withTimezone: true }),
    lastError: text("last_error"),
    createdAt: createdAt(),
    sentAt: timestamp("sent_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("outbox_idempotency_uq").on(t.idempotencyKey),
    index("outbox_due_idx").on(t.status, t.nextAttemptAt),
    check("outbox_status_ck", sql`${t.status} in ('pending','sending','sent','dead')`),
  ],
);

/** Append-only record of every important action. A trigger forbids UPDATE and DELETE. */
export const auditLog = pgTable(
  "audit_log",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
    actor: text("actor").notNull(),
    action: text("action").notNull(),
    entityType: text("entity_type"),
    entityId: uuid("entity_id"),
    data: jsonb("data"),
  },
  (t) => [index("audit_entity_idx").on(t.entityType, t.entityId), index("audit_at_idx").on(t.at)],
);

export const agentConfig = pgTable("agent_config", {
  agent: text("agent").primaryKey(),
  enabled: boolean("enabled").notNull().default(true),
  pausedReason: text("paused_reason"),
  model: text("model").notNull(),
  dailyCapPence: integer("daily_cap_pence").notNull(),
  perRunTokenBudget: integer("per_run_token_budget").notNull(),
  updatedAt: updatedAt(),
});

export const agentRuns = pgTable(
  "agent_runs",
  {
    id: id(),
    agent: text("agent").notNull(),
    taskId: uuid("task_id"),
    /** The project this run was for, so its cost counts against that project's own budget. */
    projectId: uuid("project_id").references(() => projects.id),
    model: text("model").notNull(),
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    cacheReadTokens: integer("cache_read_tokens").notNull().default(0),
    cacheWriteTokens: integer("cache_write_tokens").notNull().default(0),
    runtimeSeconds: integer("runtime_seconds").notNull().default(0),
    /** Thousandths of a penny, so many tiny runs still add up exactly. */
    costMillipence: bigint("cost_millipence", { mode: "number" }).notNull(),
    outcome: text("outcome").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("agent_runs_agent_at_idx").on(t.agent, t.createdAt), index("agent_runs_project_idx").on(t.projectId)],
);

/** Things that need the owner. One open escalation per dedupe key. */
export const escalations = pgTable(
  "escalations",
  {
    id: id(),
    kind: text("kind").notNull(),
    entityType: text("entity_type"),
    entityId: uuid("entity_id"),
    summary: text("summary").notNull(),
    dedupeKey: text("dedupe_key").notNull(),
    status: text("status").notNull().default("open"),
    createdAt: createdAt(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("escalations_open_dedupe_uq").on(t.dedupeKey).where(sql`${t.status} = 'open'`),
    check("escalations_status_ck", sql`${t.status} in ('open','resolved')`),
  ],
);

/* ───────────────────────────── Delivery and aftercare (M5) ───────────────────────────── */

/**
 * A customer's change request on the preview (a revision round) or, once live, a small change
 * under the care plan. Rounds count against projects.revision_allowance; past it, nothing is
 * built and the request waits as over_limit for a variation quote.
 */
export const revisionRequests = pgTable(
  "revision_requests",
  {
    id: id(),
    projectId: uuid("project_id").notNull().references(() => projects.id),
    kind: text("kind").notNull().default("revision"),
    /** 1, 2, 3… for counted rounds; null when over the limit or under the care plan. */
    round: integer("round"),
    status: text("status").notNull().default("queued"),
    changes: text("changes").notNull(),
    source: text("source").notNull(),
    createdBy: text("created_by").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("revision_requests_project_idx").on(t.projectId),
    uniqueIndex("revision_requests_round_uq").on(t.projectId, t.round),
    check("revision_requests_kind_ck", sql`${t.kind} in ('revision','care_change')`),
    check("revision_requests_status_ck", sql`${t.status} in ('queued','building','done','over_limit','declined')`),
    check("revision_requests_source_ck", sql`${t.source} in ('portal','email','owner','ticket')`),
    check("revision_requests_changes_ck", sql`length(${t.changes}) between 1 and 4000`),
  ],
);

/**
 * The customer's web address. "existing": they own it and add one DNS record we give them.
 * "register": we buy it at Porkbun (the £15 add-on) and put it in their name.
 */
export const domains = pgTable(
  "domains",
  {
    id: id(),
    projectId: uuid("project_id").notNull().references(() => projects.id),
    /** The bare domain, lower case, e.g. smithplumbing.co.uk. The site is served on www. */
    name: text("name").notNull(),
    mode: text("mode").notNull(),
    status: text("status").notNull().default("requested"),
    /** For mode "register": who the domain is registered to. */
    registrant: jsonb("registrant"),
    costUsdCents: integer("cost_usd_cents"),
    orderRef: text("order_ref"),
    registeredAt: timestamp("registered_at", { withTimezone: true }),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    /** Cloudflare's last word on the custom domain (pending, active, error…) and why. */
    hostingStatus: text("hosting_status"),
    hostingDetail: text("hosting_detail"),
    lastCheckedAt: timestamp("last_checked_at", { withTimezone: true }),
    activeAt: timestamp("active_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("domains_project_uq").on(t.projectId),
    uniqueIndex("domains_name_uq").on(t.name),
    check("domains_mode_ck", sql`${t.mode} in ('existing','register')`),
    check("domains_status_ck", sql`${t.status} in ('requested','registering','registered','connecting','awaiting_dns','active','failed')`),
    check("domains_name_ck", sql`${t.name} ~ '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\\.)+[a-z]{2,}$'`),
  ],
);

/** A care plan subscription, billed monthly by Stripe. Stripe's webhooks are the source of truth. */
export const subscriptions = pgTable(
  "subscriptions",
  {
    id: id(),
    engagementId: uuid("engagement_id").notNull().references(() => engagements.id),
    projectId: uuid("project_id").notNull().references(() => projects.id),
    planCode: text("plan_code").notNull().references(() => priceBook.code),
    pricePence: integer("price_pence").notNull(),
    providerRef: text("provider_ref").notNull(),
    status: text("status").notNull(),
    currentPeriodEnd: timestamp("current_period_end", { withTimezone: true }),
    cancelAtPeriodEnd: boolean("cancel_at_period_end").notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("subscriptions_provider_ref_uq").on(t.providerRef),
    index("subscriptions_project_idx").on(t.projectId),
    check("subscriptions_status_ck", sql`${t.status} in ('active','past_due','cancelled')`),
  ],
);

/** Uptime checks on each live client site, run by the worker every five minutes. */
export const monitors = pgTable(
  "monitors",
  {
    projectId: uuid("project_id").primaryKey().references(() => projects.id),
    url: text("url").notNull(),
    status: text("status").notNull().default("up"),
    consecutiveFailures: integer("consecutive_failures").notNull().default(0),
    lastStatusCode: integer("last_status_code"),
    lastError: text("last_error"),
    lastCheckedAt: timestamp("last_checked_at", { withTimezone: true }),
    downSince: timestamp("down_since", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [check("monitors_status_ck", sql`${t.status} in ('up','down','paused')`)],
);

/** Help requests from customers and outage tickets from monitoring. */
export const supportTickets = pgTable(
  "support_tickets",
  {
    id: id(),
    projectId: uuid("project_id").notNull().references(() => projects.id),
    source: text("source").notNull(),
    subject: text("subject").notNull(),
    body: text("body").notNull(),
    status: text("status").notNull().default("open"),
    /** The Delivery agent's reading of it: question, change_request, fault, billing, other. */
    category: text("category"),
    reply: text("reply"),
    repliedAt: timestamp("replied_at", { withTimezone: true }),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("support_tickets_project_idx").on(t.projectId, t.status),
    check("support_tickets_source_ck", sql`${t.source} in ('customer','monitor','owner')`),
    check("support_tickets_status_ck", sql`${t.status} in ('open','answered','escalated','closed')`),
    check("support_tickets_body_ck", sql`length(${t.body}) between 1 and 4000`),
  ],
);
