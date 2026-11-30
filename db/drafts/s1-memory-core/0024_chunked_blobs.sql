-- DRAFT 0024 (USX slice S1 / full-plan M1): chunked blobs. Store a document larger than research_blobs' 1 MiB limit as a manifest over
-- content-addressed chunks, addressed by the sha256 of the WHOLE document and re-hashed on read. DEV-ONLY: applied to disposable
-- databases by tests (apps/api/src/integration/drafts.ts). Not in db/migrations, never applied to production. Needs 0007.
BEGIN;

CREATE TABLE research_chunked_blobs (
  content_sha256 text PRIMARY KEY CHECK (content_sha256 ~ '^[a-f0-9]{64}$'),
  size_bytes bigint NOT NULL CHECK (size_bytes >= 0),
  chunk_size integer NOT NULL CHECK (chunk_size BETWEEN 1 AND 1048576),
  chunk_count integer NOT NULL CHECK (chunk_count >= 1),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER research_chunked_blobs_immutable BEFORE UPDATE OR DELETE ON research_chunked_blobs
  FOR EACH ROW EXECUTE FUNCTION research_reject_mutation();

CREATE TABLE research_chunked_blob_parts (
  content_sha256 text NOT NULL REFERENCES research_chunked_blobs(content_sha256),
  ordinal integer NOT NULL CHECK (ordinal >= 0),
  chunk_sha256 text NOT NULL REFERENCES research_blobs(content_sha256),  -- RESTRICT: a cited chunk cannot be deleted
  PRIMARY KEY (content_sha256, ordinal)
);
CREATE INDEX research_chunked_blob_parts_chunk ON research_chunked_blob_parts(chunk_sha256);
CREATE TRIGGER research_chunked_blob_parts_immutable BEFORE UPDATE OR DELETE ON research_chunked_blob_parts
  FOR EACH ROW EXECUTE FUNCTION research_reject_mutation();

-- Re-hashes on read: reassembles the chunks in order, checks the count and byte length, and refuses unless the reassembled sha256
-- equals the key. A tampered or missing chunk is therefore refused at read time.
CREATE FUNCTION research_read_chunked_blob(p_content_sha256 text) RETURNS bytea LANGUAGE plpgsql STABLE AS $$
DECLARE meta research_chunked_blobs; assembled bytea := '\x'; got integer := 0; r record;
BEGIN
  SELECT * INTO meta FROM research_chunked_blobs WHERE content_sha256 = p_content_sha256;
  IF NOT FOUND THEN RAISE EXCEPTION 'chunked blob % not found', p_content_sha256 USING ERRCODE = 'no_data_found'; END IF;
  FOR r IN SELECT b.content FROM research_chunked_blob_parts p JOIN research_blobs b ON b.content_sha256 = p.chunk_sha256
           WHERE p.content_sha256 = p_content_sha256 ORDER BY p.ordinal LOOP
    assembled := assembled || r.content; got := got + 1;
  END LOOP;
  IF got <> meta.chunk_count THEN
    RAISE EXCEPTION 'chunked blob %: % of % chunks present (a chunk is missing or evicted)', p_content_sha256, got, meta.chunk_count USING ERRCODE = 'check_violation'; END IF;
  IF octet_length(assembled) <> meta.size_bytes THEN
    RAISE EXCEPTION 'chunked blob %: reassembled % bytes, expected %', p_content_sha256, octet_length(assembled), meta.size_bytes USING ERRCODE = 'check_violation'; END IF;
  IF encode(sha256(assembled), 'hex') <> p_content_sha256 THEN
    RAISE EXCEPTION 'chunked blob %: reassembled content hash mismatch (tampered)', p_content_sha256 USING ERRCODE = 'check_violation'; END IF;
  RETURN assembled;
END; $$;

-- Extend eviction: a chunk cited by a chunked blob can never be evicted (clear message; the FK is the backstop).
CREATE OR REPLACE FUNCTION evict_research_blob(p_sha256 text, p_reason text, p_actor text) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE blob_size integer;
BEGIN
  IF EXISTS (SELECT 1 FROM evidence_spans WHERE blob_sha256 = p_sha256) THEN
    RAISE EXCEPTION 'blob % is cited as evidence and cannot be evicted', p_sha256; END IF;
  IF EXISTS (SELECT 1 FROM research_chunked_blob_parts WHERE chunk_sha256 = p_sha256) THEN
    RAISE EXCEPTION 'blob % is cited as a chunk of a chunked blob and cannot be evicted', p_sha256; END IF;
  SELECT size_bytes INTO blob_size FROM research_blobs WHERE content_sha256 = p_sha256 FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  PERFORM set_config('agentsmith.blob_eviction', 'on', true);
  DELETE FROM research_blobs WHERE content_sha256 = p_sha256;
  PERFORM set_config('agentsmith.blob_eviction', 'off', true);
  INSERT INTO research_blob_evictions (content_sha256, size_bytes, reason, evicted_by) VALUES (p_sha256, blob_size, p_reason, p_actor);
  RETURN true;
END; $$;

COMMIT;
