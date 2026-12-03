-- 0036: policy approvals (the autopilot). Owner decision 2026-12-03: "We source the bounties, we run them through the pipeline. I don't
-- really want to approve anything. Maybe a sanity check that can be automated." A recorded, versioned policy may now approve research
-- of a bounty proposal, in place of a human, under the same database guards as 0034:
-- - the decision is still a row in research_target_decisions, bound to one proposal, one repository and one EXACT commit, and expires;
-- - only the autopilot may record a policy decision (decided_by 'agentsmith-autopilot/<n>'), only for bounty proposals, only at an exact
--   commit, and only with passive stages (no Slither, no dependency fetch): structural analysis, challenge and dossier;
-- - one run per approval and the approval-required trigger on repository_research runs are unchanged (0034);
-- - every policy verdict, pass or fail, is kept append-only with each rule's result (research_policy_verdicts);
-- - the owner controls the autopilot (on/off, daily cap) through autopilot_control, which starts OFF, and every change is logged.
-- Submitting a report stays a human act: nothing here touches submissions.
-- Numbering: 0035-0039 were reserved for the knowledge library, which used none yet besides 0035 (signatures); see the plan's note.

ALTER TABLE research_target_decisions DROP CONSTRAINT research_target_decisions_decided_by_kind_check;
ALTER TABLE research_target_decisions ADD CONSTRAINT research_target_decisions_decided_by_kind_check CHECK (decided_by_kind IN ('human', 'policy'));
ALTER TABLE research_target_decisions ADD CONSTRAINT research_target_decisions_policy_scope CHECK (
  decided_by_kind <> 'policy' OR (
    decided_by ~ '^agentsmith-autopilot/[0-9]{1,4}$'
    AND kind = 'bounty_proposal'
    AND commit_binding = 'exact_commit'
    AND COALESCE(stages->>'slither_scan', 'false') = 'false'
    AND COALESCE(stages->>'dependencies', 'false') = 'false'
    AND COALESCE(stages->>'apex_shadow', 'false') = 'false'
  ));

CREATE TABLE research_policy_verdicts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  policy_version text NOT NULL CHECK (policy_version ~ '^agentsmith-autopilot/[0-9]{1,4}$'),
  bounty_program_id uuid NOT NULL REFERENCES bounty_programs(id),
  repository text NOT NULL CHECK (repository ~ '^[a-z0-9_.-]{1,100}/[a-z0-9_.-]{1,100}$'),
  commit_sha text CHECK (commit_sha IS NULL OR commit_sha ~ '^[0-9a-f]{40}$'),
  verdict text NOT NULL CHECK (verdict IN ('pass', 'fail')),
  rules jsonb NOT NULL CHECK (jsonb_typeof(rules) = 'array' AND jsonb_array_length(rules) >= 1),
  research_score numeric NOT NULL CHECK (research_score >= 0),
  score_components jsonb NOT NULL CHECK (jsonb_typeof(score_components) = 'object'),
  decision_id uuid REFERENCES research_target_decisions(id),
  evaluated_at timestamptz NOT NULL DEFAULT now(),
  verdict_sha256 text NOT NULL CHECK (verdict_sha256 ~ '^[0-9a-f]{64}$'),
  CHECK ((verdict = 'pass') = (decision_id IS NOT NULL))
);
CREATE INDEX research_policy_verdicts_recent ON research_policy_verdicts (evaluated_at DESC);
CREATE INDEX research_policy_verdicts_program ON research_policy_verdicts (bounty_program_id);
CREATE TRIGGER research_policy_verdicts_approver BEFORE INSERT ON research_policy_verdicts FOR EACH ROW EXECUTE FUNCTION research_require_approver();
CREATE TRIGGER research_policy_verdicts_immutable BEFORE UPDATE OR DELETE ON research_policy_verdicts FOR EACH ROW EXECUTE FUNCTION research_reject_mutation();
CREATE TRIGGER research_policy_verdicts_no_truncate BEFORE TRUNCATE ON research_policy_verdicts FOR EACH STATEMENT EXECUTE FUNCTION research_require_approver();

-- the owner's switch: one row, OFF until the owner turns it on; every change appended to autopilot_control_changes
CREATE TABLE autopilot_control (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  enabled boolean NOT NULL,
  daily_cap integer NOT NULL CHECK (daily_cap BETWEEN 0 AND 50),
  changed_by text NOT NULL CHECK (length(changed_by) BETWEEN 1 AND 200),
  changed_at timestamptz NOT NULL DEFAULT now(),
  note text CHECK (note IS NULL OR length(note) <= 500)
);
CREATE TABLE autopilot_control_changes (
  id bigserial PRIMARY KEY,
  enabled boolean NOT NULL, daily_cap integer NOT NULL, changed_by text NOT NULL, changed_at timestamptz NOT NULL, note text
);
CREATE FUNCTION autopilot_control_log() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  INSERT INTO public.autopilot_control_changes (enabled, daily_cap, changed_by, changed_at, note) VALUES (NEW.enabled, NEW.daily_cap, NEW.changed_by, NEW.changed_at, NEW.note);
  RETURN NEW;
END $$;
CREATE TRIGGER autopilot_control_logged AFTER INSERT OR UPDATE ON autopilot_control FOR EACH ROW EXECUTE FUNCTION autopilot_control_log();
CREATE TRIGGER autopilot_control_no_delete BEFORE DELETE ON autopilot_control FOR EACH ROW EXECUTE FUNCTION research_reject_mutation();
CREATE TRIGGER autopilot_control_changes_immutable BEFORE UPDATE OR DELETE ON autopilot_control_changes FOR EACH ROW EXECUTE FUNCTION research_reject_mutation();
INSERT INTO autopilot_control (enabled, daily_cap, changed_by, note) VALUES (false, 5, 'migration 0036', 'off until the owner turns it on');
