-- Rollback of 0054_hunt_reports.sql: drops the hunt_reports table and its guard functions. It REFUSES while any report exists: the
-- reports are the owner's record of unsubmitted findings; export them first, or on a throwaway database drop the rows deliberately.
BEGIN;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM hunt_reports) THEN
    RAISE EXCEPTION 'rollback of 0054 refused: hunt_reports holds reports';
  END IF;
END $$;
DROP TABLE hunt_reports;
DROP FUNCTION hunt_reports_before_insert();
DROP FUNCTION hunt_reports_append_only();
COMMIT;
