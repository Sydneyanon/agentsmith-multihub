-- Rollback of 0053_bounty_suggestions.sql: drops the suggestions and scout-run tables and their guards. It REFUSES while an approved suggestion's
-- observation exists (source x-scout): observations are part of a programme's record; on a throwaway database, roll back 0011 instead.
BEGIN;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM bounty_observations WHERE source_key = 'x-scout') THEN
    RAISE EXCEPTION 'rollback of 0053 refused: approved suggestions are recorded as x-scout observations';
  END IF;
END $$;
DROP TABLE bounty_scout_runs;
DROP FUNCTION bounty_scout_runs_append_only();
DROP TABLE bounty_suggestions;
DROP FUNCTION bounty_suggestions_guard();
DROP FUNCTION bounty_suggestions_no_delete();
DELETE FROM bounty_sources WHERE source_key = 'x-scout';
COMMIT;
