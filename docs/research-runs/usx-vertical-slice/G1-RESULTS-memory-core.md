# G1 results: USX slice S1 memory core (2026-11-30) — COMPLETE (development; not a promotion)

Built and verified on disposable databases. **DEV-ONLY, draft migrations only; nothing promoted to `db/migrations` or production.**
G1 is "the tests pass on a disposable database and the owner sees the SQL; it is NOT a promotion" (`usx-vertical-slice-plan.md` S1).
G-SEAL stays paused; this is engineering decoupled from the sealed evaluation (Amendment 5). Option B remains on hold.

## Acceptance criteria (plan S1) → evidence

| criterion | met | where |
|---|---|---|
| a document > 1 MiB round-trips **by hash** | yes | 1.9 MiB doc stored as 2 content-addressed chunks, read back by whole-document sha256 |
| a **tampered chunk** is refused | yes | `research_read_chunked_blob()` re-hashes on read; mismatched/short manifests refused |
| **eviction refuses a cited chunk** | yes | `evict_research_blob()` extended + FK backstop; an uncited control still evicts |
| recall in a **new process / new DB session** | yes | tested through a fresh connection pool |
| compile profile **derived from foundry.toml** (via-IR, optimizer) | yes | `deriveCompileProfile()`; stored content-addressed, self-verifying |
| the **forge-std implicit remapping recorded** | yes | tagged `implicit: true`, verified |
| **recipe storage** connected to compile profiles | yes | `research_deployment_recipes` FK-bound to the profile; link survives round-trip |
| tests pass on a **disposable database** | yes | **13/13 memory-core tests, owner + restricted-role modes** |
| the owner sees the draft SQL | yes | `db/drafts/s1-memory-core/` (0024, 0025, 0026, rollbacks, grants overlay, README) |
| G1 is **not a promotion** | yes | draft-only; nothing in `db/migrations`, nothing deployed |

## Full verification (2026-11-30)
- `tsc --noEmit`: clean.
- Integration, **owner** mode: 557 passed, 1 skipped (all memory-core tests included).
- Integration, **restricted-role** mode (`TEST_RUNTIME_ROLE=1`): 557 passed, 1 skipped.
- Unit: first parallel run showed 1 failure in `scripts/release-check.test.ts` (a test that shells to `git isAncestor`); it passed
  4/4 in isolation and the **clean full rerun passed 2143, 0 failed** — confirmed a transient git race on the shared worktree under
  parallel load, not a regression (G1 touches no release record or git history).

## Commits
- `a8482ce` 0024 chunked blobs · `6b23f4d` 0025 compile profiles · `479e55f` 0026 deployment recipes.
- Store modules: `apps/api/src/research-chunked-blobs.ts`, `research-compile-profiles.ts`, `research-deployment-recipes.ts`.

## Next (M3): consumption, not storage
Make the stored compile profiles and recipes **available to the engines**: Slither, the Foundry templates and forge compile a target
under the stored profile (via-IR, optimizer, remappings), and read the recipe. Development only; its own increment and tests.
