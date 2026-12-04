-- Rollback of 0050_research_mode.sql: restores exactly the schema before it. The research mode and its change history are DROPPED, and
-- with them the database-level collection-only guard: only roll back a throwaway database, or one whose history has been exported.
BEGIN;
DROP TRIGGER IF EXISTS workflow_runs_research_mode ON workflow_runs;
DROP TRIGGER IF EXISTS workflow_steps_research_mode ON workflow_steps;
DO $$ BEGIN IF to_regclass('public.autopilot_control') IS NOT NULL THEN EXECUTE 'DROP TRIGGER IF EXISTS autopilot_control_research_mode ON autopilot_control'; END IF; END $$;
DROP FUNCTION IF EXISTS research_mode_guard_run();
DROP FUNCTION IF EXISTS research_mode_guard_step();
DROP FUNCTION IF EXISTS research_mode_guard_autopilot();
DROP TABLE IF EXISTS research_mode_changes;
DROP TABLE IF EXISTS research_mode;
DROP FUNCTION IF EXISTS research_execution_allowed();
DROP FUNCTION IF EXISTS research_mode_log();
DROP FUNCTION IF EXISTS research_mode_immutable();
DROP FUNCTION IF EXISTS research_mode_require_owner();
COMMIT;
