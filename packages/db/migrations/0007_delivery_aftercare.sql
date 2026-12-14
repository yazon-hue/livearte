CREATE TABLE "domains" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"name" text NOT NULL,
	"mode" text NOT NULL,
	"status" text DEFAULT 'requested' NOT NULL,
	"registrant" jsonb,
	"cost_usd_cents" integer,
	"order_ref" text,
	"registered_at" timestamp with time zone,
	"expires_at" timestamp with time zone,
	"hosting_status" text,
	"hosting_detail" text,
	"last_checked_at" timestamp with time zone,
	"active_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "domains_mode_ck" CHECK ("domains"."mode" in ('existing','register')),
	CONSTRAINT "domains_status_ck" CHECK ("domains"."status" in ('requested','registering','registered','connecting','awaiting_dns','active','failed')),
	CONSTRAINT "domains_name_ck" CHECK ("domains"."name" ~ '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$')
);
--> statement-breakpoint
CREATE TABLE "monitors" (
	"project_id" uuid PRIMARY KEY NOT NULL,
	"url" text NOT NULL,
	"status" text DEFAULT 'up' NOT NULL,
	"consecutive_failures" integer DEFAULT 0 NOT NULL,
	"last_status_code" integer,
	"last_error" text,
	"last_checked_at" timestamp with time zone,
	"down_since" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "monitors_status_ck" CHECK ("monitors"."status" in ('up','down','paused'))
);
--> statement-breakpoint
CREATE TABLE "revision_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"kind" text DEFAULT 'revision' NOT NULL,
	"round" integer,
	"status" text DEFAULT 'queued' NOT NULL,
	"changes" text NOT NULL,
	"source" text NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "revision_requests_kind_ck" CHECK ("revision_requests"."kind" in ('revision','care_change')),
	CONSTRAINT "revision_requests_status_ck" CHECK ("revision_requests"."status" in ('queued','building','done','over_limit','declined')),
	CONSTRAINT "revision_requests_source_ck" CHECK ("revision_requests"."source" in ('portal','email','owner','ticket')),
	CONSTRAINT "revision_requests_changes_ck" CHECK (length("revision_requests"."changes") between 1 and 4000)
);
--> statement-breakpoint
CREATE TABLE "subscriptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"engagement_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"plan_code" text NOT NULL,
	"price_pence" integer NOT NULL,
	"provider_ref" text NOT NULL,
	"status" text NOT NULL,
	"current_period_end" timestamp with time zone,
	"cancel_at_period_end" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "subscriptions_status_ck" CHECK ("subscriptions"."status" in ('active','past_due','cancelled'))
);
--> statement-breakpoint
CREATE TABLE "support_tickets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"source" text NOT NULL,
	"subject" text NOT NULL,
	"body" text NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"category" text,
	"reply" text,
	"replied_at" timestamp with time zone,
	"closed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "support_tickets_source_ck" CHECK ("support_tickets"."source" in ('customer','monitor','owner')),
	CONSTRAINT "support_tickets_status_ck" CHECK ("support_tickets"."status" in ('open','answered','escalated','closed')),
	CONSTRAINT "support_tickets_body_ck" CHECK (length("support_tickets"."body") between 1 and 4000)
);
--> statement-breakpoint
ALTER TABLE "price_book" DROP CONSTRAINT "price_book_pages_ck";--> statement-breakpoint
ALTER TABLE "price_book" ALTER COLUMN "max_pages" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "builds" ADD COLUMN "artifact_key" text;--> statement-breakpoint
ALTER TABLE "builds" ADD COLUMN "revision_id" uuid;--> statement-breakpoint
ALTER TABLE "builds" ADD COLUMN "out_of_scope" jsonb;--> statement-breakpoint
ALTER TABLE "price_book" ADD COLUMN "kind" text DEFAULT 'package' NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "revision_allowance" integer;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "live_url" text;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "went_live_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "domains" ADD CONSTRAINT "domains_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "monitors" ADD CONSTRAINT "monitors_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "revision_requests" ADD CONSTRAINT "revision_requests_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_plan_code_price_book_code_fk" FOREIGN KEY ("plan_code") REFERENCES "public"."price_book"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "support_tickets" ADD CONSTRAINT "support_tickets_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "domains_project_uq" ON "domains" USING btree ("project_id");--> statement-breakpoint
CREATE UNIQUE INDEX "domains_name_uq" ON "domains" USING btree ("name");--> statement-breakpoint
CREATE INDEX "revision_requests_project_idx" ON "revision_requests" USING btree ("project_id");--> statement-breakpoint
CREATE UNIQUE INDEX "revision_requests_round_uq" ON "revision_requests" USING btree ("project_id","round");--> statement-breakpoint
CREATE UNIQUE INDEX "subscriptions_provider_ref_uq" ON "subscriptions" USING btree ("provider_ref");--> statement-breakpoint
CREATE INDEX "subscriptions_project_idx" ON "subscriptions" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "support_tickets_project_idx" ON "support_tickets" USING btree ("project_id","status");--> statement-breakpoint
ALTER TABLE "price_book" ADD CONSTRAINT "price_book_kind_ck" CHECK ("price_book"."kind" in ('package','addon','plan'));--> statement-breakpoint
ALTER TABLE "price_book" ADD CONSTRAINT "price_book_pages_ck" CHECK ("price_book"."kind" <> 'package' or "price_book"."max_pages" >= 1);--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_revision_allowance_ck" CHECK ("projects"."revision_allowance" is null or "projects"."revision_allowance" >= 0);--> statement-breakpoint
-- Projects opened before today keep the revision allowance of the package they bought.
UPDATE "projects" p SET "revision_allowance" = pb."revision_rounds"
  FROM "quotes" q JOIN "price_book" pb ON pb."code" = q."package_code"
  WHERE q."engagement_id" = p."engagement_id" AND q."status" = 'accepted';
--> statement-breakpoint
-- Owner decisions 14 Dec 2026: Masterpiece gets four revision rounds (new quotes only), a fixed
-- £15 domain add-on, and one £29/month care plan.
UPDATE "price_book" SET "revision_rounds" = 4,
  "inclusions" = '["Up to fifteen custom pages","Custom animations and galleries","Booking or quote request forms","Four rounds of design revisions"]'::jsonb
  WHERE "code" = 'masterpiece' AND "revision_rounds" IS NULL;--> statement-breakpoint
INSERT INTO "price_book" ("code","kind","name","description","price_pence","deposit_bp","max_pages","revision_rounds","inclusions","sort_order") VALUES
  ('domain','addon','Domain name','Your own web address, registered in your name, first year included. Renewed yearly at cost.',1500,10000,NULL,NULL,'["Registered in your name","First year included","Renewal reminders before it is due"]'::jsonb,10),
  ('care','plan','Care plan','Monthly care for your live website.',2900,10000,NULL,NULL,'["Uptime monitoring with alerts","Security and speed checks","Domain renewals handled","Up to 30 minutes of small text or photo changes a month"]'::jsonb,20)
ON CONFLICT ("code") DO NOTHING;
