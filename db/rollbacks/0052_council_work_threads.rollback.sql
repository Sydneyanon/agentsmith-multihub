-- Rollback of 0052_council_work_threads.sql: restores the 0049 schema exactly (constraints, guard functions; drops the work-thread
-- trigger, function and column). Council records are append-only, so it REFUSES while any work thread exists: then stop the work
-- threads with their kill switches (or the global kill switch) instead; on a throwaway database, roll back 0049 itself.
BEGIN;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM council_threads WHERE kind = 'work' OR created_by <> 'owner') THEN
    RAISE EXCEPTION 'rollback of 0052 refused: work threads exist (council records are append-only); switch their kill switches on instead';
  END IF;
END $$;
CREATE OR REPLACE FUNCTION council_messages_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE
  t record; prev record; tok record; st text; thread_killed boolean; global_killed boolean; last_owner integer; n integer;
BEGIN
  -- one writer per thread at a time (the API takes the same lock first, so its rule check and this insert see the same thread)
  PERFORM pg_advisory_xact_lock(hashtextextended('council:' || NEW.thread_id::text, 0));
  SELECT * INTO t FROM council_threads WHERE id = NEW.thread_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'council refused (thread_not_found)' USING ERRCODE = 'check_violation'; END IF;

  SELECT seq, chain_sha256 INTO prev FROM council_messages WHERE thread_id = NEW.thread_id ORDER BY seq DESC LIMIT 1;
  IF NEW.seq IS NULL THEN NEW.seq := COALESCE(prev.seq, 0) + 1;
  ELSIF NEW.seq <> COALESCE(prev.seq, 0) + 1 THEN
    RAISE EXCEPTION 'council refused (seq_not_next): seq % given, % expected', NEW.seq, COALESCE(prev.seq, 0) + 1 USING ERRCODE = 'check_violation';
  END IF;
  NEW.created_at := now();
  NEW.prev_chain_sha256 := prev.chain_sha256;
  NEW.chain_sha256 := encode(sha256(convert_to(concat_ws('|', COALESCE(prev.chain_sha256, 'genesis:' || NEW.thread_id::text), NEW.seq::text,
    NEW.author_kind, NEW.relay, NEW.message_type, NEW.content_sha256), 'UTF8')), 'hex');
  -- the "adds" key is computed HERE (lower-case ASCII letters and digits, single spaces), so a client cannot forge a novel one
  IF NEW.adds IS NULL THEN NEW.adds_key := NULL;
  ELSE
    NEW.adds_key := btrim(regexp_replace(lower(NEW.adds), '[^a-z0-9]+', ' ', 'g'));
    IF char_length(NEW.adds_key) < 3 THEN RAISE EXCEPTION 'council refused (adds_required): the adds item has no words' USING ERRCODE = 'check_violation'; END IF;
  END IF;

  st := COALESCE((SELECT kind FROM council_thread_events WHERE thread_id = NEW.thread_id AND kind IN ('closed', 'stopped', 'reopened') ORDER BY id DESC LIMIT 1), 'reopened');
  IF NEW.author_kind = 'owner' THEN
    IF st <> 'reopened' THEN RAISE EXCEPTION 'council refused (thread_not_open): the thread is %; reopen it first', st USING ERRCODE = 'check_violation'; END IF;
    RETURN NEW;
  END IF;

  -- an AI-authored message (direct with a token, or relayed by the owner)
  IF NEW.credential_id IS NOT NULL THEN
    SELECT p.participant, p.expires_at, (r.token_id IS NOT NULL) AS revoked INTO tok
      FROM council_participant_tokens p LEFT JOIN council_token_revocations r ON r.token_id = p.id WHERE p.id = NEW.credential_id;
    IF NOT FOUND OR tok.participant <> NEW.author_kind OR tok.revoked OR tok.expires_at <= now() THEN
      RAISE EXCEPTION 'council refused (credential_invalid): the credential is not a live token of participant %', NEW.author_kind USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  global_killed := COALESCE((SELECT global_kill FROM council_settings ORDER BY id DESC LIMIT 1), false);
  IF global_killed THEN RAISE EXCEPTION 'council refused (kill_switch_global): the global kill switch is on' USING ERRCODE = 'check_violation'; END IF;
  thread_killed := COALESCE((SELECT kind = 'kill_on' FROM council_thread_events WHERE thread_id = NEW.thread_id AND kind IN ('kill_on', 'kill_off') ORDER BY id DESC LIMIT 1), false);
  IF thread_killed THEN RAISE EXCEPTION 'council refused (kill_switch_thread): this thread''s kill switch is on' USING ERRCODE = 'check_violation'; END IF;
  IF st <> 'reopened' THEN RAISE EXCEPTION 'council refused (thread_not_open): the thread is %', st USING ERRCODE = 'check_violation'; END IF;
  IF t.private AND NEW.author_kind <> 'claude' THEN RAISE EXCEPTION 'council refused (thread_private): only the owner and Claude take part in a private thread' USING ERRCODE = 'check_violation'; END IF;
  SELECT max(seq) INTO last_owner FROM council_messages WHERE thread_id = NEW.thread_id AND author_kind = 'owner';
  IF last_owner IS NULL THEN RAISE EXCEPTION 'council refused (no_owner_message)' USING ERRCODE = 'check_violation'; END IF;
  IF t.kind = 'chat' THEN
    IF NEW.message_type = 'summary' THEN RAISE EXCEPTION 'council refused (summary_refine_only): a summary closes a refine round; this is a chat thread' USING ERRCODE = 'check_violation'; END IF;
    SELECT count(*) INTO n FROM council_messages WHERE thread_id = NEW.thread_id AND seq > last_owner;
    IF n >= (t.limits->>'max_ai_streak')::int THEN
      RAISE EXCEPTION 'council refused (ai_streak_limit): % AI messages in a row without an owner message', n USING ERRCODE = 'check_violation';
    END IF;
  ELSE
    SELECT count(*) INTO n FROM council_messages WHERE thread_id = NEW.thread_id AND seq > last_owner AND message_type = 'message';
    IF NEW.message_type = 'message' AND n >= (t.limits->>'max_refine_exchanges')::int THEN
      RAISE EXCEPTION 'council refused (summary_required): % exchanges reached; only the closing summary is accepted', n USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.message_type = 'summary' AND n < 1 THEN RAISE EXCEPTION 'council refused (summary_too_early): no exchange to summarise yet' USING ERRCODE = 'check_violation'; END IF;
    IF NEW.message_type = 'message' AND NEW.adds_key IS NULL THEN
      RAISE EXCEPTION 'council refused (adds_required): a refine turn must name what it adds' USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.adds_key IS NOT NULL AND EXISTS (SELECT 1 FROM council_messages WHERE thread_id = NEW.thread_id AND adds_key = NEW.adds_key) THEN
      RAISE EXCEPTION 'council refused (adds_repeated): that point was already added in this thread' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION council_messages_after_summary() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  INSERT INTO council_thread_events (thread_id, kind, actor, reason) VALUES (NEW.thread_id, 'stopped', 'system', 'summary posted (message ' || NEW.seq || '); waiting for the owner');
  RETURN NULL;
END $$;
ALTER TABLE council_thread_events DROP CONSTRAINT council_thread_events_check;
ALTER TABLE council_thread_events ADD CONSTRAINT council_thread_events_check CHECK (kind IN ('stopped', 'message_rejected') OR actor = 'owner');
DROP TRIGGER council_threads_before_insert ON council_threads;
DROP FUNCTION council_threads_guard();
ALTER TABLE council_threads DROP CONSTRAINT council_threads_work_shape;
ALTER TABLE council_threads DROP CONSTRAINT council_threads_work_opener;
ALTER TABLE council_threads DROP COLUMN opened_credential;
ALTER TABLE council_threads DROP CONSTRAINT council_threads_created_by_check;
ALTER TABLE council_threads ADD CONSTRAINT council_threads_created_by_check CHECK (created_by = 'owner');
ALTER TABLE council_threads DROP CONSTRAINT council_threads_kind_check;
ALTER TABLE council_threads ADD CONSTRAINT council_threads_kind_check CHECK (kind IN ('chat', 'refine'));
COMMIT;
