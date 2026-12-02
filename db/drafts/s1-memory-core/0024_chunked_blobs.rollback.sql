-- Rollback of DRAFT 0024: restores exactly the pre-draft schema. Throwaway databases only.
BEGIN;
DROP FUNCTION IF EXISTS research_read_chunked_blob(text);
DROP TABLE IF EXISTS research_chunked_blob_parts;
DROP TABLE IF EXISTS research_chunked_blobs;
-- restore evict_research_blob to its 0007 body (without the chunk-citation check)
CREATE OR REPLACE FUNCTION evict_research_blob(p_sha256 text, p_reason text, p_actor text) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE blob_size integer;
BEGIN
  IF EXISTS (SELECT 1 FROM evidence_spans WHERE blob_sha256 = p_sha256) THEN
    RAISE EXCEPTION 'blob % is cited as evidence and cannot be evicted', p_sha256; END IF;
  SELECT size_bytes INTO blob_size FROM research_blobs WHERE content_sha256 = p_sha256 FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  PERFORM set_config('agentsmith.blob_eviction', 'on', true);
  DELETE FROM research_blobs WHERE content_sha256 = p_sha256;
  PERFORM set_config('agentsmith.blob_eviction', 'off', true);
  INSERT INTO research_blob_evictions (content_sha256, size_bytes, reason, evicted_by) VALUES (p_sha256, blob_size, p_reason, p_actor);
  RETURN true;
END; $$;
COMMIT;
