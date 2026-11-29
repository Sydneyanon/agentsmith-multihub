-- DRAFT 0049 (Council): the private hub chat where the owner talks to Claude, Grok and GPT and the three refine the owner's ideas.
-- Number 0049 is the one docs/architecture/grok-lessons-proposal.md §4.10 reserves for the private hub chat. Never in db/migrations:
-- the runner cannot apply it, the release image does not ship it, and it is applied to THROWAWAY databases only
-- (apps/api/src/integration/drafts.ts applyCouncilDraft). Rollback: 0049_council.rollback.sql (same directory). Requires nothing but
-- PostgreSQL >= 13 (gen_random_uuid, sha256): it references no existing table, so applying or rolling it back touches no other record.
--
-- TALK ONLY. Nothing in the system reads these tables except the Council module (apps/api/src/council/**): no engine, tier rule,
-- evidence rule, approval or metric. A message is untrusted text; it is never interpreted as a command.
--
--   council_participant_tokens   owner-issued, scoped credentials of the AI participants (claude, grok, gpt): SHA-256 of the secret
--                                only; scope 'council_post' (read threads, post as that participant; nothing else). Append-only.
--   council_token_revocations    a revocation is a new row (append-only); a token with a row here is refused.
--   council_threads              one row per thread, created by the owner only: kind chat|refine, private flag, limits. Append-only.
--   council_messages             append-only, gap-free seq per thread, SHA-256 of the content, a hash chain per thread
--                                (chain_sha256 over the previous link, seq, author, relay, type and content hash), size-capped.
--   council_thread_events        thread status changes (closed / reopened / stopped), the per-thread kill switch (kill_on/kill_off)
--                                and refused posts (message_rejected). The thread's status is the latest status event.
--   council_settings             the GLOBAL kill switch as append-only rows; the latest row is the state (no row: off).
--   council_thread_state         view: status and kill state of each thread, derived from the events.
-- Database guards (whoever inserts): no UPDATE, DELETE or TRUNCATE on any table; seq assigned and checked; the chain computed here;
-- an AI message is refused while either kill switch is on, when the thread is not open, when its credential is not a live token of
-- the same participant, on a private thread (only the owner and Claude), beyond 3 consecutive AI messages in a chat thread, beyond the
-- refine exchange limit (then only a SUMMARY is accepted), and for a refine turn without a new "adds" item. A summary stops the thread.

CREATE FUNCTION council_reject_mutation() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  RAISE EXCEPTION 'council refused (append_only): % on % is not allowed; council records are append-only', TG_OP, TG_TABLE_NAME USING ERRCODE = 'check_violation';
END $$;

CREATE TABLE council_participant_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  participant text NOT NULL CHECK (participant IN ('claude', 'grok', 'gpt')),
  scope text NOT NULL DEFAULT 'council_post' CHECK (scope = 'council_post'),
  label text NOT NULL CHECK (char_length(label) BETWEEN 1 AND 100),
  secret_sha256 text NOT NULL UNIQUE CHECK (secret_sha256 ~ '^[0-9a-f]{64}$'),
  created_by text NOT NULL CHECK (created_by = 'owner'),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  CHECK (expires_at > created_at AND expires_at <= created_at + interval '366 days')
);
CREATE TRIGGER council_participant_tokens_immutable BEFORE UPDATE OR DELETE ON council_participant_tokens FOR EACH ROW EXECUTE FUNCTION council_reject_mutation();
CREATE TRIGGER council_participant_tokens_no_truncate BEFORE TRUNCATE ON council_participant_tokens FOR EACH STATEMENT EXECUTE FUNCTION council_reject_mutation();

CREATE TABLE council_token_revocations (
  token_id uuid PRIMARY KEY REFERENCES council_participant_tokens(id),
  revoked_by text NOT NULL CHECK (revoked_by = 'owner'),
  reason text CHECK (reason IS NULL OR char_length(reason) <= 500),
  revoked_at timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER council_token_revocations_immutable BEFORE UPDATE OR DELETE ON council_token_revocations FOR EACH ROW EXECUTE FUNCTION council_reject_mutation();
CREATE TRIGGER council_token_revocations_no_truncate BEFORE TRUNCATE ON council_token_revocations FOR EACH STATEMENT EXECUTE FUNCTION council_reject_mutation();

CREATE TABLE council_threads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('chat', 'refine')),
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
  created_by text NOT NULL DEFAULT 'owner' CHECK (created_by = 'owner'),
  -- private: never exported for GPT/Grok, and only the owner and Claude may read or post (Grok's and GPT's tokens cannot)
  private boolean NOT NULL DEFAULT false,
  limits jsonb NOT NULL DEFAULT '{"max_ai_streak": 3, "max_refine_exchanges": 8}'::jsonb CHECK (
    jsonb_typeof(limits) = 'object' AND jsonb_typeof(limits->'max_ai_streak') = 'number' AND jsonb_typeof(limits->'max_refine_exchanges') = 'number'
    AND (limits->>'max_ai_streak')::int BETWEEN 1 AND 3 AND (limits->>'max_refine_exchanges')::int BETWEEN 1 AND 8),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER council_threads_immutable BEFORE UPDATE OR DELETE ON council_threads FOR EACH ROW EXECUTE FUNCTION council_reject_mutation();
CREATE TRIGGER council_threads_no_truncate BEFORE TRUNCATE ON council_threads FOR EACH STATEMENT EXECUTE FUNCTION council_reject_mutation();

CREATE TABLE council_thread_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  thread_id uuid NOT NULL REFERENCES council_threads(id),
  kind text NOT NULL CHECK (kind IN ('closed', 'reopened', 'stopped', 'kill_on', 'kill_off', 'message_rejected')),
  actor text NOT NULL CHECK (actor IN ('owner', 'system', 'claude', 'grok', 'gpt')),
  reason text CHECK (reason IS NULL OR char_length(reason) <= 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  -- only the owner closes, reopens or switches a thread's kill switch; the system stops a thread (a summary); anyone's refusal is logged
  CHECK (kind IN ('stopped', 'message_rejected') OR actor = 'owner'),
  CHECK (kind <> 'stopped' OR actor = 'system')
);
CREATE INDEX council_thread_events_thread ON council_thread_events (thread_id, id);
CREATE TRIGGER council_thread_events_immutable BEFORE UPDATE OR DELETE ON council_thread_events FOR EACH ROW EXECUTE FUNCTION council_reject_mutation();
CREATE TRIGGER council_thread_events_no_truncate BEFORE TRUNCATE ON council_thread_events FOR EACH STATEMENT EXECUTE FUNCTION council_reject_mutation();

CREATE TABLE council_settings (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  global_kill boolean NOT NULL,
  set_by text NOT NULL CHECK (set_by = 'owner'),
  reason text CHECK (reason IS NULL OR char_length(reason) <= 500),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER council_settings_immutable BEFORE UPDATE OR DELETE ON council_settings FOR EACH ROW EXECUTE FUNCTION council_reject_mutation();
CREATE TRIGGER council_settings_no_truncate BEFORE TRUNCATE ON council_settings FOR EACH STATEMENT EXECUTE FUNCTION council_reject_mutation();

CREATE TABLE council_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id uuid NOT NULL REFERENCES council_threads(id),
  seq integer NOT NULL CHECK (seq >= 1),
  author_kind text NOT NULL CHECK (author_kind IN ('owner', 'claude', 'grok', 'gpt')),
  author_label text NOT NULL CHECK (char_length(author_label) BETWEEN 1 AND 100),
  -- direct: the owner (operator bearer) or a participant with its own token; owner_relay: the owner pasted an AI's reply
  relay text NOT NULL CHECK (relay IN ('direct', 'owner_relay')),
  credential_id uuid REFERENCES council_participant_tokens(id),
  addressed_to text[] NOT NULL DEFAULT '{}' CHECK (addressed_to <@ ARRAY['claude', 'grok', 'gpt']::text[] AND cardinality(addressed_to) <= 3),
  message_type text NOT NULL DEFAULT 'message' CHECK (message_type IN ('message', 'summary')),
  summary jsonb,
  adds text CHECK (adds IS NULL OR char_length(adds) BETWEEN 3 AND 500),
  adds_key text,
  content text NOT NULL CHECK (char_length(content) BETWEEN 1 AND 16000 AND octet_length(content) <= 65536),
  content_sha256 text NOT NULL CHECK (content_sha256 = encode(sha256(convert_to(content, 'UTF8')), 'hex')),
  prev_chain_sha256 text CHECK (prev_chain_sha256 IS NULL OR prev_chain_sha256 ~ '^[0-9a-f]{64}$'),
  chain_sha256 text NOT NULL CHECK (chain_sha256 ~ '^[0-9a-f]{64}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (thread_id, seq),
  CHECK ((seq = 1) = (prev_chain_sha256 IS NULL)),
  CHECK (author_kind <> 'owner' OR (author_label = 'owner' AND relay = 'direct' AND credential_id IS NULL AND message_type = 'message' AND adds IS NULL)),
  CHECK (relay <> 'owner_relay' OR (author_kind <> 'owner' AND credential_id IS NULL)),
  CHECK (relay <> 'direct' OR author_kind = 'owner' OR credential_id IS NOT NULL),
  CHECK ((message_type = 'summary') = (summary IS NOT NULL)),
  CHECK (summary IS NULL OR (jsonb_typeof(summary) = 'object' AND summary ?& ARRAY['refined_idea', 'agreements', 'disagreements', 'open_questions', 'effort_cost', 'decisions']
    AND octet_length(summary::text) <= 65536)),
  CHECK ((adds IS NULL) = (adds_key IS NULL))
);
CREATE INDEX council_messages_author_time ON council_messages (author_kind, created_at);
CREATE INDEX council_messages_adds ON council_messages (thread_id, adds_key) WHERE adds_key IS NOT NULL;

CREATE FUNCTION council_messages_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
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
CREATE TRIGGER council_messages_before_insert BEFORE INSERT ON council_messages FOR EACH ROW EXECUTE FUNCTION council_messages_guard();
CREATE TRIGGER council_messages_immutable BEFORE UPDATE OR DELETE ON council_messages FOR EACH ROW EXECUTE FUNCTION council_reject_mutation();
CREATE TRIGGER council_messages_no_truncate BEFORE TRUNCATE ON council_messages FOR EACH STATEMENT EXECUTE FUNCTION council_reject_mutation();

-- A refine round ends with its summary: the thread then STOPS for the owner (in the same transaction as the summary).
CREATE FUNCTION council_messages_after_summary() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  INSERT INTO council_thread_events (thread_id, kind, actor, reason) VALUES (NEW.thread_id, 'stopped', 'system', 'summary posted (message ' || NEW.seq || '); waiting for the owner');
  RETURN NULL;
END $$;
CREATE TRIGGER council_messages_stop_on_summary AFTER INSERT ON council_messages FOR EACH ROW WHEN (NEW.message_type = 'summary') EXECUTE FUNCTION council_messages_after_summary();

CREATE VIEW council_thread_state AS
  SELECT t.id AS thread_id,
    CASE COALESCE((SELECT e.kind FROM council_thread_events e WHERE e.thread_id = t.id AND e.kind IN ('closed', 'stopped', 'reopened') ORDER BY e.id DESC LIMIT 1), 'reopened')
      WHEN 'closed' THEN 'closed' WHEN 'stopped' THEN 'stopped' ELSE 'open' END AS status,
    COALESCE((SELECT e.kind = 'kill_on' FROM council_thread_events e WHERE e.thread_id = t.id AND e.kind IN ('kill_on', 'kill_off') ORDER BY e.id DESC LIMIT 1), false) AS killed,
    (SELECT max(m.created_at) FROM council_messages m WHERE m.thread_id = t.id) AS last_message_at,
    (SELECT count(*)::int FROM council_messages m WHERE m.thread_id = t.id) AS message_count
  FROM council_threads t;
