-- Database-level guards. These hold even if application code has a bug or an
-- agent finds a way round the policy engine. Keep in step with packages/core/src/policy.

-- Default business rules (owner-editable from the dashboard later).
INSERT INTO policy_settings (key, value) VALUES
  ('approval_threshold_pence', '100000'),
  ('discount_floor_bp', '1000'),
  ('approval_ttl_hours', '72'),
  ('engagement_window_days', '365'),
  ('monthly_ai_cap_pence', '30000'),
  ('gbp_per_usd', '0.77')
ON CONFLICT (key) DO NOTHING;
--> statement-breakpoint

-- Committed value of an engagement, in pence. Monthly lines count 12×.
-- Counts every quote that is still live (drafts included, so nothing slips through
-- by being split across quotes). Mirrors committedValue() in packages/core.
CREATE OR REPLACE FUNCTION engagement_committed_value(eid uuid) RETURNS bigint
LANGUAGE sql STABLE AS $$
  SELECT COALESCE(SUM(
    (CASE WHEN l.kind = 'monthly' THEN 12 ELSE 1 END)::bigint
    * l.quantity
    * ROUND(l.unit_price_pence::numeric * (10000 - l.discount_bp) / 10000)
  ), 0)::bigint
  FROM quote_lines l
  JOIN quotes q ON q.id = l.quote_id
  WHERE q.engagement_id = eid
    AND q.status IN ('draft', 'awaiting_approval', 'approved', 'sent', 'accepted')
$$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION engagement_is_covered(eid uuid) RETURNS boolean
LANGUAGE plpgsql STABLE AS $$
DECLARE
  v bigint := engagement_committed_value(eid);
  t bigint;
  floor_bp int;
  deep_discount boolean;
BEGIN
  SELECT (value #>> '{}')::bigint INTO t FROM policy_settings WHERE key = 'approval_threshold_pence';
  SELECT (value #>> '{}')::int INTO floor_bp FROM policy_settings WHERE key = 'discount_floor_bp';
  t := COALESCE(t, 100000);
  floor_bp := COALESCE(floor_bp, 1000);
  SELECT EXISTS (
    SELECT 1 FROM quote_lines l JOIN quotes q ON q.id = l.quote_id
    WHERE q.engagement_id = eid
      AND q.status IN ('draft', 'awaiting_approval', 'approved', 'sent', 'accepted')
      AND l.discount_bp > floor_bp
  ) INTO deep_discount;
  IF v <= t AND NOT deep_discount THEN
    RETURN true;
  END IF;
  RETURN EXISTS (
    SELECT 1 FROM approval_requests a
    WHERE a.engagement_id = eid AND a.status = 'approved' AND a.approved_value_pence >= v
  );
END $$;
--> statement-breakpoint

-- A quote may only become binding (sent/accepted) when the whole engagement is
-- within the threshold or covered by an owner approval for at least its value.
CREATE OR REPLACE FUNCTION guard_quotes() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'draft' THEN
      RAISE EXCEPTION 'LIVEARTE_GUARD: quotes must be created as draft' USING ERRCODE = 'P0001';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.status IN ('sent', 'accepted') AND NEW.status IS DISTINCT FROM OLD.status THEN
    IF NOT engagement_is_covered(NEW.engagement_id) THEN
      RAISE EXCEPTION 'LIVEARTE_APPROVAL_REQUIRED: engagement % is worth % pence and has no owner approval',
        NEW.engagement_id, engagement_committed_value(NEW.engagement_id) USING ERRCODE = 'P0001';
    END IF;
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER quotes_guard BEFORE INSERT OR UPDATE ON quotes FOR EACH ROW EXECUTE FUNCTION guard_quotes();
--> statement-breakpoint

-- Lines are frozen once a quote leaves draft: a sent price can never change silently.
CREATE OR REPLACE FUNCTION guard_quote_lines() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  s text;
BEGIN
  SELECT status INTO s FROM quotes WHERE id = COALESCE(NEW.quote_id, OLD.quote_id);
  IF s IS DISTINCT FROM 'draft' THEN
    RAISE EXCEPTION 'LIVEARTE_GUARD: lines of a % quote cannot change', s USING ERRCODE = 'P0001';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER quote_lines_guard BEFORE INSERT OR UPDATE OR DELETE ON quote_lines FOR EACH ROW EXECUTE FUNCTION guard_quote_lines();
--> statement-breakpoint

-- Building may only start when the engagement is covered AND a deposit has cleared.
CREATE OR REPLACE FUNCTION guard_projects() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'requirements' THEN
      RAISE EXCEPTION 'LIVEARTE_GUARD: projects must start in requirements' USING ERRCODE = 'P0001';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.status = 'building' AND NEW.status IS DISTINCT FROM OLD.status THEN
    IF NOT engagement_is_covered(NEW.engagement_id) THEN
      RAISE EXCEPTION 'LIVEARTE_APPROVAL_REQUIRED: engagement % has no owner approval for its value', NEW.engagement_id
        USING ERRCODE = 'P0001';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM payments p
      WHERE p.engagement_id = NEW.engagement_id AND p.kind = 'deposit' AND p.status = 'succeeded'
    ) THEN
      RAISE EXCEPTION 'LIVEARTE_GUARD: no cleared deposit for engagement %', NEW.engagement_id USING ERRCODE = 'P0001';
    END IF;
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER projects_guard BEFORE INSERT OR UPDATE ON projects FOR EACH ROW EXECUTE FUNCTION guard_projects();
--> statement-breakpoint

-- The audit log is append-only.
CREATE OR REPLACE FUNCTION guard_audit_log() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'LIVEARTE_GUARD: audit_log is append-only' USING ERRCODE = 'P0001';
END $$;
--> statement-breakpoint
CREATE TRIGGER audit_log_guard BEFORE UPDATE OR DELETE ON audit_log FOR EACH ROW EXECUTE FUNCTION guard_audit_log();
--> statement-breakpoint
CREATE TRIGGER audit_log_truncate_guard BEFORE TRUNCATE ON audit_log FOR EACH STATEMENT EXECUTE FUNCTION guard_audit_log();
