CREATE TABLE "price_book" (
	"code" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"description" text NOT NULL,
	"price_pence" integer NOT NULL,
	"deposit_bp" integer DEFAULT 5000 NOT NULL,
	"max_pages" integer NOT NULL,
	"revision_rounds" integer,
	"inclusions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "price_book_price_ck" CHECK ("price_book"."price_pence" > 0),
	CONSTRAINT "price_book_deposit_ck" CHECK ("price_book"."deposit_bp" between 1 and 10000),
	CONSTRAINT "price_book_pages_ck" CHECK ("price_book"."max_pages" >= 1)
);
--> statement-breakpoint
ALTER TABLE "quotes" ADD COLUMN "package_code" text;--> statement-breakpoint
ALTER TABLE "quotes" ADD COLUMN "deposit_bp" integer DEFAULT 5000 NOT NULL;--> statement-breakpoint
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_package_code_price_book_code_fk" FOREIGN KEY ("package_code") REFERENCES "public"."price_book"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_deposit_ck" CHECK ("quotes"."deposit_bp" between 1 and 10000);
--> statement-breakpoint

-- Starting price book: Livearte's published packages (Dec 2026). Owner-editable.
-- Deposit 50% (owner default, 13 Dec 2026). Masterpiece is over £1,000, so every
-- Masterpiece quote needs the owner's approval before it is sent.
INSERT INTO price_book (code, name, description, price_pence, deposit_bp, max_pages, revision_rounds, inclusions, sort_order) VALUES
  ('sketch', 'Sketch', 'A single landing page for launches, events and new ventures.', 39500, 5000, 1, 1,
   '["One custom-designed page", "Contact form", "Mobile-ready layout", "Live in about two weeks"]', 1),
  ('portrait', 'Portrait', 'A full brand website for businesses ready to look their best.', 95000, 5000, 6, 2,
   '["Up to six custom pages", "Contact and enquiry forms", "Search engine basics set up", "Two rounds of design revisions"]', 2),
  ('masterpiece', 'Masterpiece', 'A larger, fully bespoke website with standout features.', 185000, 5000, 15, NULL,
   '["Up to fifteen custom pages", "Custom animations and galleries", "Booking or quote request forms", "Unlimited design revisions"]', 3)
ON CONFLICT (code) DO NOTHING;