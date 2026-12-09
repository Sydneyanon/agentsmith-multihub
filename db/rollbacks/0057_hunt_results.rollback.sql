-- Rollback of 0057_hunt_results.sql: drops hunt_results, hunt_result_posts and their guard functions. It REFUSES while any result or
-- post exists: they are the record of what the nightly hunts scored; export them first, or on a throwaway database drop the rows
-- deliberately.
BEGIN;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM hunt_results) OR EXISTS (SELECT 1 FROM hunt_result_posts) THEN
    RAISE EXCEPTION 'rollback of 0057 refused: hunt_results holds results';
  END IF;
END $$;
DROP TABLE hunt_results;
DROP TABLE hunt_result_posts;
DROP FUNCTION hunt_results_before_update();
DROP FUNCTION hunt_results_no_delete();
DROP FUNCTION hunt_result_posts_append_only();
COMMIT;
