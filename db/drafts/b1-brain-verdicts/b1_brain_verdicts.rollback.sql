-- Rollback of the b1 draft. Drops the stored verdicts and experience records.
BEGIN;
DROP TABLE IF EXISTS experience_records;
DROP TABLE IF EXISTS lead_verdicts;
COMMIT;
