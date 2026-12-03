-- Rollback of 0036_research_policy_approvals.sql: restores exactly the schema before it. The recorded policy verdicts, the autopilot
-- switch and its change log are DROPPED, and any policy decision must be removed first (the restored CHECK refuses them): only roll back a
-- throwaway database, or one whose records have been exported. Run it BEFORE 0035's and 0034's rollbacks.
BEGIN;
DROP TABLE IF EXISTS autopilot_control_changes;
DROP TABLE IF EXISTS autopilot_control;
DROP FUNCTION IF EXISTS autopilot_control_log();
DROP TABLE IF EXISTS research_policy_verdicts;
ALTER TABLE research_target_decisions DROP CONSTRAINT IF EXISTS research_target_decisions_policy_scope;
ALTER TABLE research_target_decisions DROP CONSTRAINT IF EXISTS research_target_decisions_decided_by_kind_check;
ALTER TABLE research_target_decisions ADD CONSTRAINT research_target_decisions_decided_by_kind_check CHECK (decided_by_kind = 'human');
COMMIT;
