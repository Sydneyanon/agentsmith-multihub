-- Rollback of DRAFT 0049_council.sql: restores exactly the schema before it. Every Council record (threads, messages, events,
-- settings, participant tokens and their revocations) is DROPPED with its table, so only roll back a throwaway database, or one whose
-- Council history has been exported first. 0049 references no pre-existing table, so no other row or object is touched.
BEGIN;
DROP VIEW IF EXISTS council_thread_state;
DROP TABLE IF EXISTS council_messages;
DROP FUNCTION IF EXISTS council_messages_after_summary();
DROP FUNCTION IF EXISTS council_messages_guard();
DROP TABLE IF EXISTS council_settings;
DROP TABLE IF EXISTS council_thread_events;
DROP TABLE IF EXISTS council_threads;
DROP TABLE IF EXISTS council_token_revocations;
DROP TABLE IF EXISTS council_participant_tokens;
DROP FUNCTION IF EXISTS council_reject_mutation();
COMMIT;
