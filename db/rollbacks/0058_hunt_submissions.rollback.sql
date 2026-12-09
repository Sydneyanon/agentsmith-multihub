-- Rollback of 0058_hunt_submissions.sql: drops hunt_submissions, hunt_submission_events and their guard functions. It REFUSES while any
-- submission or event exists: they are the record of what was sent and what it earned (and the private lessons); export them first,
-- or on a throwaway database drop the rows deliberately.
BEGIN;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM hunt_submissions) OR EXISTS (SELECT 1 FROM hunt_submission_events) THEN
    RAISE EXCEPTION 'rollback of 0058 refused: hunt_submissions holds submissions';
  END IF;
END $$;
DROP TABLE hunt_submission_events;
DROP TABLE hunt_submissions;
DROP FUNCTION hunt_submissions_before_update();
DROP FUNCTION hunt_submissions_before_insert();
DROP FUNCTION hunt_submissions_no_delete();
DROP FUNCTION hunt_submission_events_append_only();
COMMIT;
