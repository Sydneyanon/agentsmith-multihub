-- 0055 (X bounty feed and hack notes): Grok's X entries go straight onto the Bounties tab; the owner's only gate is a per-programme
-- "selected for hunting" tick. Grok also posts free-text hack notes. Owner-approved spec of 8 Dec 2026.
-- Rollback: db/rollbacks/0055_x_bounty_feed.rollback.sql (refuses while anything 0055 introduced is recorded). Requires 0011, 0049, 0053.
--
--   * bounty_suggestions (0053) gains the X-feed fields. A new entry is stored with status 'listed': it went through the normal intake
--     at once (an observation of source x-scout; the programme is resolved like any collected listing). No approval step. 'suggested',
--     'approved' and 'rejected' rows from 0053 keep working unchanged. A listed entry can be dismissed by the owner ('dismissed').
--     url (the official link) may now be NULL: an entry with no official link is low trust, its link is shown as plain text only.
--     Several entries may share one source post (nothing is unique on source_url); one entry per official link (url_key stays unique).
--   * trust_level / trust_score are computed by the API from what Grok states (never from a blue tick or business badge):
--     official_link 65 | project_confirmed 60 (the project's own site or docs link to the posting account) | project_unconfirmed 40 |
--     unverified 20 (no official link). Nothing scored 40 or below is ever selected for hunting automatically (bounty_hunt_selections).
--   * bounty_x_sightings: "seen on X, <date>" notes, one per entry, on the programme the entry matched (a programme the collectors
--     already hold, matched by its official link, gets a note instead of a new programme); the newest sighting refreshes freshness.
--   * bounty_hunt_selections: the owner's per-programme "selected for hunting" tick, append-only history (who, when, note). The latest
--     row per programme is the current state. An automatic selection ('auto:<rule>') is refused by the database for trust 40 or below
--     and for any programme that needs a bond; a bond needs the owner's explicit acknowledgement.
--   * bounty_programs.dismissed_*: an entry the owner dismissed that no other source knows is taken off the list (kept, never deleted).
--   * hack_notes: Grok's free-text notes about hacks (grok only, council participant route, 30 a day). Stored as text, never fetched,
--     append-only, one per normalised primary link.
--   * council_participant_tokens.scope gains 'x_scout' (grok only): a token limited to posting bounty entries and hack notes.
-- Nothing here fetches a URL, starts research, hunts, or touches autopilot or research_mode.

-- ----- bounty_suggestions: the X feed -----
ALTER TABLE bounty_suggestions ALTER COLUMN url DROP NOT NULL, ALTER COLUMN url_key DROP NOT NULL;
ALTER TABLE bounty_suggestions
  ADD COLUMN official_link_kind text CHECK (official_link_kind IS NULL OR official_link_kind IN ('platform_listing', 'security_policy', 'project_docs', 'project_site', 'programme_page')),
  ADD COLUMN unverified_link text CHECK (unverified_link IS NULL OR length(unverified_link) BETWEEN 1 AND 2048),
  ADD COLUMN poster_handle text CHECK (poster_handle IS NULL OR poster_handle ~ '^[A-Za-z0-9_]{1,30}$'),
  ADD COLUMN poster_is_project boolean NOT NULL DEFAULT false,
  ADD COLUMN project_account_evidence_url text CHECK (project_account_evidence_url IS NULL OR (length(project_account_evidence_url) <= 2048 AND project_account_evidence_url ~ '^https?://')),
  ADD COLUMN trust_level text CHECK (trust_level IS NULL OR trust_level IN ('official_link', 'project_confirmed', 'project_unconfirmed', 'unverified')),
  ADD COLUMN trust_score smallint CHECK (trust_score IS NULL OR trust_score BETWEEN 0 AND 100),
  ADD COLUMN trust_basis text CHECK (trust_basis IS NULL OR length(trust_basis) <= 600),
  ADD COLUMN payout_model text CHECK (payout_model IS NULL OR payout_model IN ('platform_managed', 'self_hosted')),
  ADD COLUMN bond_required boolean NOT NULL DEFAULT false,
  ADD COLUMN bond_text text CHECK (bond_text IS NULL OR length(bond_text) BETWEEN 1 AND 300),
  ADD COLUMN reward_pool_text text CHECK (reward_pool_text IS NULL OR length(reward_pool_text) <= 200),
  ADD COLUMN code_tags text[] NOT NULL DEFAULT '{}' CHECK (cardinality(code_tags) <= 20),
  ADD COLUMN chains text[] NOT NULL DEFAULT '{}' CHECK (cardinality(chains) <= 20),
  ADD COLUMN match_basis text CHECK (match_basis IS NULL OR match_basis IN ('new_record', 'canonical_key', 'official_link', 'name_exact', 'source_ref')),
  ADD CONSTRAINT bounty_suggestions_trust_pair CHECK ((trust_level IS NULL) = (trust_score IS NULL)),
  ADD CONSTRAINT bounty_suggestions_bond_text CHECK (NOT bond_required OR bond_text IS NOT NULL),
  -- a 0055 entry (trust computed) without an official link must be 'unverified' or a project announcement, never 'official_link'
  ADD CONSTRAINT bounty_suggestions_official_needs_link CHECK (trust_level IS DISTINCT FROM 'official_link' OR url IS NOT NULL);
-- statuses: 0053's three, plus 'listed' (entered the intake directly) and 'dismissed' (a listed entry the owner dismissed)
ALTER TABLE bounty_suggestions DROP CONSTRAINT bounty_suggestions_status_check;
ALTER TABLE bounty_suggestions ADD CONSTRAINT bounty_suggestions_status_check CHECK (status IN ('suggested', 'approved', 'rejected', 'listed', 'dismissed'));
ALTER TABLE bounty_suggestions DROP CONSTRAINT bounty_suggestions_check;
ALTER TABLE bounty_suggestions ADD CONSTRAINT bounty_suggestions_decided CHECK ((status IN ('suggested', 'listed')) = (decided_at IS NULL AND decided_by IS NULL));
ALTER TABLE bounty_suggestions DROP CONSTRAINT bounty_suggestions_check1;
ALTER TABLE bounty_suggestions ADD CONSTRAINT bounty_suggestions_program CHECK (CASE WHEN status IN ('approved', 'listed', 'dismissed') THEN program_id IS NOT NULL ELSE program_id IS NULL END);
-- an entry without an official link is deduplicated on its source post and title
CREATE UNIQUE INDEX bounty_suggestions_no_link_key ON bounty_suggestions (lower(source_url), lower(title)) WHERE url_key IS NULL;

-- the guard (replaces 0053's): the scout's fields never change; suggested -> approved | rejected and listed -> dismissed, once
CREATE OR REPLACE FUNCTION bounty_suggestions_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF (NEW.title, NEW.url, NEW.url_key, NEW.source_url, NEW.platform, NEW.max_reward_text, NEW.scope_summary, NEW.code_url, NEW.deadline, NEW.kind, NEW.needed_capability, NEW.source, NEW.created_by, NEW.created_token, NEW.created_at,
      NEW.official_link_kind, NEW.unverified_link, NEW.poster_handle, NEW.poster_is_project, NEW.project_account_evidence_url, NEW.trust_level, NEW.trust_score, NEW.trust_basis, NEW.payout_model, NEW.bond_required, NEW.bond_text,
      NEW.reward_pool_text, NEW.code_tags, NEW.chains, NEW.match_basis)
     IS DISTINCT FROM (OLD.title, OLD.url, OLD.url_key, OLD.source_url, OLD.platform, OLD.max_reward_text, OLD.scope_summary, OLD.code_url, OLD.deadline, OLD.kind, OLD.needed_capability, OLD.source, OLD.created_by, OLD.created_token, OLD.created_at,
      OLD.official_link_kind, OLD.unverified_link, OLD.poster_handle, OLD.poster_is_project, OLD.project_account_evidence_url, OLD.trust_level, OLD.trust_score, OLD.trust_basis, OLD.payout_model, OLD.bond_required, OLD.bond_text,
      OLD.reward_pool_text, OLD.code_tags, OLD.chains, OLD.match_basis) THEN
    RAISE EXCEPTION 'a bounty suggestion''s submitted fields cannot change' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.status = OLD.status THEN
    IF (NEW.decided_by, NEW.decided_at, NEW.decision_note, NEW.program_id) IS DISTINCT FROM (OLD.decided_by, OLD.decided_at, OLD.decision_note, OLD.program_id) THEN
      RAISE EXCEPTION 'bounty suggestion % is already %', OLD.id, OLD.status USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF NOT ((OLD.status = 'suggested' AND NEW.status IN ('approved', 'rejected')) OR (OLD.status = 'listed' AND NEW.status = 'dismissed')) THEN
    RAISE EXCEPTION 'bounty suggestion % is already % (it cannot become %)', OLD.id, OLD.status, NEW.status USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.status = 'listed' AND NEW.program_id IS DISTINCT FROM OLD.program_id THEN
    RAISE EXCEPTION 'a listed entry keeps its programme when dismissed' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

COMMENT ON TABLE bounty_suggestions IS 'bug bounty / contest entries from the Grok X scout (council participant route, grok only, 50 a day). Since 0055 an entry goes straight into the normal intake (status listed); 0053 rows (suggested / approved / rejected) keep their approve step';
COMMENT ON COLUMN bounty_suggestions.url IS 'the official link (the project''s own page: docs, SECURITY.md, platform listing) as submitted; NULL = no official link (low trust); stored as text, never fetched by the API';
COMMENT ON COLUMN bounty_suggestions.url_key IS 'normalised official link (scheme, lower-case host, no fragment or tracking parameters, no trailing slash): one entry per official link; NULL when there is no official link';
COMMENT ON COLUMN bounty_suggestions.source_url IS 'the X post the entry came from; stored as text, never fetched. Several entries may share one post (a post listing several bounties)';
COMMENT ON COLUMN bounty_suggestions.status IS 'suggested | approved | rejected (0053, owner approval) | listed (0055: entered the intake directly) | dismissed (a listed entry the owner dismissed); a decision is final';
COMMENT ON COLUMN bounty_suggestions.program_id IS 'approved or listed (and dismissed): the programme the entry created or matched through the normal intake (observation of source x-scout)';
COMMENT ON COLUMN bounty_suggestions.official_link_kind IS 'what the official link is, as grok states it: platform_listing | security_policy (e.g. GitHub SECURITY.md) | project_docs | project_site | programme_page; NULL without an official link and on 0053 rows';
COMMENT ON COLUMN bounty_suggestions.unverified_link IS 'a link grok has but that is not an official page (untrusted text): shown as plain text marked unverified, never as a clickable link, never fetched';
COMMENT ON COLUMN bounty_suggestions.poster_handle IS 'the X account that posted it, without @, spelled as given (X handles ignore case; from the post URL unless grok gives it)';
COMMENT ON COLUMN bounty_suggestions.poster_is_project IS 'grok says the post is the project announcing its own bounty';
COMMENT ON COLUMN bounty_suggestions.project_account_evidence_url IS 'the page on the project''s own website or docs that links to the posting X account (grok supplies it as text; never fetched); a blue tick or business badge alone never counts';
COMMENT ON COLUMN bounty_suggestions.trust_level IS 'computed when stored: official_link (an official link, whoever posted) | project_confirmed (own announcement, the project''s site links the account) | project_unconfirmed | unverified (no official link); NULL on 0053 rows';
COMMENT ON COLUMN bounty_suggestions.trust_score IS 'the trust level as a number (official_link 65, project_confirmed 60, project_unconfirmed 40, unverified 20); 40 or below is never hunted automatically';
COMMENT ON COLUMN bounty_suggestions.trust_basis IS 'why this trust level, in plain words';
COMMENT ON COLUMN bounty_suggestions.payout_model IS 'platform_managed (a bounty platform such as Immunefi referees and pays) | self_hosted (the project pays itself, e.g. by email or SECURITY.md, no referee); NULL = not stated';
COMMENT ON COLUMN bounty_suggestions.bond_required IS 'true when a deposit or bond must be put up to submit a report (money at risk: always the owner''s decision)';
COMMENT ON COLUMN bounty_suggestions.bond_text IS 'the deposit or bond as stated (e.g. "1337 SAFE"); required when bond_required';
COMMENT ON COLUMN bounty_suggestions.reward_pool_text IS 'the reward pool of a contest as written, when there is one (the maximum reward stays in max_reward_text)';
COMMENT ON COLUMN bounty_suggestions.code_tags IS 'kind of code in scope as grok tags it (e.g. solidity, rust, lending, bridge); matched against hack notes';
COMMENT ON COLUMN bounty_suggestions.chains IS 'chains in scope as stated';
COMMENT ON COLUMN bounty_suggestions.match_basis IS 'how the intake matched the entry to a programme: new_record | canonical_key (a platform listing the collectors hold) | official_link (same normalised official link) | name_exact | source_ref';

-- ----- "seen on X" notes -----
CREATE TABLE bounty_x_sightings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  program_id uuid NOT NULL REFERENCES bounty_programs(id),
  suggestion_id uuid NOT NULL REFERENCES bounty_suggestions(id),
  source_url text NOT NULL CHECK (length(source_url) BETWEEN 1 AND 2048 AND source_url ~ '^https?://'),
  matched_existing boolean NOT NULL,
  seen_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX bounty_x_sightings_program_idx ON bounty_x_sightings (program_id, seen_at DESC);
CREATE FUNCTION bounty_x_sightings_append_only() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN RAISE EXCEPTION 'bounty_x_sightings is append-only' USING ERRCODE = 'check_violation'; END $$;
CREATE TRIGGER bounty_x_sightings_no_change BEFORE UPDATE OR DELETE ON bounty_x_sightings FOR EACH ROW EXECUTE FUNCTION bounty_x_sightings_append_only();
COMMENT ON TABLE bounty_x_sightings IS '"seen on X, <date>" notes: one row each time an X entry lands on a programme; the newest refreshes the programme''s freshness in bounty-rank/3; append-only';
COMMENT ON COLUMN bounty_x_sightings.id IS 'sighting id';
COMMENT ON COLUMN bounty_x_sightings.program_id IS 'the programme the entry landed on';
COMMENT ON COLUMN bounty_x_sightings.suggestion_id IS 'the X entry (bounty_suggestions.id)';
COMMENT ON COLUMN bounty_x_sightings.source_url IS 'the X post it was seen in; stored as text, never fetched';
COMMENT ON COLUMN bounty_x_sightings.matched_existing IS 'true when the programme already existed before this entry (e.g. collected from Immunefi, Sherlock or HackenProof): no new programme was made';
COMMENT ON COLUMN bounty_x_sightings.seen_at IS 'when the hub stored the sighting (the date shown as "seen on X")';

-- ----- the owner's hunt tick -----
CREATE TABLE bounty_hunt_selections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  program_id uuid NOT NULL REFERENCES bounty_programs(id),
  selected boolean NOT NULL,
  decided_by text NOT NULL CHECK (decided_by = 'operator' OR decided_by ~ '^auto:[a-z0-9-]{1,60}$'),
  decided_at timestamptz NOT NULL DEFAULT now(),
  note text CHECK (note IS NULL OR (length(note) <= 300 AND note !~ '[\r\n]')),
  trust_score numeric CHECK (trust_score IS NULL OR trust_score BETWEEN 0 AND 100),
  bond_required boolean NOT NULL DEFAULT false,
  bond_acknowledged boolean NOT NULL DEFAULT false,
  -- a bond is money: selecting a programme that needs one needs the owner's explicit acknowledgement
  CONSTRAINT bounty_hunt_selections_bond CHECK (NOT (selected AND bond_required) OR bond_acknowledged),
  -- an automatic rule may select only above trust 40 and never a programme that needs a bond (the owner's tick is the only other way)
  CONSTRAINT bounty_hunt_selections_auto_guard CHECK (decided_by = 'operator' OR NOT selected OR (trust_score IS NOT NULL AND trust_score > 40 AND NOT bond_required))
);
CREATE INDEX bounty_hunt_selections_program_idx ON bounty_hunt_selections (program_id, decided_at DESC);
CREATE FUNCTION bounty_hunt_selections_append_only() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN RAISE EXCEPTION 'bounty_hunt_selections is append-only: record a new selection instead' USING ERRCODE = 'check_violation'; END $$;
CREATE TRIGGER bounty_hunt_selections_no_change BEFORE UPDATE OR DELETE ON bounty_hunt_selections FOR EACH ROW EXECUTE FUNCTION bounty_hunt_selections_append_only();
COMMENT ON TABLE bounty_hunt_selections IS 'the owner''s "selected for hunting" tick per programme, append-only history; the latest row per programme is the current state; the hunting loop reads the selected ones (GET /v1/bounties/hunting)';
COMMENT ON COLUMN bounty_hunt_selections.id IS 'row id';
COMMENT ON COLUMN bounty_hunt_selections.program_id IS 'the programme (bounty_programs.id)';
COMMENT ON COLUMN bounty_hunt_selections.selected IS 'true = selected for hunting, false = unselected';
COMMENT ON COLUMN bounty_hunt_selections.decided_by IS 'operator (the owner''s tick) or auto:<rule> (an automatic rule; refused at trust 40 or below and for a bond)';
COMMENT ON COLUMN bounty_hunt_selections.decided_at IS 'when it was set or unset';
COMMENT ON COLUMN bounty_hunt_selections.note IS 'optional one-line note';
COMMENT ON COLUMN bounty_hunt_selections.trust_score IS 'the programme''s trust (credibility under the current scoring) when the decision was made';
COMMENT ON COLUMN bounty_hunt_selections.bond_required IS 'the programme needed a deposit or bond to submit when the decision was made';
COMMENT ON COLUMN bounty_hunt_selections.bond_acknowledged IS 'the owner confirmed the bond is his decision (required to select a programme that needs a bond)';

-- ----- dismissed X entries leave the list -----
ALTER TABLE bounty_programs
  ADD COLUMN dismissed_at timestamptz,
  ADD COLUMN dismissed_by text CHECK (dismissed_by IS NULL OR dismissed_by = 'operator'),
  ADD COLUMN dismissed_note text CHECK (dismissed_note IS NULL OR (length(dismissed_note) <= 300 AND dismissed_note !~ '[\r\n]')),
  ADD CONSTRAINT bounty_programs_dismissed CHECK ((dismissed_at IS NULL) = (dismissed_by IS NULL));
COMMENT ON COLUMN bounty_programs.dismissed_at IS 'set when the owner dismissed the only X entry of a programme no other source knows: it leaves the Bounties list (kept, never deleted)';
COMMENT ON COLUMN bounty_programs.dismissed_by IS 'who dismissed it (the operator)';
COMMENT ON COLUMN bounty_programs.dismissed_note IS 'the owner''s optional one-line reason';

-- ----- hack notes -----
CREATE TABLE hack_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  primary_url text NOT NULL CHECK (length(primary_url) BETWEEN 1 AND 2048 AND primary_url ~ '^https?://'),
  url_key text NOT NULL UNIQUE CHECK (length(url_key) BETWEEN 1 AND 2048),
  other_urls text[] NOT NULL DEFAULT '{}' CHECK (cardinality(other_urls) <= 10),
  hack_date date NOT NULL CHECK (hack_date >= DATE '2000-01-01'),
  protocol text NOT NULL CHECK (length(protocol) BETWEEN 1 AND 200),
  amount_lost_text text NOT NULL CHECK (length(amount_lost_text) <= 200),
  amount_lost_usd numeric CHECK (amount_lost_usd IS NULL OR amount_lost_usd >= 0),
  what_went_wrong text NOT NULL CHECK (length(what_went_wrong) BETWEEN 1 AND 4000),
  bug_type text NOT NULL CHECK (length(bug_type) BETWEEN 1 AND 200),
  code_kinds text[] NOT NULL DEFAULT '{}' CHECK (cardinality(code_kinds) <= 20),
  vulnerable_code_url text CHECK (vulnerable_code_url IS NULL OR (length(vulnerable_code_url) <= 2048 AND vulnerable_code_url ~ '^https?://')),
  exploit_tx_url text CHECK (exploit_tx_url IS NULL OR (length(exploit_tx_url) <= 2048 AND exploit_tx_url ~ '^https?://')),
  created_by text NOT NULL CHECK (created_by = 'grok'),
  created_token uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX hack_notes_date_idx ON hack_notes (hack_date DESC);
CREATE INDEX hack_notes_created_idx ON hack_notes (created_by, created_at DESC);
CREATE FUNCTION hack_notes_append_only() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN RAISE EXCEPTION 'hack_notes is append-only' USING ERRCODE = 'check_violation'; END $$;
CREATE TRIGGER hack_notes_no_change BEFORE UPDATE OR DELETE ON hack_notes FOR EACH ROW EXECUTE FUNCTION hack_notes_append_only();
COMMENT ON TABLE hack_notes IS 'free-text notes about hacks from Grok (council participant route, grok only, 30 a day); stored as text, never fetched; append-only; one per normalised primary link; read by the owner (Bounties -> Hacks) and used for the bounty-rank/3 hack boost';
COMMENT ON COLUMN hack_notes.id IS 'note id';
COMMENT ON COLUMN hack_notes.primary_url IS 'the main link about the hack (post-mortem, news, X post); stored as text, never fetched';
COMMENT ON COLUMN hack_notes.url_key IS 'normalised primary_url (scheme, lower-case host, no fragment or tracking parameters, no trailing slash): one note per hack link';
COMMENT ON COLUMN hack_notes.other_urls IS 'further links (at most 10); stored as text, never fetched';
COMMENT ON COLUMN hack_notes.hack_date IS 'the date of the hack, as grok states it';
COMMENT ON COLUMN hack_notes.protocol IS 'the protocol that was hacked (untrusted text)';
COMMENT ON COLUMN hack_notes.amount_lost_text IS 'amount lost as written (e.g. "$3.2M", "1,200 ETH")';
COMMENT ON COLUMN hack_notes.amount_lost_usd IS 'amount lost in US dollars, parsed from amount_lost_text only when it states dollars; NULL otherwise';
COMMENT ON COLUMN hack_notes.what_went_wrong IS 'a paragraph on what went wrong (untrusted text, shown as text)';
COMMENT ON COLUMN hack_notes.bug_type IS 'grok''s guess of the bug type, free text';
COMMENT ON COLUMN hack_notes.code_kinds IS 'optional "kind of code" tags (e.g. solidity, lending, bridge); a programme with a matching category, technology or tag gets the hack boost for 60 days after the hack date';
COMMENT ON COLUMN hack_notes.vulnerable_code_url IS 'link to the vulnerable code, when known; stored as text, never fetched';
COMMENT ON COLUMN hack_notes.exploit_tx_url IS 'link to the exploit transaction, when known; stored as text, never fetched';
COMMENT ON COLUMN hack_notes.created_by IS 'always grok';
COMMENT ON COLUMN hack_notes.created_token IS 'id of the council participant token used (council_participant_tokens.id; no foreign key, so the council rolls back independently)';
COMMENT ON COLUMN hack_notes.created_at IS 'when the hub stored it; the 30-a-day limit counts rows of the last 24 hours';

-- ----- a narrow participant token scope for Grok's X scout -----
ALTER TABLE council_participant_tokens DROP CONSTRAINT council_participant_tokens_scope_check;
ALTER TABLE council_participant_tokens ADD CONSTRAINT council_participant_tokens_scope_check CHECK (scope IN ('council_post', 'x_scout'));
ALTER TABLE council_participant_tokens ADD CONSTRAINT council_participant_tokens_x_scout_grok CHECK (scope <> 'x_scout' OR participant = 'grok');
COMMENT ON COLUMN council_participant_tokens.scope IS 'council_post (read the threads it may see, post as that participant, and the participant routes of its participant) | x_scout (grok only, 0055: exactly POST bounty-suggestions and POST hack-notes, nothing else)';
