CREATE TABLE "outreach_replies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"inbound_id" uuid NOT NULL,
	"author" text NOT NULL,
	"status" text NOT NULL,
	"to_email" text NOT NULL,
	"subject" text NOT NULL,
	"body" text NOT NULL,
	"claims_used" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"quote_package" text,
	"quote_id" uuid,
	"contact_name" text,
	"handoff_reason" text,
	"error" text,
	"send_after" timestamp with time zone DEFAULT now() NOT NULL,
	"sent_at" timestamp with time zone,
	"provider_ref" text,
	"decided_by" text,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "outreach_replies_author_ck" CHECK ("outreach_replies"."author" in ('agent','owner')),
	CONSTRAINT "outreach_replies_status_ck" CHECK ("outreach_replies"."status" in ('draft','queued','sending','sent','failed','discarded','blocked','handed_off')),
	CONSTRAINT "outreach_replies_body_ck" CHECK (length("outreach_replies"."body") between 1 and 6000)
);
--> statement-breakpoint
CREATE TABLE "owner_auth_tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"purpose" text NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "owner_auth_tokens_purpose_ck" CHECK ("owner_auth_tokens"."purpose" in ('email_link','passkey_sign_in','passkey_register'))
);
--> statement-breakpoint
CREATE TABLE "owner_credentials" (
	"id" text PRIMARY KEY NOT NULL,
	"public_key" text NOT NULL,
	"counter" bigint DEFAULT 0 NOT NULL,
	"transports" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"device_name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_used_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "owner_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"token_hash" text NOT NULL,
	"role" text DEFAULT 'owner' NOT NULL,
	"method" text NOT NULL,
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "owner_sessions_role_ck" CHECK ("owner_sessions"."role" in ('owner')),
	CONSTRAINT "owner_sessions_method_ck" CHECK ("owner_sessions"."method" in ('passkey','email_link'))
);
--> statement-breakpoint
CREATE TABLE "reconciliations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"period_start" timestamp with time zone NOT NULL,
	"period_end" timestamp with time zone NOT NULL,
	"status" text NOT NULL,
	"stripe_total_pence" integer NOT NULL,
	"recorded_total_pence" integer NOT NULL,
	"mismatches" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reconciliations_status_ck" CHECK ("reconciliations"."status" in ('ok','mismatch'))
);
--> statement-breakpoint
CREATE TABLE "reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text NOT NULL,
	"period_start" timestamp with time zone NOT NULL,
	"period_end" timestamp with time zone NOT NULL,
	"data" jsonb NOT NULL,
	"text" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reports_kind_ck" CHECK ("reports"."kind" in ('daily','weekly'))
);
--> statement-breakpoint
CREATE TABLE "running_costs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"label" text NOT NULL,
	"category" text NOT NULL,
	"monthly_pence" integer NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "running_costs_category_ck" CHECK ("running_costs"."category" in ('infrastructure','email','apis','software','other')),
	CONSTRAINT "running_costs_amount_ck" CHECK ("running_costs"."monthly_pence" between 0 and 1000000)
);
--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN "thread_owner" text DEFAULT 'agent' NOT NULL;--> statement-breakpoint
ALTER TABLE "outreach_replies" ADD CONSTRAINT "outreach_replies_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outreach_replies" ADD CONSTRAINT "outreach_replies_inbound_id_inbound_messages_id_fk" FOREIGN KEY ("inbound_id") REFERENCES "public"."inbound_messages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "outreach_replies_inbound_uq" ON "outreach_replies" USING btree ("inbound_id");--> statement-breakpoint
CREATE UNIQUE INDEX "outreach_replies_provider_ref_uq" ON "outreach_replies" USING btree ("provider_ref");--> statement-breakpoint
CREATE INDEX "outreach_replies_due_idx" ON "outreach_replies" USING btree ("status","send_after");--> statement-breakpoint
CREATE INDEX "outreach_replies_account_idx" ON "outreach_replies" USING btree ("account_id");--> statement-breakpoint
CREATE UNIQUE INDEX "owner_auth_tokens_hash_uq" ON "owner_auth_tokens" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "owner_auth_tokens_purpose_idx" ON "owner_auth_tokens" USING btree ("purpose","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "owner_sessions_token_uq" ON "owner_sessions" USING btree ("token_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "reports_kind_period_uq" ON "reports" USING btree ("kind","period_start");--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_thread_owner_ck" CHECK ("accounts"."thread_owner" in ('agent','owner'));