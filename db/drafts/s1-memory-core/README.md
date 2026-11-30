# DRAFT: USX slice S1 memory core (full-plan M1/M3/M5)

- **Status:** draft only; DEV-ONLY. Applied to disposable databases by `apps/api/src/integration/drafts.ts` (`applyMemoryCoreDraft`).
  Not in `db/migrations`, never applied to production. **Gate G1 is not a promotion** (`usx-vertical-slice-plan.md` S1): passing the
  tests on a disposable database and the owner seeing the SQL is G1. G-SEAL stays paused; this is engineering decoupled from the sealed
  evaluation (Amendment 5).
- **0024 chunked blobs (this increment):** `research_chunked_blobs` (manifest, keyed by the sha256 of the whole document) and
  `research_chunked_blob_parts` (ordered content-addressed chunks → `research_blobs`). `research_read_chunked_blob()` re-hashes on read
  and refuses a tampered or missing chunk; `evict_research_blob()` is extended to refuse a cited chunk. Store: `apps/api/src/research-chunked-blobs.ts`.
- **Next increments (not yet built):** 0025 compile profiles, 0026 recipe storage.
