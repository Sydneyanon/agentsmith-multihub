-- Rollback of 0051_autopilot_starts.sql: restores exactly the schema before it. The recorded autopilot starts are DROPPED: only roll back a
-- throwaway database, or one whose records have been exported. The cap then counts policy decisions again (the pre-0051 behaviour, which
-- misses starts under a reused decision). Run it BEFORE 0036's rollback.
BEGIN;
DROP TABLE IF EXISTS autopilot_starts;
DROP FUNCTION IF EXISTS autopilot_start_within_cap();
COMMIT;
