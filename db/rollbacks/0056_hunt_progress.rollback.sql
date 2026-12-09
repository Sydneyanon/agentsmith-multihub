-- Rollback of 0056_hunt_progress.sql: drops the hunt_progress table and its guard functions. It REFUSES while any event exists: the
-- events are the record of what the nightly hunt did; export them first, or on a throwaway database drop the rows deliberately.
BEGIN;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM hunt_progress) THEN
    RAISE EXCEPTION 'rollback of 0056 refused: hunt_progress holds events';
  END IF;
END $$;
DROP TABLE hunt_progress;
DROP FUNCTION hunt_progress_before_insert();
DROP FUNCTION hunt_progress_append_only();
COMMIT;
