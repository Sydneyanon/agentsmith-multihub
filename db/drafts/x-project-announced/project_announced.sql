-- DRAFT (not a migration; never applied by the migration runner). See README.md in this directory.
-- Adds the verification level 'project_announced' (a bounty announced by the project's own social account) to bounty_programs.
-- 0011 created the column as text with an inline CHECK, so Postgres named it bounty_programs_verification_check.
-- Requires 0011. Existing rows are unaffected (every current value stays allowed).
ALTER TABLE bounty_programs DROP CONSTRAINT bounty_programs_verification_check;
ALTER TABLE bounty_programs ADD CONSTRAINT bounty_programs_verification_check
  CHECK (verification IN ('official_confirmed', 'official_stale', 'community_reported', 'project_announced', 'social_reported', 'unverified', 'conflicting'));
