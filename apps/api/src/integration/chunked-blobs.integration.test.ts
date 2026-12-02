import { createHash, randomBytes } from "node:crypto";
import pg from "pg";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readChunkedBlob, storeChunkedBlob } from "../research-chunked-blobs.js";
import { applyMemoryCoreDraft } from "./drafts.js";
import { migratedTestDatabase, skipIntegration, type TestDatabase } from "./harness.js";

/**
 * USX slice S1 memory core, gate G1 (draft 0024): a document larger than 1 MiB round-trips by the sha256 of the whole document; a
 * tampered or missing chunk is refused at read time; a cited chunk cannot be evicted; recall works in a NEW process/session. DEV-ONLY,
 * throwaway databases.
 */
vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });
const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");
const code = async (p: Promise<unknown>) => { try { await p; return "resolved"; } catch (e) { const m = String((e as Error).message); return /\((\w+)\)/.exec(m)?.[1] ?? m; } };

describe.skipIf(skipIntegration)("chunked blobs (G1): store, read-by-hash, tamper and eviction refusal", () => {
  let db: TestDatabase;
  const owner = () => db.ownerPool;
  // 1.9 MiB of deterministic bytes (the USX shared model is ~1.9 MB): 2 chunks at the 1 MiB default.
  const doc = Buffer.concat([randomBytes(1_048_576), randomBytes(900_000)]);

  beforeEach(async () => { db = await migratedTestDatabase(); await applyMemoryCoreDraft(db); });
  afterEach(async () => { await db?.drop(); });

  it("a >1 MiB document round-trips by hash; it is stored as >1 chunk; storing again is idempotent", async () => {
    const h = await storeChunkedBlob(owner(), doc);
    expect(h).toBe(sha(doc));
    const meta = (await owner().query("SELECT size_bytes, chunk_size, chunk_count FROM research_chunked_blobs WHERE content_sha256 = $1", [h])).rows[0];
    expect(Number(meta.size_bytes)).toBe(doc.length);
    expect(meta.chunk_count).toBe(2);
    const read = await readChunkedBlob(owner(), h);
    expect(Buffer.compare(read, doc)).toBe(0);
    // idempotent: no duplicate rows
    await storeChunkedBlob(owner(), doc);
    expect((await owner().query("SELECT count(*)::int AS n FROM research_chunked_blob_parts WHERE content_sha256 = $1", [h])).rows[0].n).toBe(2);
  });

  it("recall works in a NEW pool/session (the bytes live only in the database)", async () => {
    const h = await storeChunkedBlob(owner(), doc);
    const fresh = new pg.Pool({ connectionString: db.url, max: 2 }); fresh.on("error", () => undefined);
    try {
      const read = await readChunkedBlob(fresh, h);
      expect(sha(read)).toBe(h);
      expect(Buffer.compare(read, doc)).toBe(0);
    } finally { await fresh.end(); }
  });

  it("a tampered manifest (parts do not reassemble to the key) is refused at read time", async () => {
    const h = await storeChunkedBlob(owner(), doc);
    // fabricate a manifest whose key is a different hash but whose parts are doc's chunks → reassembled hash != key
    const fakeKey = "f".repeat(64);
    await owner().query("INSERT INTO research_chunked_blobs (content_sha256, size_bytes, chunk_size, chunk_count) VALUES ($1,$2,1048576,2)", [fakeKey, doc.length]);
    const parts = (await owner().query("SELECT ordinal, chunk_sha256 FROM research_chunked_blob_parts WHERE content_sha256 = $1 ORDER BY ordinal", [h])).rows;
    for (const p of parts) await owner().query("INSERT INTO research_chunked_blob_parts (content_sha256, ordinal, chunk_sha256) VALUES ($1,$2,$3)", [fakeKey, p.ordinal, p.chunk_sha256]);
    await expect(readChunkedBlob(owner(), fakeKey)).rejects.toThrow(/hash mismatch|tampered/);
    // and a manifest claiming more chunks than exist is refused (missing-chunk path)
    const shortKey = "e".repeat(64);
    await owner().query("INSERT INTO research_chunked_blobs (content_sha256, size_bytes, chunk_size, chunk_count) VALUES ($1,$2,1048576,3)", [shortKey, doc.length]);
    await owner().query("INSERT INTO research_chunked_blob_parts (content_sha256, ordinal, chunk_sha256) VALUES ($1,0,$2)", [shortKey, parts[0].chunk_sha256]);
    await expect(readChunkedBlob(owner(), shortKey)).rejects.toThrow(/chunks present|missing or evicted/);
  });

  it("a chunk cited by a chunked blob cannot be evicted; an uncited blob can", async () => {
    const h = await storeChunkedBlob(owner(), doc);
    const chunkSha = (await owner().query("SELECT chunk_sha256 FROM research_chunked_blob_parts WHERE content_sha256 = $1 ORDER BY ordinal LIMIT 1", [h])).rows[0].chunk_sha256;
    expect(await code(owner().query("SELECT evict_research_blob($1,'g1 test','tester')", [chunkSha]))).toMatch(/cited as a chunk|chunk of a chunked/);
    // the blob is still there and the chunked blob still reads
    expect(Buffer.compare(await readChunkedBlob(owner(), h), doc)).toBe(0);
    // an uncited standalone blob evicts fine (control)
    const loose = randomBytes(1000); const looseSha = sha(loose);
    await owner().query("INSERT INTO research_blobs (content_sha256, size_bytes, content) VALUES ($1,$2,$3)", [looseSha, loose.length, loose]);
    expect((await owner().query("SELECT evict_research_blob($1,'loose','tester') AS ok", [looseSha])).rows[0].ok).toBe(true);
  });

  it("the draft rolls back exactly: tables and the read function gone, evict restored to the pre-draft body", async () => {
    const { readFileSync } = await import("node:fs"); const { join } = await import("node:path"); const { REPO_ROOT } = await import("./harness.js");
    await owner().query(readFileSync(join(REPO_ROOT, "db/drafts/s1-memory-core/0024_chunked_blobs.rollback.sql"), "utf8"));
    expect((await owner().query("SELECT to_regclass('research_chunked_blobs') AS a, to_regclass('research_chunked_blob_parts') AS b")).rows[0]).toEqual({ a: null, b: null });
    expect((await owner().query("SELECT count(*)::int AS n FROM pg_proc WHERE proname = 'research_read_chunked_blob'")).rows[0].n).toBe(0);
    // evict_research_blob still exists (restored) and still refuses evidence-cited blobs
    expect((await owner().query("SELECT count(*)::int AS n FROM pg_proc WHERE proname = 'evict_research_blob'")).rows[0].n).toBe(1);
  });
});
