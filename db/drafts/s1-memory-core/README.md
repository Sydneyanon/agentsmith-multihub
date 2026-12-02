# DRAFT: USX slice S1 memory core (full-plan M1/M3/M5)

- **Status:** draft only; DEV-ONLY. Applied to disposable databases by `apps/api/src/integration/drafts.ts` (`applyMemoryCoreDraft`).
  Not in `db/migrations`, never applied to production. **Gate G1 is not a promotion** (`usx-vertical-slice-plan.md` S1): passing the
  tests on a disposable database and the owner seeing the SQL is G1. G-SEAL stays paused; this is engineering decoupled from the sealed
  evaluation (Amendment 5).
- **0024 chunked blobs (this increment):** `research_chunked_blobs` (manifest, keyed by the sha256 of the whole document) and
  `research_chunked_blob_parts` (ordered content-addressed chunks → `research_blobs`). `research_read_chunked_blob()` re-hashes on read
  and refuses a tampered or missing chunk; `evict_research_blob()` is extended to refuse a cited chunk. Store: `apps/api/src/research-chunked-blobs.ts`.
- **Next increments (not yet built):** 0025 compile profiles, 0026 recipe storage.

## M3 increment A (0027): record+link a compile profile for a run

`research_snapshot_compile_profiles` links a sealed snapshot to the compile profile derived from its `foundry.toml` + dependency
manifest (`apps/api/src/research-compile-context.ts`: `recordCompileProfileForRun` / `recordCompileProfileForSnapshot`). The solc
version must be determined (foundry.toml `[profile.default]` solc, or an explicit `resolvedSolc`); an undetermined solc is a **clear
failure**, never a silent empty value.

### Backward-compatibility policy (owner requirement 2026-11-30)
- Historical runs with **no** stored profile remain readable (the link table simply has no row for them).
- From the point each engine is migrated (increments C–E), a **new** research run on that engine **must** have a recorded, verified
  compile profile; a missing or invalid profile is a clear failure, never an implicit fallback to ad-hoc pragma/manifest settings.
- The temporary compatibility path (engines still reading pragma/manifest settings until migrated) is tracked per engine in the M3 plan
  (`docs/research-runs/usx-vertical-slice/M3-PLAN-compile-consumption.md`).
- **Removal condition:** when all of forge, Slither and the Foundry templates are migrated (M3 complete) and the memory-core drafts are
  promoted, the pragma/manifest-only compile paths are deleted; after that there is exactly one way to compile a research run.
