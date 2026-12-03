-- Rollback of the b2 draft. Drops the stored decisions, options and outcomes.
BEGIN;
DROP TABLE IF EXISTS brain_decision_outcomes;
DROP FUNCTION IF EXISTS brain_decision_outcomes_guard();
DROP TABLE IF EXISTS brain_decision_options;
DROP TABLE IF EXISTS brain_decisions;
COMMIT;
