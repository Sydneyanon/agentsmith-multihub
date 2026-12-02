-- Rollback of 0035_research_approval_signatures.sql: restores exactly the schema before it. The recorded owner signatures are DROPPED,
-- so only roll back a throwaway database, or one whose signatures have been exported first. Run it BEFORE 0034's rollback.
BEGIN;
DROP TABLE IF EXISTS research_approval_signatures;
DROP FUNCTION IF EXISTS research_approval_signatures_guard();
COMMIT;
