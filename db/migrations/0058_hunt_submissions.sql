-- 0058 (Submissions): a LIVE hunt ends with a ready-to-send package. The hub never sends anything: the nightly hunt worker (a cloud
-- worker outside the hub) stores the package here, the owner sends it himself on the bounty platform and types the outcome back in,
-- and the worker pulls the closed outcomes to learn from them. A package describes an UNFIXED bug in a live system: it is private.
-- Rollback: db/rollbacks/0058_hunt_submissions.rollback.sql (refuses while a submission exists). bounty_program_id references
-- bounty_programs (0011) and nothing else; created_token records the 0049 participant token id without a foreign key, so the council
-- can still be rolled back on its own.
--
--   * a package is created through the council participant route POST /v1/council/participant/submissions, by claude only, in live
--     mode only, at most 50 posts in any 24 hours (counted in hunt_submission_events). It is CREATE-ONLY for the worker: a repeat post
--     of the same package_key replaces the package only while it is 'ready'; the worker never reads the report back while the
--     submission is open and never sets a status, a date or an outcome;
--   * the owner (hub login) lists, reads in full and moves the status: ready -> sent | not_sending; sent -> more_info | paid |
--     duplicate | rejected; more_info -> sent | paid | duplicate | rejected. paid, duplicate, rejected and not_sending are CLOSED and
--     final (guard trigger);
--   * the worker reads closed submissions not yet extracted (GET /v1/council/participant/outcomes, full text included: an
--     authenticated participant route) and acknowledges them (POST /v1/council/participant/outcomes/ack) with its lesson. In ONE
--     transaction the acknowledgement stores lesson_text, sets extracted_at and reduced_at and wipes report_text and proof_text. An
--     open submission is never reduced, and nothing is reduced before the acknowledgement (CHECKs and the guard trigger);
--   * lesson_text is kept privately for good and read back by the worker at the start of every hunt (GET
--     /v1/council/participant/lessons);
--   * report_text, proof_text and lesson_text are never on a public route, never in the Results tab and never in a log; every text
--     is stored as text: never fetched, never rendered as markup. Rows are never deleted.

CREATE TABLE hunt_submissions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  package_key text NOT NULL UNIQUE CHECK (package_key ~ '^[a-z0-9][a-z0-9._-]{2,119}$'),
  programme text NOT NULL CHECK (length(programme) BETWEEN 1 AND 120 AND programme !~ '[[:cntrl:]]'),
  platform text NOT NULL CHECK (length(platform) BETWEEN 1 AND 40 AND platform !~ '[[:cntrl:]]'),
  bounty_program_id uuid REFERENCES bounty_programs(id),
  run_key text CHECK (run_key IS NULL OR run_key ~ '^[a-z0-9][a-z0-9._-]{2,119}$'),
  title text NOT NULL CHECK (length(title) BETWEEN 1 AND 200 AND title !~ '[[:cntrl:]]'),
  summary text NOT NULL CHECK (length(summary) BETWEEN 1 AND 300 AND summary !~ '[[:cntrl:]]'),
  bug_class text NOT NULL CHECK (bug_class ~ '^[a-z0-9][a-z0-9_-]{0,59}$'),
  amount_at_risk_usd numeric(16,2) CHECK (amount_at_risk_usd IS NULL OR amount_at_risk_usd >= 0),
  report_text text CHECK (report_text IS NULL OR (length(report_text) BETWEEN 1 AND 200000)),
  proof_text text CHECK (proof_text IS NULL OR (length(proof_text) BETWEEN 1 AND 200000)),
  status text NOT NULL DEFAULT 'ready' CHECK (status IN ('ready', 'not_sending', 'sent', 'more_info', 'paid', 'duplicate', 'rejected')),
  sent_on date,
  platform_ref text CHECK (platform_ref IS NULL OR (length(platform_ref) BETWEEN 1 AND 200 AND platform_ref !~ '[[:cntrl:]]')),
  outcome_on date CHECK (outcome_on IS NULL OR sent_on IS NULL OR outcome_on >= sent_on),
  paid_usd numeric(16,2) CHECK (paid_usd IS NULL OR paid_usd >= 0),
  outcome_reason text CHECK (outcome_reason IS NULL OR (length(outcome_reason) BETWEEN 1 AND 500 AND outcome_reason !~ '[[:cntrl:]]')),
  not_sending_reason text CHECK (not_sending_reason IS NULL OR (length(not_sending_reason) BETWEEN 1 AND 500 AND not_sending_reason !~ '[[:cntrl:]]')),
  lesson_text text CHECK (lesson_text IS NULL OR (length(lesson_text) BETWEEN 1 AND 20000)),
  extracted_at timestamptz,
  reduced_at timestamptz,
  posts integer NOT NULL DEFAULT 1 CHECK (posts >= 1),
  created_by text NOT NULL CHECK (created_by = 'claude'),
  created_token uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  -- the shape of each status: what the owner must have said for it
  CONSTRAINT hunt_submissions_sent_has_date CHECK (status IN ('ready', 'not_sending') OR sent_on IS NOT NULL),
  CONSTRAINT hunt_submissions_ready_is_bare CHECK (status <> 'ready' OR (sent_on IS NULL AND outcome_on IS NULL AND paid_usd IS NULL AND outcome_reason IS NULL AND not_sending_reason IS NULL)),
  CONSTRAINT hunt_submissions_outcome_dated CHECK ((status IN ('paid', 'duplicate', 'rejected', 'not_sending')) = (outcome_on IS NOT NULL)),
  CONSTRAINT hunt_submissions_paid_amount CHECK ((status = 'paid') = (paid_usd IS NOT NULL)),
  CONSTRAINT hunt_submissions_rejected_reason CHECK (status <> 'rejected' OR outcome_reason IS NOT NULL),
  CONSTRAINT hunt_submissions_not_sending_reason CHECK ((status = 'not_sending') = (not_sending_reason IS NOT NULL)),
  CONSTRAINT hunt_submissions_not_sending_unsent CHECK (status <> 'not_sending' OR sent_on IS NULL),
  -- extraction and reduction: only a closed submission, both in the same step, the texts wiped, the lesson kept
  CONSTRAINT hunt_submissions_extract_closed CHECK (extracted_at IS NULL OR status IN ('paid', 'duplicate', 'rejected', 'not_sending')),
  CONSTRAINT hunt_submissions_reduce_with_extract CHECK ((extracted_at IS NULL) = (reduced_at IS NULL)),
  CONSTRAINT hunt_submissions_reduced_is_wiped CHECK (reduced_at IS NULL OR (report_text IS NULL AND proof_text IS NULL)),
  CONSTRAINT hunt_submissions_lesson_after_extract CHECK ((lesson_text IS NULL) = (extracted_at IS NULL))
);
CREATE INDEX hunt_submissions_status_idx ON hunt_submissions (status, created_at DESC);
CREATE INDEX hunt_submissions_run_idx ON hunt_submissions (run_key) WHERE run_key IS NOT NULL;
CREATE INDEX hunt_submissions_feed_idx ON hunt_submissions (outcome_on) WHERE extracted_at IS NULL AND status IN ('paid', 'duplicate', 'rejected', 'not_sending');

-- the status history: one row per creation, replacement, status change and acknowledgement; append-only. Never holds report, proof or
-- lesson text (only a one-line note). The 50-a-day limit counts the worker's 'created' and 'replaced' rows.
CREATE TABLE hunt_submission_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  package_key text NOT NULL REFERENCES hunt_submissions(package_key),
  event text NOT NULL CHECK (event IN ('created', 'replaced', 'status', 'extracted')),
  from_status text CHECK (from_status IS NULL OR from_status IN ('ready', 'not_sending', 'sent', 'more_info', 'paid', 'duplicate', 'rejected')),
  to_status text NOT NULL CHECK (to_status IN ('ready', 'not_sending', 'sent', 'more_info', 'paid', 'duplicate', 'rejected')),
  note text CHECK (note IS NULL OR (length(note) BETWEEN 1 AND 500 AND note !~ '[[:cntrl:]]')),
  by_who text NOT NULL CHECK (by_who IN ('owner', 'claude')),
  token_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((by_who = 'owner') = (event = 'status')),
  CHECK (by_who <> 'claude' OR token_id IS NOT NULL)
);
CREATE INDEX hunt_submission_events_key_idx ON hunt_submission_events (package_key, id);
CREATE INDEX hunt_submission_events_posts_idx ON hunt_submission_events (by_who, created_at DESC) WHERE event IN ('created', 'replaced');

-- The guard: identity fixed; the worker's replacement only while ready; the owner's status flow; closed is final; extraction once,
-- only of a closed submission and only together with the reduction; a reduced record is never refilled. A trigger, not a CHECK
-- function, so the runtime role needs no EXECUTE grant.
CREATE FUNCTION hunt_submissions_before_update() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE
  closed text[] := ARRAY['paid', 'duplicate', 'rejected', 'not_sending'];
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.package_key IS DISTINCT FROM OLD.package_key OR NEW.created_by IS DISTINCT FROM OLD.created_by
     OR NEW.created_token IS DISTINCT FROM OLD.created_token OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'submission %: the package key and the first post''s record are fixed', OLD.package_key USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.extracted_at IS NOT NULL THEN
    RAISE EXCEPTION 'submission %: extracted and reduced; it never changes again', OLD.package_key USING ERRCODE = 'check_violation';
  END IF;
  -- the package itself (what the worker wrote) changes only while it is ready, or is wiped by the reduction
  IF OLD.status <> 'ready' AND NEW.extracted_at IS NULL AND (NEW.programme IS DISTINCT FROM OLD.programme OR NEW.platform IS DISTINCT FROM OLD.platform
     OR NEW.bounty_program_id IS DISTINCT FROM OLD.bounty_program_id OR NEW.run_key IS DISTINCT FROM OLD.run_key OR NEW.title IS DISTINCT FROM OLD.title OR NEW.summary IS DISTINCT FROM OLD.summary
     OR NEW.bug_class IS DISTINCT FROM OLD.bug_class OR NEW.amount_at_risk_usd IS DISTINCT FROM OLD.amount_at_risk_usd
     OR NEW.report_text IS DISTINCT FROM OLD.report_text OR NEW.proof_text IS DISTINCT FROM OLD.proof_text) THEN
    RAISE EXCEPTION 'submission %: the package can be replaced only while it is ready', OLD.package_key USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF OLD.status = ANY (closed) THEN
      RAISE EXCEPTION 'submission %: % is closed and final', OLD.package_key, OLD.status USING ERRCODE = 'check_violation';
    END IF;
    IF NOT ((OLD.status = 'ready' AND NEW.status IN ('sent', 'not_sending'))
         OR (OLD.status = 'sent' AND NEW.status IN ('more_info', 'paid', 'duplicate', 'rejected'))
         OR (OLD.status = 'more_info' AND NEW.status IN ('sent', 'paid', 'duplicate', 'rejected'))) THEN
      RAISE EXCEPTION 'submission %: % cannot become %', OLD.package_key, OLD.status, NEW.status USING ERRCODE = 'check_violation';
    END IF;
  ELSIF OLD.status = ANY (closed) AND NEW.extracted_at IS NULL AND (NEW.outcome_on IS DISTINCT FROM OLD.outcome_on OR NEW.paid_usd IS DISTINCT FROM OLD.paid_usd
     OR NEW.outcome_reason IS DISTINCT FROM OLD.outcome_reason OR NEW.not_sending_reason IS DISTINCT FROM OLD.not_sending_reason OR NEW.sent_on IS DISTINCT FROM OLD.sent_on) THEN
    RAISE EXCEPTION 'submission %: a closed outcome is final', OLD.package_key USING ERRCODE = 'check_violation';
  END IF;
  -- the acknowledgement: only this step sets extracted_at, together with the reduction, and it changes no outcome
  IF NEW.extracted_at IS NOT NULL AND (NEW.status IS DISTINCT FROM OLD.status OR NEW.outcome_on IS DISTINCT FROM OLD.outcome_on OR NEW.paid_usd IS DISTINCT FROM OLD.paid_usd
     OR NEW.outcome_reason IS DISTINCT FROM OLD.outcome_reason OR NEW.not_sending_reason IS DISTINCT FROM OLD.not_sending_reason OR NEW.sent_on IS DISTINCT FROM OLD.sent_on
     OR NEW.platform_ref IS DISTINCT FROM OLD.platform_ref OR NEW.summary IS DISTINCT FROM OLD.summary OR NEW.title IS DISTINCT FROM OLD.title
     OR NEW.programme IS DISTINCT FROM OLD.programme OR NEW.platform IS DISTINCT FROM OLD.platform OR NEW.bounty_program_id IS DISTINCT FROM OLD.bounty_program_id
     OR NEW.run_key IS DISTINCT FROM OLD.run_key OR NEW.bug_class IS DISTINCT FROM OLD.bug_class OR NEW.amount_at_risk_usd IS DISTINCT FROM OLD.amount_at_risk_usd OR NEW.posts IS DISTINCT FROM OLD.posts
     OR NEW.report_text IS NOT NULL OR NEW.proof_text IS NOT NULL) THEN
    RAISE EXCEPTION 'submission %: the acknowledgement changes no outcome, keeps the title and the one-line summary and wipes the report and the proof', OLD.package_key USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.extracted_at IS NULL AND NEW.lesson_text IS NOT NULL THEN
    RAISE EXCEPTION 'submission %: a lesson is stored only with the acknowledgement', OLD.package_key USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER hunt_submissions_before_update BEFORE UPDATE ON hunt_submissions FOR EACH ROW EXECUTE FUNCTION hunt_submissions_before_update();
-- a new package always starts ready, unextracted, with nothing the owner says
CREATE FUNCTION hunt_submissions_before_insert() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF NEW.status <> 'ready' OR NEW.extracted_at IS NOT NULL OR NEW.reduced_at IS NOT NULL OR NEW.lesson_text IS NOT NULL THEN
    RAISE EXCEPTION 'a new submission starts ready, with no outcome and no lesson' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER hunt_submissions_before_insert BEFORE INSERT ON hunt_submissions FOR EACH ROW EXECUTE FUNCTION hunt_submissions_before_insert();
CREATE FUNCTION hunt_submissions_no_delete() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN RAISE EXCEPTION '% rows are never deleted', TG_TABLE_NAME USING ERRCODE = 'check_violation'; END $$;
CREATE TRIGGER hunt_submissions_no_delete BEFORE DELETE ON hunt_submissions FOR EACH ROW EXECUTE FUNCTION hunt_submissions_no_delete();
CREATE FUNCTION hunt_submission_events_append_only() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN RAISE EXCEPTION 'hunt_submission_events is append-only' USING ERRCODE = 'check_violation'; END $$;
CREATE TRIGGER hunt_submission_events_no_change BEFORE UPDATE OR DELETE ON hunt_submission_events FOR EACH ROW EXECUTE FUNCTION hunt_submission_events_append_only();

COMMENT ON TABLE hunt_submissions IS 'PRIVATE: ready-to-send packages from live hunts (an unfixed bug in a live system). Created by the nightly hunt worker through the council participant route (claude only, live mode only, 50 posts a day, create-only); the owner sends each one himself and records the outcome (hub login); the worker pulls closed outcomes and acknowledges them with a lesson, which wipes report_text and proof_text in the same transaction. Never public, never in the Results tab, never logged; the hub sends nothing';
COMMENT ON COLUMN hunt_submissions.id IS 'row id, increasing in insert order';
COMMENT ON COLUMN hunt_submissions.package_key IS 'the package, chosen by the worker: lower-case letters, digits, dot, underscore and dash, 3 to 120 characters; one row per package; a repeat post of the same key replaces the package only while it is ready';
COMMENT ON COLUMN hunt_submissions.programme IS 'the bounty programme the package is for, as the worker stated it (untrusted text, one line, at most 120 characters)';
COMMENT ON COLUMN hunt_submissions.platform IS 'where the owner sends it (Immunefi, HackerOne, Cantina ...), as the worker stated it (untrusted text, one line, at most 40 characters)';
COMMENT ON COLUMN hunt_submissions.bounty_program_id IS 'the hub''s own bounty record (bounty_programs.id) when the worker gave one that exists; empty otherwise';
COMMENT ON COLUMN hunt_submissions.run_key IS 'the hunt run that made the package (the same run key as hunt_progress and hunt_results: lower-case letters, digits, dot, underscore and dash, 3 to 120 characters), when the worker gives one; empty for a package posted without it. Links the package to its run so Today''s film can show, for that run only, how many packages are ready, sent or waiting and the recorded outcome (never their text). Part of the package: replaced only while ready, unchanged by the acknowledgement';
COMMENT ON COLUMN hunt_submissions.title IS 'the report''s title (untrusted text, one line, at most 200 characters); kept after the reduction';
COMMENT ON COLUMN hunt_submissions.summary IS 'one line saying what the bug is, in plain English (at most 300 characters); the only description kept after the reduction';
COMMENT ON COLUMN hunt_submissions.bug_class IS 'the kind of bug as a short key (lower-case letters, digits, underscore and dash, at most 60), e.g. access-control, rounding, reentrancy; counted per class by the worker''s outcome ledger';
COMMENT ON COLUMN hunt_submissions.amount_at_risk_usd IS 'the worker''s figure for the money at risk, in US dollars, when it gives one (not a promise of a payout)';
COMMENT ON COLUMN hunt_submissions.report_text IS 'SENSITIVE: the full report as it would be sent (up to 200,000 characters). Owner detail route and, once closed, the worker''s outcomes feed only; wiped (NULL) when the worker acknowledges the outcome; never public, never logged';
COMMENT ON COLUMN hunt_submissions.proof_text IS 'SENSITIVE: the proof (test, command and its output) as it would be sent (up to 200,000 characters). Same rules as report_text; wiped with it';
COMMENT ON COLUMN hunt_submissions.status IS 'ready (waiting for the owner to send it) | not_sending (the owner decided not to; closed) | sent (the owner sent it on the platform) | more_info (the platform asked for more information) | paid | duplicate | rejected (closed). Only the owner changes it; closed statuses are final';
COMMENT ON COLUMN hunt_submissions.sent_on IS 'the day the owner says he sent it (set by "I sent it")';
COMMENT ON COLUMN hunt_submissions.platform_ref IS 'the platform''s reference for the report (an id or a link), when the owner gives one (one line, at most 200 characters)';
COMMENT ON COLUMN hunt_submissions.outcome_on IS 'the day the outcome came (paid, duplicate, rejected) or the owner decided not to send; set exactly when the submission is closed; not before sent_on';
COMMENT ON COLUMN hunt_submissions.paid_usd IS 'what the platform paid, in US dollars (set exactly when the status is paid)';
COMMENT ON COLUMN hunt_submissions.outcome_reason IS 'why it was rejected (required), or the owner''s note on a duplicate or a payment (one line, at most 500 characters)';
COMMENT ON COLUMN hunt_submissions.not_sending_reason IS 'why the owner decided not to send it (set exactly when the status is not_sending; one line, at most 500 characters)';
COMMENT ON COLUMN hunt_submissions.lesson_text IS 'PRIVATE, kept for good: the worker''s full technical lesson from the outcome (root cause pattern, why it was accepted or rejected, which step should have caught it), sent with the acknowledgement; up to 20,000 characters; read back by the worker at the start of every hunt; never public';
COMMENT ON COLUMN hunt_submissions.extracted_at IS 'when the worker acknowledged that it took the lesson (set once, only for a closed submission, together with reduced_at)';
COMMENT ON COLUMN hunt_submissions.reduced_at IS 'when report_text and proof_text were wiped, leaving the title and the one-line summary; always the same step as extracted_at';
COMMENT ON COLUMN hunt_submissions.posts IS 'how many accepted posts made this package (1, then 2 after a replacement while ready ...)';
COMMENT ON COLUMN hunt_submissions.created_by IS 'the council participant who posted it: claude only';
COMMENT ON COLUMN hunt_submissions.created_token IS 'id of the council participant token of the first post (council_participant_tokens.id; no foreign key, so the council rolls back independently)';
COMMENT ON COLUMN hunt_submissions.created_at IS 'when the hub stored the first post of this package';
COMMENT ON COLUMN hunt_submissions.updated_at IS 'when the package, its status or its acknowledgement last changed';
COMMENT ON TABLE hunt_submission_events IS 'append-only history of each submission: created and replaced (the worker), status (the owner), extracted (the worker''s acknowledgement, which reduced the record); holds no report, proof or lesson text; the 50-a-day limit counts the worker''s created and replaced rows; never public';
COMMENT ON COLUMN hunt_submission_events.id IS 'event id, increasing in insert order';
COMMENT ON COLUMN hunt_submission_events.package_key IS 'the submission (hunt_submissions.package_key)';
COMMENT ON COLUMN hunt_submission_events.event IS 'created | replaced (a repeat post while ready) | status (an owner change) | extracted (acknowledged and reduced)';
COMMENT ON COLUMN hunt_submission_events.from_status IS 'the status before the event (empty for created)';
COMMENT ON COLUMN hunt_submission_events.to_status IS 'the status after the event';
COMMENT ON COLUMN hunt_submission_events.note IS 'a one-line note: the platform reference, the amount paid or the owner''s reason (never report, proof or lesson text)';
COMMENT ON COLUMN hunt_submission_events.by_who IS 'owner (a status change, hub login) | claude (the worker: created, replaced, extracted)';
COMMENT ON COLUMN hunt_submission_events.token_id IS 'id of the council participant token for the worker''s events (no foreign key); empty for the owner';
COMMENT ON COLUMN hunt_submission_events.created_at IS 'when the hub recorded the event';
