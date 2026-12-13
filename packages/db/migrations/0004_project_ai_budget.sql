ALTER TABLE "agent_runs" ADD COLUMN "project_id" uuid;--> statement-breakpoint
ALTER TABLE "agent_runs" ADD CONSTRAINT "agent_runs_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "agent_runs_project_idx" ON "agent_runs" USING btree ("project_id");
--> statement-breakpoint

-- AI is paid for by customers, not the owner (owner decision, 13 Dec 2026).
-- All AI spend ever <= 15% of cleared customer payments + seed (default 0: agents sell first).
-- One project's AI spend <= 10% of what that customer paid, and never over £50.
INSERT INTO policy_settings (key, value) VALUES
  ('ai_revenue_share_bp', '1500'),
  ('ai_seed_pence', '0'),
  ('project_ai_share_bp', '1000'),
  ('project_ai_ceiling_pence', '5000')
ON CONFLICT (key) DO NOTHING;
--> statement-breakpoint

-- Existing agents move to the cheaper model, unless the owner already picked another.
UPDATE agent_config SET model = 'claude-sonnet-5-5', updated_at = now() WHERE model = 'claude-opus-5-5';