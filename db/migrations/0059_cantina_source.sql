-- 0059 (Cantina source on): the owner's decision on Cantina, applied in the release instead of a manual call after it. Owner TSK,
-- 10 Dec 2026: "pull cantina just like we did with immunefi", then "do both enable and slow down". The adapter
-- (apps/api/src/bounties/adapters.ts; docs/source-access-decisions.md) reads robots.txt, sitemap.xml, sitemap-0.xml and each
-- /bounties/<uuid> page, 2 s apart, and never /api/.
-- Rollback: db/rollbacks/0059_cantina_source.rollback.sql (restores the 0011 row; refuses once Cantina observations exist).
-- Requires 0011 (bounty_sources, bounty_collection_runs). Touches the 'cantina' row only.
--
--   * writes what POST /v1/bounties/sources/cantina/enable with access_status "permitted" writes (setBountySourceEnabled in
--     apps/api/src/bounties/store.ts): enabled, access_status, access_note and updated_at on the row, and one 'manual' row in
--     bounty_collection_runs whose summary is {action: source_enabled, source: cantina, access_status: permitted}. The actor is
--     'migration 0059' (the convention of 0036 and 0050 for a decision applied by a migration; the owner's word is in access_note);
--   * and, which the route cannot do, the slow-down: min_interval_seconds 21600 (every 6 hours, as HackenProof) and a
--     collection_method that describes the new route;
--   * fails if the cantina row is missing; does nothing (and records nothing) when the row is already enabled, permitted and at
--     21600 seconds.

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM bounty_sources WHERE source_key = 'cantina') THEN RAISE EXCEPTION '0059: bounty_sources has no cantina row (migration 0011 seeds it); nothing changed'; END IF;
END $$;

WITH changed AS (
  UPDATE bounty_sources SET
    enabled = true,
    access_status = 'permitted',
    collection_method = 'GET /robots.txt, /sitemap.xml, /sitemap-0.xml, then each /bounties/<uuid> programme page (server-rendered), one at a time 2 s apart; /api/ is never requested',
    min_interval_seconds = 21600,
    access_note = 'Owner TSK approved on 2026-12-10 ("pull cantina just like we did with immunefi"; "do both enable and slow down"). robots.txt allows the sitemap and the /bounties/ pages and disallows /api/, which is never requested. About 47 requests a run, 2 s apart, every 6 hours. The run stops if robots.txt stops allowing the sitemap or the /bounties/ pages, or if a bot check or a login wall appears.',
    updated_at = now()
  WHERE source_key = 'cantina'
    AND (enabled, access_status, min_interval_seconds) IS DISTINCT FROM (true, 'permitted', 21600)
  RETURNING source_key, access_status
)
INSERT INTO bounty_collection_runs (trigger, started_by, started_at, finished_at, status, summary)
SELECT 'manual', 'migration 0059', now(), now(), 'succeeded', jsonb_build_object('action', 'source_enabled', 'source', source_key, 'access_status', access_status)
FROM changed;
