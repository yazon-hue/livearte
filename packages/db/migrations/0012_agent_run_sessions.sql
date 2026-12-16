ALTER TABLE "agent_runs" ADD COLUMN "session_id" text;--> statement-breakpoint
CREATE UNIQUE INDEX "agent_runs_session_uq" ON "agent_runs" USING btree ("session_id");