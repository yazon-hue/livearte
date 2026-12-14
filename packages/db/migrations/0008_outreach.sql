CREATE TABLE "api_calls" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"provider" text NOT NULL,
	"sku" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "claims" (
	"id" text PRIMARY KEY NOT NULL,
	"text" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "inbound_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"provider_ref" text NOT NULL,
	"account_id" uuid,
	"outreach_message_id" uuid,
	"from_email" text NOT NULL,
	"subject" text,
	"body_text" text NOT NULL,
	"received_at" timestamp with time zone NOT NULL,
	"classification" text,
	"handled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "inbound_messages_class_ck" CHECK ("inbound_messages"."classification" is null or "inbound_messages"."classification" in ('bounce','opt_out','auto_reply','interested','not_interested','question','other'))
);
--> statement-breakpoint
CREATE TABLE "lawful_basis_records" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"channel" text NOT NULL,
	"basis" text DEFAULT 'legitimate_interests' NOT NULL,
	"assessment_version" text NOT NULL,
	"detail" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "outreach_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"channel" text NOT NULL,
	"step" integer NOT NULL,
	"mode" text NOT NULL,
	"status" text NOT NULL,
	"to_email" text,
	"subject" text,
	"body" text NOT NULL,
	"facts_used" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"claims_used" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"stop_code" text,
	"send_after" timestamp with time zone DEFAULT now() NOT NULL,
	"sent_at" timestamp with time zone,
	"provider_ref" text,
	"cost_pence" integer DEFAULT 0 NOT NULL,
	"error" text,
	"review" text,
	"review_note" text,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "outreach_messages_channel_ck" CHECK ("outreach_messages"."channel" in ('email','letter')),
	CONSTRAINT "outreach_messages_step_ck" CHECK ("outreach_messages"."step" between 0 and 2 and ("outreach_messages"."channel" = 'email' or "outreach_messages"."step" = 0)),
	CONSTRAINT "outreach_messages_mode_ck" CHECK ("outreach_messages"."mode" in ('shadow','live')),
	CONSTRAINT "outreach_messages_status_ck" CHECK ("outreach_messages"."status" in ('shadow','queued','sending','sent','failed','cancelled','blocked')),
	CONSTRAINT "outreach_messages_review_ck" CHECK ("outreach_messages"."review" is null or "outreach_messages"."review" in ('good','bad')),
	CONSTRAINT "outreach_messages_email_ck" CHECK ("outreach_messages"."channel" <> 'email' or ("outreach_messages"."to_email" is not null and "outreach_messages"."subject" is not null)),
	CONSTRAINT "outreach_messages_body_ck" CHECK (length("outreach_messages"."body") between 1 and 6000)
);
--> statement-breakpoint
CREATE TABLE "site_audits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"status" text NOT NULL,
	"url" text,
	"http_status" integer,
	"https" boolean,
	"mobile_viewport" boolean,
	"performance" integer,
	"lcp_ms" integer,
	"copyright_year" integer,
	"has_contact_form" boolean,
	"emails" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"company_number" text,
	"findings" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "site_audits_status_ck" CHECK ("site_audits"."status" in ('ok','no_site','unreachable','blocked'))
);
--> statement-breakpoint
ALTER TABLE "suppression_list" DROP CONSTRAINT "suppression_type_ck";--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN "source" text DEFAULT 'manual' NOT NULL;--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN "company_status" text;--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN "town" text;--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN "lead_score" integer;--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN "lead_channel" text;--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN "lead_reasons" jsonb;--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN "researched_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN "last_contacted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "inbound_messages" ADD CONSTRAINT "inbound_messages_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inbound_messages" ADD CONSTRAINT "inbound_messages_outreach_message_id_outreach_messages_id_fk" FOREIGN KEY ("outreach_message_id") REFERENCES "public"."outreach_messages"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lawful_basis_records" ADD CONSTRAINT "lawful_basis_records_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outreach_messages" ADD CONSTRAINT "outreach_messages_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_audits" ADD CONSTRAINT "site_audits_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "api_calls_provider_at_idx" ON "api_calls" USING btree ("provider","sku","at");--> statement-breakpoint
CREATE UNIQUE INDEX "inbound_messages_provider_ref_uq" ON "inbound_messages" USING btree ("provider_ref");--> statement-breakpoint
CREATE INDEX "inbound_messages_account_idx" ON "inbound_messages" USING btree ("account_id");--> statement-breakpoint
CREATE UNIQUE INDEX "lawful_basis_account_channel_uq" ON "lawful_basis_records" USING btree ("account_id","channel");--> statement-breakpoint
CREATE UNIQUE INDEX "outreach_messages_step_uq" ON "outreach_messages" USING btree ("account_id","channel","step","mode");--> statement-breakpoint
CREATE UNIQUE INDEX "outreach_messages_stop_code_uq" ON "outreach_messages" USING btree ("stop_code");--> statement-breakpoint
CREATE UNIQUE INDEX "outreach_messages_provider_ref_uq" ON "outreach_messages" USING btree ("provider_ref");--> statement-breakpoint
CREATE INDEX "outreach_messages_due_idx" ON "outreach_messages" USING btree ("status","send_after");--> statement-breakpoint
CREATE INDEX "site_audits_account_idx" ON "site_audits" USING btree ("account_id","created_at");--> statement-breakpoint
CREATE INDEX "accounts_prospect_idx" ON "accounts" USING btree ("kind","prospect_status");--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_source_ck" CHECK ("accounts"."source" in ('manual','places','companies_house'));--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_lead_channel_ck" CHECK ("accounts"."lead_channel" is null or "accounts"."lead_channel" in ('email','letter','none'));--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_lead_score_ck" CHECK ("accounts"."lead_score" is null or "accounts"."lead_score" between 0 and 100);--> statement-breakpoint
ALTER TABLE "suppression_list" ADD CONSTRAINT "suppression_type_ck" CHECK ("suppression_list"."type" in ('email','domain','phone','company_number','place_id'));--> statement-breakpoint
-- Facts about Livearte the Sales agent may state (owner decision: no testimonials, client counts or
-- awards until real ones exist). Prices are not here: they come from the price book at draft time.
INSERT INTO "claims" ("id","text") VALUES
  ('who','Livearte is Vincent Reineke, a web designer based in Bournemouth (Unit Z, Castle Lane West, Bournemouth BH8 9UZ).'),
  ('what','Livearte designs and builds websites for small local businesses.'),
  ('fixed_price','Prices are fixed and agreed in a written quote before any work starts.'),
  ('preview','You see the new site on a preview link and approve it before it goes live.'),
  ('ownership','Once paid in full, the business owns the design and content of its website.'),
  ('hosting','Hosting is included at no extra charge.'),
  ('checked','Every site is checked on phones, for speed and for accessibility before it goes live.')
ON CONFLICT ("id") DO NOTHING;
