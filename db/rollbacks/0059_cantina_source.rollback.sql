-- Rollback of 0059_cantina_source.sql: puts the cantina row back exactly as 0011 shipped it (disabled, blocked_robots, the 0011
-- collection_method and access_note, 3600 s), records a 'source_disabled' row in bounty_collection_runs as the disable route does
-- (history is kept: 0059's 'source_enabled' row stays), and removes 0059 from schema_migrations so the runner can apply it again.
-- Touches the 'cantina' row only. It REFUSES once Cantina has been collected (any observation of source cantina): observations are part
-- of a programme's record and would then sit under a row that says the source was never permitted. On a live hub, turn Cantina off
-- with POST /v1/bounties/sources/cantina/disable instead (it keeps the record); on a throwaway database, roll back 0011 instead.
BEGIN;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM bounty_sources WHERE source_key = 'cantina') THEN
    RAISE EXCEPTION 'rollback of 0059 refused: bounty_sources has no cantina row';
  END IF;
  IF EXISTS (SELECT 1 FROM bounty_observations WHERE source_key = 'cantina') THEN
    RAISE EXCEPTION 'rollback of 0059 refused: Cantina has been collected (observations of source cantina exist); use POST /v1/bounties/sources/cantina/disable';
  END IF;
END $$;
UPDATE bounty_sources SET
  enabled = false,
  access_status = 'blocked_robots',
  collection_method = 'none: the listing is rendered in the browser from /api/, which robots.txt disallows',
  min_interval_seconds = 3600,
  access_note = 'Listings come from the community board until Cantina offers a permitted feed. Terms page is client-rendered and was not readable.',
  updated_at = now()
WHERE source_key = 'cantina';
INSERT INTO bounty_collection_runs (trigger, started_by, started_at, finished_at, status, summary)
  VALUES ('manual', 'rollback 0059', now(), now(), 'succeeded', '{"action": "source_disabled", "source": "cantina", "access_status": "blocked_robots"}'::jsonb);
DELETE FROM schema_migrations WHERE name = '0059_cantina_source.sql';
COMMIT;
