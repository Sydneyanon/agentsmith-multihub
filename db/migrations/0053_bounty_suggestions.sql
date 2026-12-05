-- 0053 (Suggested bounties): Grok's X scout proposes bug bounty and contest announcements; the owner approves or dismisses each one.
-- Rollback: db/rollbacks/0053_bounty_suggestions.rollback.sql. Requires 0011 (bounty_sources, bounty_programs). created_token records the 0049 participant token id without a foreign key, so the council can still be rolled back on its own.
--
--   * a suggestion is only a row here (status 'suggested', source 'x-scout'): it is not a programme, nothing collects, fetches or hunts it;
--   * it is written through the council participant route POST /v1/council/participant/bounty-suggestions, by grok only, at most 50 a day;
--   * URLs are stored as text and never fetched by the API (no SSRF surface);
--   * one row per URL (url_key, the normalised URL, is unique);
--   * only the owner decides: 'approved' hands it to the normal intake (an observation of source 'x-scout', then the programme is
--     resolved like any collected listing); 'rejected' keeps the row with an optional one-line reason, which grok reads back
--     (GET on the same participant route) so the scout learns what the owner does not want. A decision is final.
--   * bounty_scout_runs: the scout's own run log (POST /v1/council/participant/scout-runs, grok only), shown on the hub's Scout panel.
--   * needed_capability is set by the scout; whether an engine covers it is computed when read (the inventory changes), not stored.
-- Autopilot and research_mode are not touched.

-- the intake source an approved suggestion is recorded under. enabled = false and no collector adapter: the collector never runs it.
INSERT INTO bounty_sources (source_key, kind, display_name, authority, collection_method, enabled, access_status, access_note, min_interval_seconds) VALUES
  ('x-scout', 'social', 'X scout suggestions (Grok)', 5, 'suggested by the Grok X scout through the council participant API; entered only when the owner approves it; nothing is fetched', false, 'manual_only',
   'Suggestions are stored as text. Approval by the owner records the suggestion as an observation; the collector has no adapter for this source.', 3600);

CREATE TABLE bounty_suggestions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (length(title) BETWEEN 1 AND 300),
  url text NOT NULL CHECK (length(url) BETWEEN 1 AND 2048 AND url ~ '^https?://'),
  url_key text NOT NULL UNIQUE CHECK (length(url_key) BETWEEN 1 AND 2048),
  source_url text NOT NULL CHECK (length(source_url) BETWEEN 1 AND 2048 AND source_url ~ '^https?://'),
  platform text NOT NULL CHECK (length(platform) BETWEEN 1 AND 120),
  max_reward_text text NOT NULL CHECK (length(max_reward_text) <= 200),
  scope_summary text NOT NULL CHECK (length(scope_summary) <= 4000),
  code_url text CHECK (code_url IS NULL OR (length(code_url) <= 2048 AND code_url ~ '^https?://')),
  deadline date,
  kind text NOT NULL CHECK (kind IN ('contract', 'web', 'other')),
  needed_capability text NOT NULL CHECK (needed_capability ~ '^[a-z0-9][a-z0-9-]{0,63}$'),
  source text NOT NULL DEFAULT 'x-scout' CHECK (source = 'x-scout'),
  created_by text NOT NULL CHECK (created_by = 'grok'),
  created_token uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL DEFAULT 'suggested' CHECK (status IN ('suggested', 'approved', 'rejected')),
  decided_by text,
  decided_at timestamptz,
  decision_note text CHECK (decision_note IS NULL OR (length(decision_note) <= 300 AND decision_note !~ '[\r\n]')),
  program_id uuid REFERENCES bounty_programs(id),
  CHECK ((status = 'suggested') = (decided_at IS NULL AND decided_by IS NULL)),
  CHECK ((status = 'approved') = (program_id IS NOT NULL))
);
CREATE INDEX bounty_suggestions_status_idx ON bounty_suggestions (status, created_at DESC);
CREATE INDEX bounty_suggestions_created_idx ON bounty_suggestions (created_by, created_at DESC);

-- a decision is final: only suggested -> approved|rejected, and the scout's fields never change
CREATE FUNCTION bounty_suggestions_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF OLD.status <> 'suggested' THEN RAISE EXCEPTION 'bounty suggestion % is already %', OLD.id, OLD.status USING ERRCODE = 'check_violation'; END IF;
  IF (NEW.title, NEW.url, NEW.url_key, NEW.source_url, NEW.platform, NEW.max_reward_text, NEW.scope_summary, NEW.code_url, NEW.deadline, NEW.kind, NEW.needed_capability, NEW.source, NEW.created_by, NEW.created_token, NEW.created_at)
     IS DISTINCT FROM (OLD.title, OLD.url, OLD.url_key, OLD.source_url, OLD.platform, OLD.max_reward_text, OLD.scope_summary, OLD.code_url, OLD.deadline, OLD.kind, OLD.needed_capability, OLD.source, OLD.created_by, OLD.created_token, OLD.created_at) THEN
    RAISE EXCEPTION 'a bounty suggestion''s submitted fields cannot change' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER bounty_suggestions_before_update BEFORE UPDATE ON bounty_suggestions FOR EACH ROW EXECUTE FUNCTION bounty_suggestions_guard();
CREATE FUNCTION bounty_suggestions_no_delete() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN RAISE EXCEPTION 'bounty suggestions are kept: dismiss instead of deleting' USING ERRCODE = 'check_violation'; END $$;
CREATE TRIGGER bounty_suggestions_before_delete BEFORE DELETE ON bounty_suggestions FOR EACH ROW EXECUTE FUNCTION bounty_suggestions_no_delete();

COMMENT ON TABLE bounty_suggestions IS 'bug bounty / contest announcements suggested by the Grok X scout (council participant route, grok only, 50 a day); nothing is fetched or hunted until the owner approves one';
COMMENT ON COLUMN bounty_suggestions.id IS 'suggestion id';
COMMENT ON COLUMN bounty_suggestions.title IS 'title as the scout gave it (untrusted text)';
COMMENT ON COLUMN bounty_suggestions.url IS 'the programme or contest URL as submitted; stored as text, never fetched by the API';
COMMENT ON COLUMN bounty_suggestions.url_key IS 'normalised url (scheme, lower-case host, no fragment or tracking parameters, no trailing slash): one suggestion per URL';
COMMENT ON COLUMN bounty_suggestions.source_url IS 'where the scout saw it (an X post URL); stored as text, never fetched';
COMMENT ON COLUMN bounty_suggestions.platform IS 'platform as the scout stated it (Immunefi, Cantina, Code4rena, own site ...)';
COMMENT ON COLUMN bounty_suggestions.max_reward_text IS 'maximum reward as written in the announcement; parsed only for the gap weighting';
COMMENT ON COLUMN bounty_suggestions.scope_summary IS 'scope as the scout summarised it (untrusted text)';
COMMENT ON COLUMN bounty_suggestions.code_url IS 'code repository URL when given; stored as text, never fetched by this route';
COMMENT ON COLUMN bounty_suggestions.deadline IS 'contest or programme deadline when stated';
COMMENT ON COLUMN bounty_suggestions.kind IS 'contract | web | other, as the scout classified it';
COMMENT ON COLUMN bounty_suggestions.needed_capability IS 'capability the target needs, set by the scout (e.g. solidity-reentrancy, rust-anchor, web-api-auth); matched against the engine inventory when read';
COMMENT ON COLUMN bounty_suggestions.source IS 'always x-scout';
COMMENT ON COLUMN bounty_suggestions.created_by IS 'the council participant who submitted it: grok only';
COMMENT ON COLUMN bounty_suggestions.created_token IS 'id of the council participant token used to submit it (council_participant_tokens.id; no foreign key, so the council rolls back independently)';
COMMENT ON COLUMN bounty_suggestions.created_at IS 'when it was stored; the 50-a-day limit counts rows of the last 24 hours';
COMMENT ON COLUMN bounty_suggestions.status IS 'suggested | approved | rejected; only the owner decides, and a decision is final';
COMMENT ON COLUMN bounty_suggestions.decided_by IS 'who decided (the operator)';
COMMENT ON COLUMN bounty_suggestions.decided_at IS 'when it was decided';
COMMENT ON COLUMN bounty_suggestions.decision_note IS 'optional one-line reason given with the decision; for a rejection, grok reads it back so the scout learns what the owner does not want';
COMMENT ON COLUMN bounty_suggestions.program_id IS 'approved: the programme the approval created or matched through the normal intake (observation of source x-scout)';

-- the scout's run log: written by grok only (participant route), read by the owner on the Scout panel. Append-only.
CREATE TABLE bounty_scout_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  started_at timestamptz NOT NULL,
  finished_at timestamptz,
  status text NOT NULL CHECK (status IN ('succeeded', 'failed')),
  error text CHECK (error IS NULL OR length(error) <= 500),
  queries jsonb NOT NULL CHECK (jsonb_typeof(queries) = 'array' AND jsonb_array_length(queries) <= 100),
  posts_seen integer NOT NULL CHECK (posts_seen >= 0),
  candidates integer NOT NULL CHECK (candidates >= 0),
  kept integer NOT NULL CHECK (kept >= 0),
  dropped jsonb NOT NULL CHECK (jsonb_typeof(dropped) = 'array' AND jsonb_array_length(dropped) <= 500),
  suggestion_ids uuid[] NOT NULL DEFAULT '{}' CHECK (cardinality(suggestion_ids) <= 50),
  next_run_at timestamptz,
  created_by text NOT NULL CHECK (created_by = 'grok'),
  created_token uuid NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  CHECK (finished_at IS NULL OR finished_at >= started_at),
  CHECK ((status = 'failed') = (error IS NOT NULL))
);
CREATE INDEX bounty_scout_runs_recorded_idx ON bounty_scout_runs (recorded_at DESC);
CREATE FUNCTION bounty_scout_runs_append_only() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN RAISE EXCEPTION 'bounty_scout_runs is append-only' USING ERRCODE = 'check_violation'; END $$;
CREATE TRIGGER bounty_scout_runs_no_change BEFORE UPDATE OR DELETE ON bounty_scout_runs FOR EACH ROW EXECUTE FUNCTION bounty_scout_runs_append_only();

COMMENT ON TABLE bounty_scout_runs IS 'run log of the Grok X scout (council participant route, grok only); shown on the hub Scout panel; append-only';
COMMENT ON COLUMN bounty_scout_runs.id IS 'run id';
COMMENT ON COLUMN bounty_scout_runs.started_at IS 'when the scout run started (as grok reports it)';
COMMENT ON COLUMN bounty_scout_runs.finished_at IS 'when it finished (as grok reports it)';
COMMENT ON COLUMN bounty_scout_runs.status IS 'succeeded | failed (failed carries error)';
COMMENT ON COLUMN bounty_scout_runs.error IS 'why the run failed, as grok reports it (untrusted text)';
COMMENT ON COLUMN bounty_scout_runs.queries IS 'the X searches the run made (array of strings, untrusted text)';
COMMENT ON COLUMN bounty_scout_runs.posts_seen IS 'posts the scout looked at';
COMMENT ON COLUMN bounty_scout_runs.candidates IS 'posts that looked like bounty or contest announcements';
COMMENT ON COLUMN bounty_scout_runs.kept IS 'candidates the scout kept (submitted as suggestions)';
COMMENT ON COLUMN bounty_scout_runs.dropped IS 'candidates the scout dropped, [{url, reason}] (untrusted text; URLs never fetched)';
COMMENT ON COLUMN bounty_scout_runs.suggestion_ids IS 'the suggestions this run submitted (bounty_suggestions.id), as grok reports them';
COMMENT ON COLUMN bounty_scout_runs.next_run_at IS 'when grok plans the next run, if it says';
COMMENT ON COLUMN bounty_scout_runs.created_by IS 'always grok';
COMMENT ON COLUMN bounty_scout_runs.created_token IS 'id of the council participant token used (no foreign key, as bounty_suggestions.created_token)';
COMMENT ON COLUMN bounty_scout_runs.recorded_at IS 'when the hub stored the run; the 24-a-day limit counts these';
