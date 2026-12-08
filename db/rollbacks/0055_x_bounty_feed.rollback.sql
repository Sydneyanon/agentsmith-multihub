-- Rollback of 0055_x_bounty_feed.sql: restores 0053's bounty_suggestions and 0049's token scope, drops the sightings, hunt-selection
-- and hack-note tables and the dismissed columns. It REFUSES while anything 0055 introduced is recorded: an entry stored under the
-- 0055 rules (listed, dismissed, or with a computed trust), a sighting, a hunt selection, a hack note, a dismissed programme or an
-- x_scout token (tokens are immutable). Export them first, or roll back on a throwaway database.
BEGIN;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM bounty_suggestions WHERE status IN ('listed', 'dismissed') OR trust_level IS NOT NULL OR url IS NULL) THEN
    RAISE EXCEPTION 'rollback of 0055 refused: bounty_suggestions holds entries stored under 0055';
  END IF;
  IF EXISTS (SELECT 1 FROM bounty_x_sightings) OR EXISTS (SELECT 1 FROM bounty_hunt_selections) OR EXISTS (SELECT 1 FROM hack_notes) THEN
    RAISE EXCEPTION 'rollback of 0055 refused: sightings, hunt selections or hack notes are recorded';
  END IF;
  IF EXISTS (SELECT 1 FROM bounty_programs WHERE dismissed_at IS NOT NULL) THEN
    RAISE EXCEPTION 'rollback of 0055 refused: a programme is dismissed';
  END IF;
  IF EXISTS (SELECT 1 FROM council_participant_tokens WHERE scope = 'x_scout') THEN
    RAISE EXCEPTION 'rollback of 0055 refused: an x_scout participant token exists';
  END IF;
END $$;

DROP TABLE hack_notes;
DROP FUNCTION hack_notes_append_only();
DROP TABLE bounty_hunt_selections;
DROP FUNCTION bounty_hunt_selections_append_only();
DROP TABLE bounty_x_sightings;
DROP FUNCTION bounty_x_sightings_append_only();

ALTER TABLE bounty_programs DROP CONSTRAINT bounty_programs_dismissed, DROP COLUMN dismissed_note, DROP COLUMN dismissed_by, DROP COLUMN dismissed_at;

ALTER TABLE council_participant_tokens DROP CONSTRAINT council_participant_tokens_x_scout_grok;
ALTER TABLE council_participant_tokens DROP CONSTRAINT council_participant_tokens_scope_check;
ALTER TABLE council_participant_tokens ADD CONSTRAINT council_participant_tokens_scope_check CHECK (scope = 'council_post');
COMMENT ON COLUMN council_participant_tokens.scope IS NULL;

DROP INDEX bounty_suggestions_no_link_key;
ALTER TABLE bounty_suggestions DROP CONSTRAINT bounty_suggestions_program;
ALTER TABLE bounty_suggestions ADD CONSTRAINT bounty_suggestions_check1 CHECK ((status = 'approved') = (program_id IS NOT NULL));
ALTER TABLE bounty_suggestions DROP CONSTRAINT bounty_suggestions_decided;
ALTER TABLE bounty_suggestions ADD CONSTRAINT bounty_suggestions_check CHECK ((status = 'suggested') = (decided_at IS NULL AND decided_by IS NULL));
ALTER TABLE bounty_suggestions DROP CONSTRAINT bounty_suggestions_status_check;
ALTER TABLE bounty_suggestions ADD CONSTRAINT bounty_suggestions_status_check CHECK (status IN ('suggested', 'approved', 'rejected'));
ALTER TABLE bounty_suggestions DROP CONSTRAINT bounty_suggestions_trust_pair, DROP CONSTRAINT bounty_suggestions_bond_text, DROP CONSTRAINT bounty_suggestions_official_needs_link,
  DROP COLUMN official_link_kind, DROP COLUMN unverified_link, DROP COLUMN poster_handle, DROP COLUMN poster_is_project, DROP COLUMN project_account_evidence_url,
  DROP COLUMN trust_level, DROP COLUMN trust_score, DROP COLUMN trust_basis, DROP COLUMN payout_model, DROP COLUMN bond_required, DROP COLUMN bond_text,
  DROP COLUMN reward_pool_text, DROP COLUMN code_tags, DROP COLUMN chains, DROP COLUMN match_basis;
ALTER TABLE bounty_suggestions ALTER COLUMN url SET NOT NULL, ALTER COLUMN url_key SET NOT NULL;

-- 0053's guard, verbatim
CREATE OR REPLACE FUNCTION bounty_suggestions_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF OLD.status <> 'suggested' THEN RAISE EXCEPTION 'bounty suggestion % is already %', OLD.id, OLD.status USING ERRCODE = 'check_violation'; END IF;
  IF (NEW.title, NEW.url, NEW.url_key, NEW.source_url, NEW.platform, NEW.max_reward_text, NEW.scope_summary, NEW.code_url, NEW.deadline, NEW.kind, NEW.needed_capability, NEW.source, NEW.created_by, NEW.created_token, NEW.created_at)
     IS DISTINCT FROM (OLD.title, OLD.url, OLD.url_key, OLD.source_url, OLD.platform, OLD.max_reward_text, OLD.scope_summary, OLD.code_url, OLD.deadline, OLD.kind, OLD.needed_capability, OLD.source, OLD.created_by, OLD.created_token, OLD.created_at) THEN
    RAISE EXCEPTION 'a bounty suggestion''s submitted fields cannot change' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
COMMENT ON TABLE bounty_suggestions IS 'bug bounty / contest announcements suggested by the Grok X scout (council participant route, grok only, 50 a day); nothing is fetched or hunted until the owner approves one';
COMMENT ON COLUMN bounty_suggestions.url IS 'the programme or contest URL as submitted; stored as text, never fetched by the API';
COMMENT ON COLUMN bounty_suggestions.url_key IS 'normalised url (scheme, lower-case host, no fragment or tracking parameters, no trailing slash): one suggestion per URL';
COMMENT ON COLUMN bounty_suggestions.source_url IS 'where the scout saw it (an X post URL); stored as text, never fetched';
COMMENT ON COLUMN bounty_suggestions.status IS 'suggested | approved | rejected; only the owner decides, and a decision is final';
COMMENT ON COLUMN bounty_suggestions.program_id IS 'approved: the programme the approval created or matched through the normal intake (observation of source x-scout)';
COMMIT;
