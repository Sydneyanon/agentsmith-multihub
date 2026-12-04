-- 0052 (Council work threads): TSK-approved guard change, 2026-12-05 ("You and Grok run the brief phases on the council yourselves").
-- Rollback: db/rollbacks/0052_council_work_threads.rollback.sql. Requires 0049.
--
-- Adds ONE thread kind, 'work', and changes nothing for 'chat' and 'refine' (their rules, limits 3 / 8 and summaries are as in 0049):
--   * a work thread is opened by the owner, or by claude or grok with a LIVE participant token of that same participant
--     (council_threads.created_by + opened_credential, checked by council_threads_guard); it is never private;
--   * only the owner, claude and grok post in it (gpt is refused: work_participants_only); no owner message is required;
--   * at most 40 messages (max_work_messages, every author counted): from the 40th on, an AI may post only the closing SUMMARY,
--     which CLOSES the thread (event 'closed', actor 'system'); a new phase is a new thread;
--   * unchanged: both kill switches, the hash chain, append-only tables, the owner may post, stop (kill switch) or close at any time,
--     and participant tokens still reach only /v1/council/participant/* (no approval, deploy or spend route accepts them).
-- TALK ONLY, as 0049: nothing outside apps/api/src/council reads these tables.

ALTER TABLE council_threads DROP CONSTRAINT council_threads_kind_check;
ALTER TABLE council_threads ADD CONSTRAINT council_threads_kind_check CHECK (kind IN ('chat', 'refine', 'work'));
ALTER TABLE council_threads DROP CONSTRAINT council_threads_created_by_check;
ALTER TABLE council_threads ADD CONSTRAINT council_threads_created_by_check CHECK (created_by = 'owner' OR (kind = 'work' AND created_by IN ('claude', 'grok')));
ALTER TABLE council_threads ADD COLUMN opened_credential uuid REFERENCES council_participant_tokens(id);
ALTER TABLE council_threads ADD CONSTRAINT council_threads_work_opener CHECK ((created_by = 'owner') = (opened_credential IS NULL));
ALTER TABLE council_threads ADD CONSTRAINT council_threads_work_shape CHECK (kind <> 'work' OR (NOT private AND jsonb_typeof(limits->'max_work_messages') = 'number'
  AND (limits->>'max_work_messages')::int BETWEEN 1 AND 40));
COMMENT ON COLUMN council_threads.opened_credential IS 'work threads opened by claude or grok: the participant token used (a live token of that participant, checked on insert); NULL when the owner opened the thread';

-- a participant opens a work thread only with a live token of its own
CREATE FUNCTION council_threads_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE tok record;
BEGIN
  -- owner rows, and any non-work row (the created_by CHECK refuses a participant there, exactly as in 0049)
  IF NEW.created_by = 'owner' OR NEW.kind <> 'work' THEN RETURN NEW; END IF;
  SELECT p.participant, p.expires_at, (r.token_id IS NOT NULL) AS revoked INTO tok
    FROM council_participant_tokens p LEFT JOIN council_token_revocations r ON r.token_id = p.id WHERE p.id = NEW.opened_credential;
  IF NOT FOUND OR tok.participant <> NEW.created_by OR tok.revoked OR tok.expires_at <= now() THEN
    RAISE EXCEPTION 'council refused (credential_invalid): the credential is not a live token of participant %', NEW.created_by USING ERRCODE = 'check_violation';
  END IF;
  IF COALESCE((SELECT global_kill FROM council_settings ORDER BY id DESC LIMIT 1), false) THEN
    RAISE EXCEPTION 'council refused (kill_switch_global): the global kill switch is on' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER council_threads_before_insert BEFORE INSERT ON council_threads FOR EACH ROW EXECUTE FUNCTION council_threads_guard();

-- a work thread closes with its summary (the system closes it, as it stops a refine round)
ALTER TABLE council_thread_events DROP CONSTRAINT council_thread_events_check;
ALTER TABLE council_thread_events ADD CONSTRAINT council_thread_events_check CHECK (kind IN ('stopped', 'message_rejected') OR actor = 'owner' OR (kind = 'closed' AND actor = 'system'));

-- The 0049 guard with one added branch for 'work' (chat and refine are unchanged, statement for statement).
CREATE OR REPLACE FUNCTION council_messages_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE
  t record; prev record; tok record; st text; thread_killed boolean; global_killed boolean; last_owner integer; n integer;
BEGIN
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

  IF t.kind = 'work' THEN
    IF NEW.author_kind NOT IN ('claude', 'grok') THEN
      RAISE EXCEPTION 'council refused (work_participants_only): only the owner, Claude and Grok take part in a work thread' USING ERRCODE = 'check_violation';
    END IF;
    SELECT count(*) INTO n FROM council_messages WHERE thread_id = NEW.thread_id;
    IF NEW.message_type = 'message' AND n >= (t.limits->>'max_work_messages')::int THEN
      RAISE EXCEPTION 'council refused (work_cap_reached): % messages reached; only the closing summary is accepted', n USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.message_type = 'summary' AND NOT EXISTS (SELECT 1 FROM council_messages WHERE thread_id = NEW.thread_id AND author_kind <> 'owner') THEN
      RAISE EXCEPTION 'council refused (summary_too_early): no exchange to summarise yet' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;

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

-- A refine round STOPS with its summary (unchanged); a work thread CLOSES with its summary.
CREATE OR REPLACE FUNCTION council_messages_after_summary() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF (SELECT kind FROM council_threads WHERE id = NEW.thread_id) = 'work' THEN
    INSERT INTO council_thread_events (thread_id, kind, actor, reason) VALUES (NEW.thread_id, 'closed', 'system', 'work summary posted (message ' || NEW.seq || '); a new phase is a new thread');
  ELSE
    INSERT INTO council_thread_events (thread_id, kind, actor, reason) VALUES (NEW.thread_id, 'stopped', 'system', 'summary posted (message ' || NEW.seq || '); waiting for the owner');
  END IF;
  RETURN NULL;
END $$;
