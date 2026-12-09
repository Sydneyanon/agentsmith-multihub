-- 0057 (Hunt results): the nightly hunt runs outside the hub (a cloud worker). When a run is sealed it posts its result here, and it
-- posts the same run again when the run is graded, so the Results tab can show last night, the rule candidates compared on the same
-- hunt, the last nights, the scorecard of unseen runs, the rule-change queue and (practice runs only) the claims. Display only.
-- Rollback: db/rollbacks/0057_hunt_results.rollback.sql (refuses while a result exists). Needs nothing from earlier migrations.
-- created_token / updated_token record the 0049 participant token id without a foreign key, so the council can still be rolled back
-- on its own.
--
--   * a result is written through the council participant route POST /v1/council/participant/hunt-results, by claude only, at most
--     200 posts in any 24 hours (counted in hunt_result_posts, one row per accepted post);
--   * ONE row per run (run_key is unique): the first post inserts it, a later post of the same run replaces its content (the seal,
--     then the grade). What makes a run honest cannot be rewritten: mode, unseen and sealed_at never change, and a graded run stays
--     graded (guard trigger). Rows are never deleted;
--   * a LIVE run never carries claims (CHECK): live claims are unsubmitted bugs and belong only in hunt_reports (0054);
--   * every text field is stored as text: never fetched, never rendered as markup;
--   * read only on the owner route GET /v1/hunts/results behind the hub login, never on a public route;
--   * nothing here starts, stops, submits or fetches anything. Autopilot and research_mode are not touched.

CREATE TABLE hunt_results (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  run_key text NOT NULL UNIQUE CHECK (run_key ~ '^[a-z0-9][a-z0-9._-]{2,119}$'),
  target text NOT NULL CHECK (length(target) BETWEEN 1 AND 120 AND target !~ '[[:cntrl:]]'),
  platform text NOT NULL CHECK (length(platform) BETWEEN 1 AND 40 AND platform !~ '[[:cntrl:]]'),
  mode text NOT NULL CHECK (mode IN ('practice', 'live')),
  kind text NOT NULL CHECK (kind IN ('past', 'shadow', 'holdout', 'hack_replay', 'live')),
  sealed_at timestamptz NOT NULL,
  graded_at timestamptz CHECK (graded_at IS NULL OR graded_at >= sealed_at),
  unseen boolean NOT NULL,
  grade_due timestamptz,
  judged_total integer CHECK (judged_total IS NULL OR judged_total >= 0),
  caught_total integer CHECK (caught_total IS NULL OR caught_total >= 0),
  claims_total integer NOT NULL CHECK (claims_total >= 0),
  harm_stated integer CHECK (harm_stated IS NULL OR harm_stated >= 0),
  lists jsonb NOT NULL CHECK (jsonb_typeof(lists) = 'object'),
  tokens bigint CHECK (tokens IS NULL OR tokens >= 0),
  minutes integer CHECK (minutes IS NULL OR minutes >= 0),
  arms jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(arms) = 'array' AND jsonb_array_length(arms) <= 12),
  claims jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(claims) = 'array' AND jsonb_array_length(claims) <= 80),
  rule_queue jsonb CHECK (rule_queue IS NULL OR (jsonb_typeof(rule_queue) = 'array' AND jsonb_array_length(rule_queue) <= 20)),
  miss_breakdown jsonb CHECK (miss_breakdown IS NULL OR (jsonb_typeof(miss_breakdown) = 'array' AND jsonb_array_length(miss_breakdown) <= 7)),
  coverage jsonb CHECK (coverage IS NULL OR jsonb_typeof(coverage) = 'object'),
  posts integer NOT NULL DEFAULT 1 CHECK (posts >= 1),
  created_by text NOT NULL CHECK (created_by = 'claude'),
  created_token uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_token uuid NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT hunt_results_live_has_no_claims CHECK (mode <> 'live' OR jsonb_array_length(claims) = 0)
);
CREATE INDEX hunt_results_sealed_idx ON hunt_results (sealed_at DESC, id DESC);

-- one row per accepted post (the seal, the grade, a correction): the 200-a-day limit counts these; append-only
CREATE TABLE hunt_result_posts (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  run_key text NOT NULL CHECK (run_key ~ '^[a-z0-9][a-z0-9._-]{2,119}$'),
  graded boolean NOT NULL,
  created_by text NOT NULL CHECK (created_by = 'claude'),
  created_token uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX hunt_result_posts_created_idx ON hunt_result_posts (created_by, created_at DESC);

-- what makes a run honest is fixed at its first post: mode, unseen and sealed_at never change, a graded run is never un-graded, and
-- the run keeps its first poster. A trigger, not a CHECK function, so the runtime role needs no EXECUTE grant.
CREATE FUNCTION hunt_results_before_update() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF NEW.run_key IS DISTINCT FROM OLD.run_key OR NEW.mode IS DISTINCT FROM OLD.mode OR NEW.unseen IS DISTINCT FROM OLD.unseen OR NEW.sealed_at IS DISTINCT FROM OLD.sealed_at THEN
    RAISE EXCEPTION 'hunt result %: run_key, mode, unseen and sealed_at are fixed at the first post', OLD.run_key USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.graded_at IS NOT NULL AND NEW.graded_at IS NULL THEN
    RAISE EXCEPTION 'hunt result %: a graded run stays graded', OLD.run_key USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.created_by IS DISTINCT FROM OLD.created_by OR NEW.created_token IS DISTINCT FROM OLD.created_token OR NEW.created_at IS DISTINCT FROM OLD.created_at OR NEW.id IS DISTINCT FROM OLD.id THEN
    RAISE EXCEPTION 'hunt result %: the first post''s record is kept', OLD.run_key USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER hunt_results_before_update BEFORE UPDATE ON hunt_results FOR EACH ROW EXECUTE FUNCTION hunt_results_before_update();
CREATE FUNCTION hunt_results_no_delete() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN RAISE EXCEPTION '% rows are never deleted', TG_TABLE_NAME USING ERRCODE = 'check_violation'; END $$;
CREATE TRIGGER hunt_results_no_delete BEFORE DELETE ON hunt_results FOR EACH ROW EXECUTE FUNCTION hunt_results_no_delete();
CREATE FUNCTION hunt_result_posts_append_only() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN RAISE EXCEPTION 'hunt_result_posts is append-only' USING ERRCODE = 'check_violation'; END $$;
CREATE TRIGGER hunt_result_posts_no_change BEFORE UPDATE OR DELETE ON hunt_result_posts FOR EACH ROW EXECUTE FUNCTION hunt_result_posts_append_only();

COMMENT ON TABLE hunt_results IS 'one result per nightly hunt run (a cloud worker outside the hub), posted through the council participant route (claude only, 200 posts a day) when sealed and again when graded; mode, unseen and sealed_at are fixed at the first post; a live run carries no claims; read by the owner only (GET /v1/hunts/results, hub login), never public; display only';
COMMENT ON COLUMN hunt_results.id IS 'row id, increasing in insert order (breaks ties between runs sealed in the same instant)';
COMMENT ON COLUMN hunt_results.run_key IS 'the hunt run, chosen by the worker (the same key as hunt_progress.run_key): lower-case letters, digits, dot, underscore and dash, 3 to 120 characters; one row per run';
COMMENT ON COLUMN hunt_results.target IS 'what was hunted (contest or bounty name) as the worker stated it (untrusted text, one line, at most 120 characters)';
COMMENT ON COLUMN hunt_results.platform IS 'where the target runs (Code4rena, Sherlock, Immunefi ...) as the worker stated it (untrusted text, one line, at most 40 characters)';
COMMENT ON COLUMN hunt_results.mode IS 'practice (a rehearsal on a known or past target) | live (a real hunt on a current bounty); fixed at the first post';
COMMENT ON COLUMN hunt_results.kind IS 'past (a finished contest) | shadow (a running contest, graded when its results come out) | holdout (a set-aside contest) | hack_replay (a known hack replayed) | live (a real hunt)';
COMMENT ON COLUMN hunt_results.sealed_at IS 'when the worker sealed the run''s claims (before any answer was opened); fixed at the first post';
COMMENT ON COLUMN hunt_results.graded_at IS 'when the run was graded against the judged answers; empty while it waits; once set it is never cleared; not before sealed_at';
COMMENT ON COLUMN hunt_results.unseen IS 'true when the worker states the answers were not seen before the seal (only these count on the scorecard); false for practice on known answers; fixed at the first post';
COMMENT ON COLUMN hunt_results.grade_due IS 'when the worker expects the answers to grade a sealed run (for example a contest''s results date), when it says; a date is stored as midnight UTC';
COMMENT ON COLUMN hunt_results.judged_total IS 'judged bugs in the answers (the contest''s judged findings), once graded';
COMMENT ON COLUMN hunt_results.caught_total IS 'judged bugs the run caught (in any list), once graded';
COMMENT ON COLUMN hunt_results.claims_total IS 'claims the run made in all three lists';
COMMENT ON COLUMN hunt_results.harm_stated IS 'claims whose harm is stated in numbers, when the worker says';
COMMENT ON COLUMN hunt_results.lists IS 'the run''s three lists under the current rules: {CERTAIN, PROBABLE, LEADS}, each {count, matched (judged bugs matched, null until graded), payout_usd (payout share matched, null until graded)}';
COMMENT ON COLUMN hunt_results.tokens IS 'model tokens the run used, when the worker says';
COMMENT ON COLUMN hunt_results.minutes IS 'wall-clock minutes the run took, when the worker says';
COMMENT ON COLUMN hunt_results.arms IS 'the same hunt under candidate rules (at most 12): [{candidate_id, label, info_only, lists, tokens}]; info_only arms are shown for information and adopt nothing';
COMMENT ON COLUMN hunt_results.claims IS 'the run''s claims for display (at most 80; practice runs only, always empty for a live run): [{id, title, list, proof_replays, harm_text, matched, payout_usd, note}] (untrusted text, rendered as text)';
COMMENT ON COLUMN hunt_results.rule_queue IS 'the rule-change queue as the worker reported it with this run (at most 20): [{id, label, status testing|waiting|needs_owner, position}]; null when the latest post carried none';
COMMENT ON COLUMN hunt_results.miss_breakdown IS 'where the judged bugs were lost, when the worker says (at most 7, one per stage, stored in stage order): [{stage stone_unturned|examined_not_suspected|suspected_dropped|claimed_not_proven|proven_judged_out|caught|false_in_list, label (one line, at most 60 characters), bugs, highs, payout_usd}]; null when the latest post carried none';
COMMENT ON COLUMN hunt_results.coverage IS 'how much of the code the run looked at, when the worker says: {stones (functions in scope), turned (functions examined, not more than stones), unturned_value (the worker''s count of what was never looked at; shown as "n never looked at")}; null when the latest post carried none';
COMMENT ON COLUMN hunt_results.posts IS 'how many accepted posts made this row (1 after the seal, 2 after the grade ...)';
COMMENT ON COLUMN hunt_results.created_by IS 'the council participant who posted it: claude only';
COMMENT ON COLUMN hunt_results.created_token IS 'id of the council participant token of the first post (council_participant_tokens.id; no foreign key, so the council rolls back independently)';
COMMENT ON COLUMN hunt_results.created_at IS 'when the hub stored the first post of this run';
COMMENT ON COLUMN hunt_results.updated_token IS 'id of the council participant token of the latest post';
COMMENT ON COLUMN hunt_results.updated_at IS 'when the hub stored the latest post of this run';
COMMENT ON TABLE hunt_result_posts IS 'one row per accepted POST /v1/council/participant/hunt-results (claude only); the 200-a-day limit counts rows of the last 24 hours; append-only; never public';
COMMENT ON COLUMN hunt_result_posts.id IS 'post id, increasing in insert order';
COMMENT ON COLUMN hunt_result_posts.run_key IS 'the run this post wrote (hunt_results.run_key)';
COMMENT ON COLUMN hunt_result_posts.graded IS 'whether this post carried a graded_at';
COMMENT ON COLUMN hunt_result_posts.created_by IS 'the council participant who posted it: claude only';
COMMENT ON COLUMN hunt_result_posts.created_token IS 'id of the council participant token used (no foreign key, so the council rolls back independently)';
COMMENT ON COLUMN hunt_result_posts.created_at IS 'when the hub accepted this post';
