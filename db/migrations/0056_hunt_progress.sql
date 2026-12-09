-- 0056 (Live hunt progress): the nightly hunt runs outside the hub (a cloud worker). While it runs it posts short progress events
-- here, so Today can show the hunt live (stage, counters, a ticker of what it is doing). Display only.
-- Rollback: db/rollbacks/0056_hunt_progress.rollback.sql (refuses while an event exists). Needs nothing from earlier migrations.
-- created_token records the 0049 participant token id without a foreign key, so the council can still be rolled back on its own.
--
--   * an event is written through the council participant route POST /v1/council/participant/hunt-progress, by claude only,
--     at most 2000 in any 24 hours;
--   * append-only: no row is ever updated or deleted (guard trigger); a run is the set of events sharing a run_key;
--   * every text field is stored as text: never fetched, never rendered as markup;
--   * read only on the owner route GET /v1/hunts/live behind the hub login, never on a public route;
--   * nothing here starts, stops, submits or fetches anything. Autopilot and research_mode are not touched.

CREATE TABLE hunt_progress (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  run_key text NOT NULL CHECK (run_key ~ '^[a-z0-9][a-z0-9._-]{2,119}$'),
  target text NOT NULL CHECK (length(target) BETWEEN 1 AND 120 AND target !~ '[[:cntrl:]]'),
  platform text NOT NULL CHECK (length(platform) BETWEEN 1 AND 40 AND platform !~ '[[:cntrl:]]'),
  mode text NOT NULL CHECK (mode IN ('practice', 'live')),
  stage text NOT NULL CHECK (stage IN ('pick', 'prepare', 'hunt', 'chain', 'prove', 'harm', 'gate', 'seal', 'grade', 'learn', 'done', 'stopped')),
  message text NOT NULL CHECK (length(message) BETWEEN 1 AND 200 AND message !~ '[[:cntrl:]]'),
  counts jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(counts) = 'object'),
  files_done integer CHECK (files_done IS NULL OR files_done >= 0),
  files_total integer CHECK (files_total IS NULL OR files_total >= 0),
  next_run_at timestamptz,
  created_by text NOT NULL CHECK (created_by = 'claude'),
  created_token uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX hunt_progress_run_idx ON hunt_progress (run_key, created_at);
CREATE INDEX hunt_progress_created_idx ON hunt_progress (created_by, created_at DESC);

-- on insert: counts holds only the documented keys, each a non-negative whole number. A trigger, not a CHECK function, so the runtime
-- role needs no EXECUTE grant. Rows are never changed or removed afterwards.
CREATE FUNCTION hunt_progress_before_insert() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE k text; v jsonb;
BEGIN
  IF jsonb_typeof(NEW.counts) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'hunt progress counts must be an object' USING ERRCODE = 'check_violation';
  END IF;
  FOR k, v IN SELECT key, value FROM jsonb_each(NEW.counts) LOOP
    IF k NOT IN ('claims', 'proven', 'certain', 'probable', 'leads', 'tokens') OR jsonb_typeof(v) <> 'number' OR (v #>> '{}')::numeric < 0 OR (v #>> '{}')::numeric <> trunc((v #>> '{}')::numeric) THEN
      RAISE EXCEPTION 'hunt progress count % is not a documented non-negative whole number', k USING ERRCODE = 'check_violation';
    END IF;
  END LOOP;
  RETURN NEW;
END $$;
CREATE TRIGGER hunt_progress_before_insert BEFORE INSERT ON hunt_progress FOR EACH ROW EXECUTE FUNCTION hunt_progress_before_insert();
CREATE FUNCTION hunt_progress_append_only() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN RAISE EXCEPTION 'hunt_progress is append-only: post a new event instead' USING ERRCODE = 'check_violation'; END $$;
CREATE TRIGGER hunt_progress_no_change BEFORE UPDATE OR DELETE ON hunt_progress FOR EACH ROW EXECUTE FUNCTION hunt_progress_append_only();

COMMENT ON TABLE hunt_progress IS 'live progress events of the nightly hunt (a cloud worker outside the hub), posted through the council participant route (claude only, 2000 a day); append-only; a run is the events sharing a run_key; read by the owner only (GET /v1/hunts/live, hub login), never public; display only';
COMMENT ON COLUMN hunt_progress.id IS 'event id, increasing in insert order (breaks ties between events stored in the same instant)';
COMMENT ON COLUMN hunt_progress.run_key IS 'the hunt run this event belongs to, chosen by the worker: lower-case letters, digits, dot, underscore and dash, 3 to 120 characters';
COMMENT ON COLUMN hunt_progress.target IS 'what is being hunted (bounty or contest name) as the worker stated it (untrusted text, one line, at most 120 characters)';
COMMENT ON COLUMN hunt_progress.platform IS 'where the target runs (Code4rena, Sherlock, Immunefi ...) as the worker stated it (untrusted text, one line, at most 40 characters)';
COMMENT ON COLUMN hunt_progress.mode IS 'practice (a rehearsal on a known or past target) | live (a real hunt on a current bounty)';
COMMENT ON COLUMN hunt_progress.stage IS 'the hunt stage at this event: pick | prepare | hunt | chain | prove | harm | gate | seal | grade | learn, then done (finished) or stopped (ended early)';
COMMENT ON COLUMN hunt_progress.message IS 'one line saying what the worker is doing, at most 200 characters (untrusted text, rendered as text)';
COMMENT ON COLUMN hunt_progress.counts IS 'running totals the worker reports at this event: an object with any of claims, proven, certain, probable, leads, tokens, each a non-negative whole number; a key left out means unchanged';
COMMENT ON COLUMN hunt_progress.files_done IS 'source files the worker has gone through so far, when it says';
COMMENT ON COLUMN hunt_progress.files_total IS 'source files in scope, when it says';
COMMENT ON COLUMN hunt_progress.next_run_at IS 'when the worker says the next hunt is scheduled, when it says; shown only while in the future';
COMMENT ON COLUMN hunt_progress.created_by IS 'the council participant who posted it: claude only';
COMMENT ON COLUMN hunt_progress.created_token IS 'id of the council participant token used (council_participant_tokens.id; no foreign key, so the council rolls back independently)';
COMMENT ON COLUMN hunt_progress.created_at IS 'when the hub stored this event; the 2000-a-day limit counts rows of the last 24 hours';
