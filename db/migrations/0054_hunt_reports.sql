-- 0054 (Hunt reports): one plain-English report per bounty from the scheduled Claude hunting session, read by the owner on the hub
-- (Bounties -> Report) before he decides whether to submit anything himself.
-- Rollback: db/rollbacks/0054_hunt_reports.rollback.sql (refuses while a report exists). Needs only pgcrypto's gen_random_uuid (0001).
-- created_token records the 0049 participant token id without a foreign key, so the council can still be rolled back on its own.
--
--   * a report is written through the council participant route POST /v1/council/participant/hunt-reports, by claude only,
--     at most 100 in any 24 hours;
--   * append-only versions: each POST stores a new row for its slug with the next version number (1, 2, 3 ...); the newest version
--     supersedes the older ones, which are kept. No row is ever updated or deleted (guard triggers);
--   * contest_url is stored as text and never fetched by the API (no SSRF surface);
--   * reports hold UNSUBMITTED vulnerability details: they are read only on owner routes behind the hub login
--     (GET /v1/bounties/reports, GET /v1/bounties/reports/:slug), never on the public bounty page or /public/bounties.json;
--   * nothing here submits, hunts, fetches or starts research. Autopilot and research_mode are not touched.

CREATE TABLE hunt_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL CHECK (slug ~ '^[a-z0-9][a-z0-9-]{0,99}$'),
  version integer NOT NULL CHECK (version >= 1),
  title text NOT NULL CHECK (length(title) BETWEEN 1 AND 300),
  platform text NOT NULL CHECK (length(platform) BETWEEN 1 AND 120),
  contest_url text NOT NULL CHECK (length(contest_url) BETWEEN 1 AND 2048 AND contest_url ~ '^https?://'),
  status text NOT NULL CHECK (status IN ('hunting', 'ready_for_owner', 'nothing_found')),
  pool_usd numeric CHECK (pool_usd IS NULL OR (pool_usd >= 0 AND pool_usd <= 1000000000)),
  est_payout_usd numeric CHECK (est_payout_usd IS NULL OR (est_payout_usd >= 0 AND est_payout_usd <= 1000000000)),
  summary text NOT NULL CHECK (length(summary) BETWEEN 1 AND 6000),
  claims jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(claims) = 'array' AND jsonb_array_length(claims) <= 50),
  tokens_used integer CHECK (tokens_used IS NULL OR tokens_used >= 0),
  created_by text NOT NULL CHECK (created_by = 'claude'),
  created_token uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (slug, version)
);
CREATE INDEX hunt_reports_created_idx ON hunt_reports (created_by, created_at DESC);

-- on insert: versions are consecutive per slug (the first is 1), and every claim has exactly the documented shape
-- ({title, severity, plain, proof, proof_command?, est_payout_usd?, crowding?}). A trigger, not a CHECK function, so the runtime role
-- needs no EXECUTE grant. Rows are never changed or removed afterwards.
CREATE FUNCTION hunt_reports_before_insert() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE expected integer; item jsonb; n integer := 0;
BEGIN
  SELECT coalesce(max(version), 0) + 1 INTO expected FROM hunt_reports WHERE slug = NEW.slug;
  IF NEW.version <> expected THEN
    RAISE EXCEPTION 'hunt report % must be version %, not %', NEW.slug, expected, NEW.version USING ERRCODE = 'check_violation';
  END IF;
  IF jsonb_typeof(NEW.claims) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'hunt report claims must be an array' USING ERRCODE = 'check_violation';
  END IF;
  FOR item IN SELECT value FROM jsonb_array_elements(NEW.claims) LOOP
    n := n + 1;
    IF jsonb_typeof(item) <> 'object'
       OR EXISTS (SELECT 1 FROM jsonb_object_keys(item) AS k(key) WHERE k.key NOT IN ('title', 'severity', 'plain', 'proof', 'proof_command', 'est_payout_usd', 'crowding'))
       OR coalesce(jsonb_typeof(item -> 'title'), '') <> 'string' OR length(item ->> 'title') NOT BETWEEN 1 AND 300
       OR coalesce(jsonb_typeof(item -> 'severity'), '') <> 'string' OR (item ->> 'severity') NOT IN ('high', 'medium', 'low')
       OR coalesce(jsonb_typeof(item -> 'plain'), '') <> 'string' OR length(item ->> 'plain') NOT BETWEEN 1 AND 4000
       OR coalesce(jsonb_typeof(item -> 'proof'), '') <> 'string' OR (item ->> 'proof') NOT IN ('replayed', 'not_replayed')
       OR coalesce(jsonb_typeof(item -> 'proof_command'), 'string') <> 'string' OR length(coalesce(item ->> 'proof_command', '')) > 2000
       OR coalesce(jsonb_typeof(item -> 'crowding'), 'string') <> 'string' OR length(coalesce(item ->> 'crowding', '')) > 300
       OR coalesce(jsonb_typeof(item -> 'est_payout_usd'), 'number') <> 'number' THEN
      RAISE EXCEPTION 'hunt report claim % does not have the documented shape', n USING ERRCODE = 'check_violation';
    END IF;
    IF (item ->> 'est_payout_usd')::numeric < 0 THEN
      RAISE EXCEPTION 'hunt report claim %: est_payout_usd is negative', n USING ERRCODE = 'check_violation';
    END IF;
  END LOOP;
  RETURN NEW;
END $$;
CREATE TRIGGER hunt_reports_before_insert BEFORE INSERT ON hunt_reports FOR EACH ROW EXECUTE FUNCTION hunt_reports_before_insert();
CREATE FUNCTION hunt_reports_append_only() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN RAISE EXCEPTION 'hunt_reports is append-only: store a new version instead' USING ERRCODE = 'check_violation'; END $$;
CREATE TRIGGER hunt_reports_no_change BEFORE UPDATE OR DELETE ON hunt_reports FOR EACH ROW EXECUTE FUNCTION hunt_reports_append_only();

COMMENT ON TABLE hunt_reports IS 'plain-English bug-hunt reports, one per bounty (slug), written by the scheduled Claude session through the council participant route (claude only, 100 a day); append-only versions, the newest supersedes; read by the owner only (hub login), never public; holds unsubmitted vulnerability details';
COMMENT ON COLUMN hunt_reports.id IS 'row id (one per stored version)';
COMMENT ON COLUMN hunt_reports.slug IS 'the bounty this report is about: lower-case letters, digits and dashes, at most 100 characters, chosen by the session and stable across versions';
COMMENT ON COLUMN hunt_reports.version IS 'version number per slug, starting at 1 and consecutive; the highest is the current report';
COMMENT ON COLUMN hunt_reports.title IS 'the bounty or contest name as the session gave it (untrusted text)';
COMMENT ON COLUMN hunt_reports.platform IS 'where the contest runs (Code4rena, Sherlock, Cantina, Immunefi ...), as the session stated it';
COMMENT ON COLUMN hunt_reports.contest_url IS 'the contest page URL; stored as text, never fetched by the API';
COMMENT ON COLUMN hunt_reports.status IS 'hunting (still looking) | ready_for_owner (claims ready for the owner to read) | nothing_found (finished, nothing worth submitting)';
COMMENT ON COLUMN hunt_reports.pool_usd IS 'the contest prize pool in US dollars, when known';
COMMENT ON COLUMN hunt_reports.est_payout_usd IS 'the session''s own estimate of what all its claims together might pay, in US dollars; an estimate, not a promise';
COMMENT ON COLUMN hunt_reports.summary IS 'the plain-English report for the owner, at most 6000 characters (untrusted text, rendered as text)';
COMMENT ON COLUMN hunt_reports.claims IS 'array (at most 50) of {title, severity high|medium|low, plain (plain-English explanation), proof replayed|not_replayed, proof_command?, est_payout_usd?, crowding?}; unsubmitted vulnerability details, untrusted text';
COMMENT ON COLUMN hunt_reports.tokens_used IS 'model tokens the session reports having spent on this bounty so far, when it says';
COMMENT ON COLUMN hunt_reports.created_by IS 'the council participant who stored it: claude only';
COMMENT ON COLUMN hunt_reports.created_token IS 'id of the council participant token used (council_participant_tokens.id; no foreign key, so the council rolls back independently)';
COMMENT ON COLUMN hunt_reports.created_at IS 'when the hub stored this version; the 100-a-day limit counts rows of the last 24 hours';
