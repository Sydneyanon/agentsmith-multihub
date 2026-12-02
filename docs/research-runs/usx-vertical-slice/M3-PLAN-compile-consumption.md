# M3 implementation plan: compile profiles & recipes consumed by the engines (2026-11-30)

> **Plan only — no code yet.** Development, draft migrations, disposable databases. No production promotion, no benchmark/G-SEAL access,
> no Option B. G1 (the memory core: `research_compile_profiles`, `research_deployment_recipes`, chunked blobs) is the storage this builds
> on. M3 turns storage into use: one verified source of compile settings for forge, Slither and the Foundry templates.

## 1. Audit — how each path gets compiler settings today (as found)

| path | solc version | via-IR / optimizer / evm | remappings | source |
|---|---|---|---|---|
| **forge** (`engine/tools/foundry.ts` `foundryToml`/`generatedFoundryToml`) | highest pinned solc each test file's pragma allows (`selectSolc`) | only when an **instance** foundry.toml is parsed via E-ALLOW's `instanceCompilerSettings` (benchmark path); otherwise none | **forge-std only**, hardcoded | per-call, ad hoc |
| **Slither** (`engine/tools/slither.ts` `runSlither`) | per file, by pragma (`selectSolc`) | n/a (Slither compiles directly) | passed in from the **dependency manifest** (`usableRemappings`) | per-call |
| **Foundry templates / `compileTarget`** (`engine/reproduction/run-template.ts`, `compileContextOfRun`) | by pragma | none (it is `solc --combined-json`, not profile-driven) | from the **dependency manifest** at call time (`CompileContext = {dependencyFiles, remappings}`) | per-call |
| **E-ALLOW enforcer** (`engine/enforcement/e-allow.ts` `instanceCompilerSettings`) | the five `[profile.default]` keys of an instance's foundry.toml | yes (five keys) | n/a | **hash-pinned; FROZEN — do not modify** |

**Findings that shape the plan:**
- There is already a compile abstraction — `CompileContext` + `compileContextOfRun` — but it carries **only dependency files and
  remappings**, re-derived from the dependency manifest each run; it has **no solc version, via-IR, optimizer or evm_version**. M3
  extends this, it does not invent a new one.
- Settings are obtained **three different ways**, so two engines can disagree. That is exactly the inconsistency M3 removes.
- The codebase already has **two** `[profile.default]` extractors: G1's `deriveCompileProfile` (0025) and E-ALLOW's
  `instanceCompilerSettings`. **E-ALLOW is the hash-pinned enforcer and is OFF LIMITS** (benchmark boundary). M3 uses G1's profile for
  the **research** path only and never touches the enforcer or the frozen `analysis/solidity` detection engines.
- Nothing currently **stores a compile profile for a run**. G1 built `deriveCompileProfile`/`storeCompileProfile` but no run writes one,
  and there is no snapshot→profile link. M3 must add: derive+store the profile at acquisition, link it to the snapshot, then consume it.

## 2. The shared compile interface (target design)

One loader, used by every engine, replacing the three ad-hoc derivations:

```
loadVerifiedCompileContext(db, { snapshotId })  ->  {
  profile: CompileProfile,            // solc_version, via_ir, optimizer_enabled, optimizer_runs, evm_version, remappings
  recipe?: DeploymentRecipe,          // when one is linked
  dependencyFiles, remappings,        // remappings come from the PROFILE (authoritative), not re-derived at call time
  profile_sha256, recipe_sha256?
}
```

- Reads the profile (and recipe) **by hash** via G1's `readCompileProfile` / `readDeploymentRecipe` — which **re-hash on read**, so a
  tampered profile/recipe raises there.
- **No silent fallback.** If the run has no stored profile, the loader raises a clear error; callers that opt into the profile-driven
  path must have one. The old pragma/manifest path stays only for callers not yet migrated and is removed per engine as it is wired.
- Validates settings against the pinned tools image: a `solc_version` the image does not contain, an `evm_version` the toolchain does
  not support, or via-IR on a solc too old → a clear `unsupported_setting` failure, never a silent downgrade.

## 3. Increments (dependency order; each its own tests, draft-only, both DB modes)

- **A — record the profile for a run.** A draft migration adds a snapshot→profile link (`repo_snapshots.compile_profile_sha256`, or a
  `research_snapshot_compile_profiles` table; decide at build). A function derives the profile from the run's `foundry.toml` +
  dependency manifest (reusing G1 `deriveCompileProfile` with `usableRemappings` as the implicit remappings) and `storeCompileProfile`s
  it, linked to the snapshot. *Acceptance:* for a USX-shaped fixture, the stored profile has the right solc/via-IR/optimizer and the
  forge-std implicit remapping, linked to the snapshot; idempotent.
- **B — the shared loader** (`loadVerifiedCompileContext`). Reads+verifies profile/recipe by hash, validates against the image, returns
  the context. *Acceptance:* returns the exact stored settings; raises `profile_missing`, `profile_tampered`, `recipe_missing`,
  `unsupported_setting` distinctly. **BUILT (2026-11-30):** `apps/api/src/research-compile-context.ts` +
  `integration/compile-context-loader.integration.test.ts`; typed `CompileContextError` with codes `profile_missing`,
  `profile_tampered`, `recipe_missing`, `recipe_tampered`, `recipe_mismatch`, `unsupported_setting` (the last names the offending field).
  The recipe is passed by its recorded `recipeSha256` (there is no snapshot→recipe link table yet — recipe derivation is a later
  milestone); a recipe bound to a different profile than the snapshot's is `recipe_mismatch`. `supported` is a `SupportedSettings`
  descriptor (`supportedFromImage(image)` from the verified tools image's installed-solc set); evm_version and via_ir are gated on
  documented minimum-solc rules. 24/24 integration tests pass in owner and restricted-role modes. Not yet wired into any engine (C–E).
- **C — forge** uses the context: `generatedFoundryToml` driven by the profile (via_ir, optimizer, optimizer_runs, evm_version, solc,
  the full remapping set), not the hardcoded forge-std-only toml. **BUILT (2026-12-01):** `apps/api/src/engine/tools/foundry.ts` gains
  `researchFoundryToml(profile, solcBin, sandboxed, forgeStdSrc?)` and a pure `forgeInvocation(...)` seam; `runForgeTest` takes an optional
  `compile: { profile }` and, when present, compiles from the verified profile with NO pragma derivation (`selectSolc` is not consulted).
  The adapter `engine/reproduction/forge-compile.ts` (`forgeCompileForSnapshot`) wires to `loadVerifiedCompileContext` and resolves
  `solc_version` → the image's verified solc binary; distinct typed failures propagate (profile_missing/tampered, unsupported_setting with
  field). The dev-only Forge caller `engine/reproduction/steps.ts` (`processTemplateValidateStep`) uses it when a profile is recorded;
  otherwise the documented temporary pragma path runs (guarded on the draft table existing). `foundry.ts` and `runForgeTest` changes are
  strictly additive and behaviour-preserving (existing tools/E-ALLOW tests unchanged); `foundryToml` and E-ALLOW's `generatedFoundryToml`
  are untouched. The production attended path (`engine/reproduction.ts`) is intentionally NOT wired here (no production changes) — deferred
  to a separate approval. Tests: `foundry-research.test.ts` (config fidelity, no-pragma, compat) + `forge-compile-context.integration.test.ts`
  (adapter failure modes, both DB modes). End-to-end forge execution needs the pinned tools image (absent here), so Forge-run fidelity is
  verified via the generated toml + adapter, not a live run.
- **D — Slither** uses the context: solc from the profile's `solc_version` (validated), remappings from the profile. **BUILT
  (2026-12-01):** `apps/api/src/engine/tools/slither.ts` — `runSlither` takes an optional `compile: { profile }`; a pure `slitherSolcPlan(...)`
  seam resolves the per-file solc: with a verified profile the recorded solc compiles EVERY file (one candidate, no lower-version fallback)
  and the pragma is not consulted, and the profile's recorded remappings drive `--solc-remaps`; a file that cannot compile under the recorded
  solc abstains (compile_failed), never a silent switch. A solc the image lacks is a clear failure naming the field. Without a profile the
  pre-existing per-file pragma selection is kept (documented temporary compat). The engine-neutral adapter
  `apps/api/src/engine/verified-compile.ts` (`verifiedCompileForSnapshot`, shared with forge) loads via `loadVerifiedCompileContext` and
  resolves solc to the image binary, propagating distinct typed failures. Changes are additive/behaviour-preserving (existing
  tools/detection tests unchanged). The Slither callers are OFF LIMITS here: `analysis/solidity/slither-step.ts` is the frozen detection
  engine, and `engine/steps.ts` is production-built — both deferred to separate approval (no frozen/production changes). Tests:
  `slither-research.test.ts` (plan: exact-solc-not-pragma, no-fallback, unsupported field, compat, profile remappings) +
  `verified-compile.integration.test.ts` (adapter failure modes, both DB modes). End-to-end Slither execution needs the pinned image
  (absent here), so detection fidelity is verified via the resolved plan + adapter, not a live run.
- **E — Foundry templates / `compileTarget`**: `CompileContext` extended to carry the profile; `compileContextOfRun` sourced from the
  stored profile instead of re-deriving from the manifest. **BUILT (2026-12-02):** `engine/reproduction/run-template.ts` — `CompileContext`
  gains `profile?`; pure seams `profileSolcArgs(profile)` (→ `--via-ir`/`--optimize`/`--optimize-runs`/`--evm-version`) and
  `targetCompilePlan(...)`; with a profile, `compileTarget` compiles with the recorded solc as the ONLY candidate (no pragma, no
  lower-version fallback) and the profile's remappings + flags — the DEPLOYED build profile (closes investigation §8.2 "compiled without
  via-IR"); a solc the image lacks is a clear failure naming the field. `engine/reproduction/steps.ts` `compileContextOfRun` attaches the
  recorded profile when present (guarded on the draft table + a profile being recorded; else the documented temporary pragma path). Changes
  additive/behaviour-preserving (existing reproduction + benchmark callers pass no profile → unchanged). All in dev-only `reproduction/**`;
  production callers, `analysis/solidity`, E-ALLOW untouched. Tests: `target-compile.test.ts` (seams), `compile-context-of-run.integration.test.ts`
  (attach, both DB modes), and a real-image `compileTarget` case proving the recorded solc + via-IR/optimizer/evm flags reach the real solc.

> **BUILT (2026-12-02, I2):** `engine/tools/compile-consistency.test.ts` proves that from ONE verified profile, forge, Slither and
> `compileTarget` derive the same **solc version** and **remapping set**, that the bytecode producers (forge + `compileTarget`) apply the
> same via-IR/optimizer/runs/evm, that the file pragma is never consulted (no silent fallback), and that each seam rejects an unsupported
> solc naming the field. Honest scope: Slither's argv carries only `--solc`/`--solc-remaps` (IR analyser, not a bytecode producer).
> `integration/compile-consistency.integration.test.ts` proves missing/tampered/unsupported are rejected on every path (forge's adapter and
> the shared adapter used by Slither + `compileTarget`), both owner and restricted-role modes.

## 4. Consistency tests (the core of M3)
On one run with one stored profile, assert **every** engine path receives **identical** settings:
- the solc **version** forge, Slither and `compileTarget` use is the same and equals `profile.solc_version`;
- via_ir, optimizer, optimizer_runs, evm_version in the forge toml equal the profile;
- the **remapping set** (sorted) is byte-identical across forge, Slither and `compileTarget`, and equals the profile's;
- changing the stored profile changes all three together (one source of truth).

## 5. Failure-handling tests (no silent fallback)
- **missing profile:** a run with no stored profile → each wired engine raises `profile_missing` (not a pragma fallback).
- **tampered profile:** a profile row whose canonical ≠ key is already rejected at write by G1's CHECK; additionally the loader's
  read-by-hash raises on any mismatch → `profile_tampered`.
- **missing recipe** (when a recipe is required by a path) → `recipe_missing`.
- **unsupported settings:** `solc_version` absent from the pinned image, an unknown `evm_version`, via-IR with too-old solc →
  `unsupported_setting`, with the offending field named; the engine does not run.

## 6. Files to change (anticipated)
- **New:** `db/drafts/s1-memory-core/0027_snapshot_compile_profile.sql` (+ rollback, grants overlay entry); a loader module
  `apps/api/src/research-compile-context.ts` (`loadVerifiedCompileContext`, derive+store-for-run); integration tests
  `compile-consistency.integration.test.ts`, `compile-failures.integration.test.ts`.
- **Changed (research path only, backward-compatible):** `engine/tools/foundry.ts` (profile-driven `generatedFoundryToml`),
  `engine/tools/slither.ts` (solc+remappings from the profile), `engine/reproduction/run-template.ts` + `reproduction/steps.ts`
  (`CompileContext` carries the profile; `compileContextOfRun` reads the stored profile). `integration/drafts.ts`
  (`applyMemoryCoreDraft` already globs; 0027 picked up automatically).
- **OFF LIMITS (not changed):** `engine/enforcement/e-allow*.ts` (hash-pinned enforcer), `analysis/solidity/*` (frozen 88031fc detection
  engines), anything under `deploy/` or `db/migrations`.

## 7. Boundaries and risks
- Draft migrations only; disposable databases; both owner and restricted-role modes; no production, no benchmark/G-SEAL, no Option B.
- **Backward compatibility:** the profile-driven path is additive. Existing callers/tests that pass no profile keep working until each
  engine is migrated; where an engine is wired to require the profile, absence is a clear failure (§5), never a silent change of the
  frozen behavior. The frozen reproduction/E-ALLOW paths are untouched.
- **Risk:** changing forge/Slither settings sourcing could alter their outputs. Mitigation: the consistency tests pin that the settings
  equal the stored profile; a dev fixture (eval/dev) is used, not benchmark material; nothing is promoted, so no scored result depends
  on this until a later gate.

## 8. Deliverable sequence
Build A → B → C → D → E, each committed with its tests passing in both DB modes; then §4 consistency and §5 failure suites; then the
full verification suite; then record M3 against these acceptance tests. Await owner approval of this plan before coding.
