-- 0051: the autopilot's daily cap counts the runs it actually STARTS (investigation of 2026-12-04: six runs in one pass against a cap of
-- five). Until now the cap counted policy decisions made in the last 24 hours. A start that reused an earlier decision (approveByPolicy is
-- idempotent per programme, repository and commit, and returns whatever decision the proposal already has: an older policy decision or a
-- human one) started a run without adding a counted decision, so the count stayed below the cap while the runs did not.
--
-- From this migration:
-- - every run the autopilot starts is recorded once in autopilot_starts, in the SAME transaction that creates (or first takes over) the run,
--   with the decision it used and whether that decision or run was reused;
-- - the cap counts autopilot_starts rows of the last 24 hours, whatever decision each used;
-- - the database enforces the cap: inserting a start locks the autopilot_control row, recounts and refuses the insert when the switch is off
--   or the cap is reached. Concurrent passes therefore queue on that lock and cannot together exceed the cap; a refused start rolls back the
--   run it would have created.
-- Depends on 0007 (workflow_runs, research_reject_mutation), 0034 (research_target_decisions, research_require_approver) and 0036
-- (autopilot_control). Numbering: 0050 is reserved by the brain stage-4 branch (research mode).

CREATE TABLE autopilot_starts (
  id bigserial PRIMARY KEY,
  workflow_run_id uuid NOT NULL UNIQUE REFERENCES workflow_runs(id),
  decision_id uuid NOT NULL REFERENCES research_target_decisions(id),
  decision_kind text NOT NULL CHECK (decision_kind IN ('human', 'policy')),
  decision_reused boolean NOT NULL,
  run_reused boolean NOT NULL,
  policy_version text NOT NULL CHECK (policy_version ~ '^agentsmith-autopilot/[0-9]{1,4}$'),
  repository text NOT NULL CHECK (repository ~ '^[a-z0-9_.-]{1,100}/[a-z0-9_.-]{1,100}$'),
  commit_sha text NOT NULL CHECK (commit_sha ~ '^[0-9a-f]{40}$'),
  started_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX autopilot_starts_recent ON autopilot_starts (started_at DESC);
COMMENT ON TABLE autopilot_starts IS 'One row per run the autopilot started (or first took over under a reused approval). The daily cap counts these rows; insert is refused when the switch is off or the cap is reached (0051).';
COMMENT ON COLUMN autopilot_starts.decision_reused IS 'true when approveByPolicy returned an existing decision for the proposal instead of recording a new one';
COMMENT ON COLUMN autopilot_starts.run_reused IS 'true when the decision already had a run (started earlier, not by a recorded autopilot start) and the autopilot executed that run';

CREATE FUNCTION autopilot_start_within_cap() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE c record; n integer;
BEGIN
  -- the row lock serialises every start: a concurrent insert waits here until the other transaction ends, then recounts
  SELECT enabled, daily_cap INTO c FROM public.autopilot_control FOR UPDATE;
  IF NOT FOUND OR NOT c.enabled THEN
    RAISE EXCEPTION 'autopilot_off: the autopilot switch is off; no start is recorded' USING ERRCODE = 'check_violation';
  END IF;
  SELECT count(*) INTO n FROM public.autopilot_starts WHERE started_at > now() - interval '24 hours';
  IF n >= c.daily_cap THEN
    RAISE EXCEPTION 'autopilot_cap_reached: % of % runs already started in the last 24 hours', n, c.daily_cap USING ERRCODE = 'check_violation';
  END IF;
  NEW.started_at := now();
  RETURN NEW;
END $$;
CREATE TRIGGER autopilot_starts_cap BEFORE INSERT ON autopilot_starts FOR EACH ROW EXECUTE FUNCTION autopilot_start_within_cap();
CREATE TRIGGER autopilot_starts_approver BEFORE INSERT ON autopilot_starts FOR EACH ROW EXECUTE FUNCTION research_require_approver();
CREATE TRIGGER autopilot_starts_immutable BEFORE UPDATE OR DELETE ON autopilot_starts FOR EACH ROW EXECUTE FUNCTION research_reject_mutation();
CREATE TRIGGER autopilot_starts_no_truncate BEFORE TRUNCATE ON autopilot_starts FOR EACH STATEMENT EXECUTE FUNCTION research_reject_mutation();
