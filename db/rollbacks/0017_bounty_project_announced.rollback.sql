-- Rollback of 0017_bounty_project_announced.sql. Restores exactly the 0011 verification CHECK and drops the two columns 0017 added.
-- Rows already holding 'project_announced' cannot satisfy the restored CHECK. By default the rollback REFUSES (raises, changes
-- nothing) while any such row exists. To roll back anyway, the operator opts in, in the same session, with
--     SET agentsmith.rollback_0017 = 'map_to_social_reported';
-- and each such row is then mapped back to 'social_reported' (the level it had before 0017), with one bounty_program_changes row per
-- programme recording old 'project_announced' -> new 'social_reported' (source 'operator', field 'verification'). Nothing else is
-- touched: observations (their fields keep posterHandle / attributionRules, which older code ignores), history and every score row
-- stay. The strength and evidence columns are dropped; the evidence is also in bounty_program_changes ('verificationEvidence') and is
-- re-derived from the observations if 0017 is applied again.
BEGIN;
DO $$
DECLARE n integer; mode text := current_setting('agentsmith.rollback_0017', true);
BEGIN
  SELECT count(*) INTO n FROM bounty_programs WHERE verification = 'project_announced';
  IF n > 0 AND coalesce(mode, '') <> 'map_to_social_reported' THEN
    RAISE EXCEPTION 'rollback of 0017 refused: % programme(s) hold verification project_announced (SET agentsmith.rollback_0017 = ''map_to_social_reported'' to map them back, recorded in bounty_program_changes)', n;
  END IF;
  IF n > 0 THEN
    INSERT INTO bounty_program_changes (program_id, field, old_value, new_value, source_key)
      SELECT id, 'verification', '"project_announced"'::jsonb, '"social_reported"'::jsonb, 'operator' FROM bounty_programs WHERE verification = 'project_announced';
    UPDATE bounty_programs SET verification = 'social_reported' WHERE verification = 'project_announced';
  END IF;
END $$;
ALTER TABLE bounty_programs DROP COLUMN verification_evidence;
ALTER TABLE bounty_programs DROP COLUMN verification_strength;
ALTER TABLE bounty_programs DROP CONSTRAINT bounty_programs_verification_check;
ALTER TABLE bounty_programs ADD CONSTRAINT bounty_programs_verification_check
  CHECK (verification IN ('official_confirmed', 'official_stale', 'community_reported', 'social_reported', 'unverified', 'conflicting'));
DELETE FROM schema_migrations WHERE name = '0017_bounty_project_announced.sql';
COMMIT;
