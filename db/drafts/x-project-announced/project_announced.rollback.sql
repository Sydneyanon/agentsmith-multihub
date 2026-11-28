-- DRAFT rollback of project_announced.sql. Fails (by design) while any row still holds 'project_announced'; re-resolve those first.
ALTER TABLE bounty_programs DROP CONSTRAINT bounty_programs_verification_check;
ALTER TABLE bounty_programs ADD CONSTRAINT bounty_programs_verification_check
  CHECK (verification IN ('official_confirmed', 'official_stale', 'community_reported', 'social_reported', 'unverified', 'conflicting'));
