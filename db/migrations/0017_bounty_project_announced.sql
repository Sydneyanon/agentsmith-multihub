-- Verification level 'project_announced': a bounty announced by the project's own social account (owner-approved 2026-11-28;
-- promoted from db/drafts/x-project-announced). ADDITIVE ONLY, requires 0011:
--  1. the verification CHECK is widened (every existing value stays allowed, so no existing row and no older code is affected);
--  2. two NULLable columns hold the strength (likely / confirmed) and its evidence (reason text, basis, observation, account link).
--     They are meaningful only while verification = 'project_announced'; older code never writes them, so there is deliberately no
--     check tying them to `verification` (an older API re-resolving a row to social_reported must still be able to write it).
-- Nothing is backfilled: existing records keep their verification until a new observation or a recorded operator action re-resolves
-- them (apps/api/src/bounties/resolve.ts, "no silent upgrade"). Rollback: db/rollbacks/0017_bounty_project_announced.rollback.sql.
-- Ships only in a release the owner approves (scripts/hub-image.sh, deploy/next-release.json); never applied by hand.
ALTER TABLE bounty_programs DROP CONSTRAINT bounty_programs_verification_check;
ALTER TABLE bounty_programs ADD CONSTRAINT bounty_programs_verification_check
  CHECK (verification IN ('official_confirmed', 'official_stale', 'community_reported', 'project_announced', 'social_reported', 'unverified', 'conflicting'));
ALTER TABLE bounty_programs ADD COLUMN verification_strength text
  CONSTRAINT bounty_programs_verification_strength_check CHECK (verification_strength IN ('likely', 'confirmed'));
ALTER TABLE bounty_programs ADD COLUMN verification_evidence jsonb;
