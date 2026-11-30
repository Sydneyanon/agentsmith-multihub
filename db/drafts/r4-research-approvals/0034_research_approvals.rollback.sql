-- Rollback of DRAFT 0034_research_approvals.sql: restores exactly the schema before it. Approval records are DROPPED with their tables,
-- so only roll back a throwaway database, or one whose approval history has been exported first. Runs, links and every other row stay.
BEGIN;
-- the monitor's 'proposed' outcome does not exist before 0034: such rows are cleared (the check history in repository_monitor_checks stays)
UPDATE repository_monitors SET last_outcome = NULL WHERE last_outcome = 'proposed';
ALTER TABLE repository_monitors DROP CONSTRAINT repository_monitors_last_outcome_check;
ALTER TABLE repository_monitors ADD CONSTRAINT repository_monitors_last_outcome_check CHECK (last_outcome IS NULL OR last_outcome IN
  ('up_to_date', 'first_scan_queued', 'rescan_queued', 'already_queued', 'unavailable', 'error'));
DROP TRIGGER IF EXISTS workflow_runs_research_approver ON workflow_runs;
DROP TRIGGER IF EXISTS workflow_runs_research_binding ON workflow_runs;
DROP FUNCTION IF EXISTS workflow_runs_guard_research_binding();
DROP TRIGGER IF EXISTS workflow_runs_research_approval ON workflow_runs;
DROP FUNCTION IF EXISTS workflow_runs_require_research_approval();
DROP TABLE IF EXISTS research_run_approvals;
DROP TABLE IF EXISTS research_approver_roles;
DROP FUNCTION IF EXISTS research_require_owner();
DROP FUNCTION IF EXISTS research_run_approvals_guard();
DROP TABLE IF EXISTS research_target_decisions;
DROP FUNCTION IF EXISTS research_target_decisions_guard();
DROP TABLE IF EXISTS research_target_proposals;
DROP FUNCTION IF EXISTS research_require_approver();
DROP FUNCTION IF EXISTS research_is_approver();
COMMIT;
