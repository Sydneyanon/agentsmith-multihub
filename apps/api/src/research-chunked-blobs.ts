import { createHash } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { MAX_BLOB_BYTES } from "./research-state.js";

type Db = Pick<PoolClient, "query">;
const sha256Hex = (b: Buffer): string => createHash("sha256").update(b).digest("hex");

/**
 * Chunked blobs (USX slice S1 / full-plan M1; draft 0024). A document larger than the research_blobs 1 MiB limit is stored as a manifest
 * over content-addressed chunks, keyed by the sha256 of the WHOLE document. Idempotent and content-addressed: storing the same bytes
 * twice is a no-op. The bytes are read back by hash through research_read_chunked_blob(), which re-hashes on read and refuses a tampered
 * or missing chunk. Requires draft 0024 on the database.
 */
export async function storeChunkedBlob(db: Db, content: Buffer, opts: { chunkSize?: number } = {}): Promise<string> {
  const chunkSize = opts.chunkSize ?? MAX_BLOB_BYTES;
  if (!Number.isInteger(chunkSize) || chunkSize < 1 || chunkSize > MAX_BLOB_BYTES) {
    throw new Error(`chunkSize must be between 1 and ${MAX_BLOB_BYTES}`);
  }
  const whole = sha256Hex(content);
  const count = Math.max(1, Math.ceil(content.length / chunkSize));
  for (let i = 0; i < count; i += 1) {
    const chunk = content.subarray(i * chunkSize, (i + 1) * chunkSize);
    await db.query("INSERT INTO research_blobs (content_sha256, size_bytes, content) VALUES ($1,$2,$3) ON CONFLICT (content_sha256) DO NOTHING",
      [sha256Hex(chunk), chunk.length, chunk]);
  }
  await db.query("INSERT INTO research_chunked_blobs (content_sha256, size_bytes, chunk_size, chunk_count) VALUES ($1,$2,$3,$4) ON CONFLICT (content_sha256) DO NOTHING",
    [whole, content.length, chunkSize, count]);
  for (let i = 0; i < count; i += 1) {
    const chunk = content.subarray(i * chunkSize, (i + 1) * chunkSize);
    await db.query("INSERT INTO research_chunked_blob_parts (content_sha256, ordinal, chunk_sha256) VALUES ($1,$2,$3) ON CONFLICT (content_sha256, ordinal) DO NOTHING",
      [whole, i, sha256Hex(chunk)]);
  }
  return whole;
}

/** Read a chunked blob by its whole-document hash. The database re-hashes on read; a tampered or missing chunk raises. */
export async function readChunkedBlob(db: Pool | Db, contentSha256: string): Promise<Buffer> {
  const r = await db.query<{ content: Buffer }>("SELECT research_read_chunked_blob($1) AS content", [contentSha256]);
  return r.rows[0]!.content;
}
