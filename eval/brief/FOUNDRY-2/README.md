# FOUNDRY-2: a Foundry engine that compiles real multi-file projects (candidate `foundry/2`)

Approved by TSK on 2026-12-06. This is a candidate only. The live engine is unchanged, and no cycle, registry or production path
selects `foundry/2`. Promotion is a separate decision (see "Promotion" at the end).

Statuses:
- **BUILT:** yes.
- **CONNECTED:** a candidate cycle step and the measurement script only.
- **VALIDATED:** compile and reach rate only, on non-sealed dev projects. No detection claim is made.
- **DEMONSTRATED:** no.

## 1. Diagnosis: why v1 abstained on all 47 Phase B anchors

Sources (all non-sealed):
- Phase B result and raw output on branch `claude/phase-b-baseline`, commit d7322c9: `eval/brief/PHASE-B/result.md` and
  `raw/engines-raw.json`.
- The DEV-LIB closures that Phase B ran on.
- A re-run of the frozen `compileTarget` on the same inputs. This run printed each solc error that Phase B had stored only as
  `old_solidity_not_compiled`.

The 47 anchors are from DEV-LIB, a dev library of pre-2023 audit contests. They are not a sealed set.

Phase B's codes were: 31 `old_solidity_not_compiled`, 15 `unsupported_by_model` and 1 `input_invalid`. The causes, in order of
weight:

1. **The cycle step hands the compiler one file.** `scripts/brain-cycle/foundry.ts` `reproduceVersion` calls the runner with
   `files: [{ path, text }]`, so every target that imports anything fails with "Source not found". Phase B worked around this by
   passing the import closure as `CompileContext`. The cycle itself never does.
2. **No `--allow-paths`.** `compileTarget` (run-template.ts) passes remappings to solc but no `--allow-paths`. Every solc before
   0.8.8 then refuses a remapped file with "File outside of allowed directories". This caused **25 of the 31** compile
   abstentions (defiProtocol, vetoken and rigor, all on OpenZeppelin under `node_modules`). The same probe in the sandbox
   compiled with solc 0.4.11, 0.4.26, 0.5.17, 0.6.12, 0.7.6, 0.8.7 and 0.8.33 once `--allow-paths /agentsmith-snapshot` was
   added. Without it, every version before 0.8.33 failed.
3. **solc chosen from the target's pragma only.** When an imported file pins another version, the compile fails with "Source
   file requires different compiler version". That was 1 anchor (factorydao: 0.8.12 against an interface pinned to 0.8.9, a
   real conflict).
4. **Real limits that v1 hid behind the same code.**
   - 2 anchors (velodrome) need solc 0.8.13, which the lock does not pin.
   - 1 anchor (marginswap) imports files that are absent from the repository at that commit.
   - 1 anchor (a FrankenDAO fixed twin) has a real compile error.

   v1 called all of these `old_solidity_not_compiled`.
5. **Not compile problems.**
   - 15 anchors were `unsupported_by_model`: the frozen template author does not model the target.
   - 1 was `input_invalid`: the bytecode has library-link placeholders.

   Both stay as they are, because the author and registry are frozen.

v1 also had no layout logic. It always used the snapshot root as the project root, read no `foundry.toml` or `remappings.txt`,
added no Foundry `lib/` remappings and did no npm `node_modules` resolution.

## 2. What foundry/2 does

The code is in `apps/api/src/engine/reproduction/foundry2/`. That directory is excluded from the production build, like the rest of
`reproduction/`.

- `project.ts` makes every decision without running anything:
  - **Layout detection:** it looks for the nearest `foundry.toml`, `hardhat.config.*` or `truffle(-config).js` above the target.
    Otherwise the layout is `plain`, rooted at the first directory where every import resolves.
  - **Remappings**, in order: `remappings.txt`, then `foundry.toml` `remappings`, then the caller's, then Foundry `lib/`
    auto-remappings (including a library's own `remappings.txt` and nested `lib/`; also for a plain repository that has a `lib/`).
    After that, lazily, one remapping for each npm package an import names that exists under a `node_modules` at or above the
    root, or that is a workspace package (by its `package.json` `name`).
  - **Import closure:** it resolves imports the way solc names source units (relative first, then the longest context and
    prefix) and keeps only those files. It handles case-folded imports and names every import it cannot resolve or that climbs
    out of the project.
  - **solc choice:** the pinned versions that every pragma in the closure allows. A version the project config names (from
    `foundry.toml`, or read from a Hardhat config without executing it) is tried first, then the highest.
  - **Telling the failures apart:** `solc_not_pinned` means the right version exists but the lock lacks it. `pragma_conflict`
    means no version fits, and it names the two files.
  - **Settings:** optimizer, runs, via-IR and EVM version from the config, applied only where that solc supports the flag.
- `compile.ts` (`compileProject`) compiles in the C4 sandbox: verified image, no network, read-only sources.
  - It materialises only the closure under its source-unit names.
  - It runs solc with the remappings, `--allow-paths /agentsmith-snapshot` and `--combined-json abi,bin` on the target.
  - It tries up to 3 solc versions.
  - On "Stack too deep" it retries with the optimizer, then with via-IR where that solc supports it. The retry is recorded as
    `stack_retry`.
  - The success shape is the frozen `CompiledTarget` plus a `project` record: layout, root, closure with sha256s, remappings
    with their origin, settings and pragmas.
- `run.ts` (`runProjectReproduction`) follows the frozen `runTemplateReproduction` sequence with one change: the compile step.
  - The template author, registry, forge runner and derivation are the frozen modules, imported unchanged.
  - A target whose bytecode still holds library-link placeholders abstains as `library_link_required`. Before, it got the
    author's generic `input_invalid`.
  - `reached` records how far the run got: `compile`, `author` or `forge`.
- `scripts/brain-cycle/foundry-v2.ts` (`reproduceVersionV2`) is the frozen step's logic with the whole snapshot passed to the
  runner and `foundry/2` in the cache key. It is not to be confused with `foundry-2.ts`, which is registry 2's reentrancy template
  from B10.

Abstention codes: `target_missing`, `import_unresolved`, `import_escapes_project`, `no_pragma`, `pragma_unparsed`,
`solc_not_pinned`, `pragma_conflict`, `compile_error` (with the first compiler error and its location), `contract_not_found`,
`library_link_required`, `tool_failed` and `timeout`. Nothing is installed over the network. A dependency counts only when its
files are in the snapshot.

Tests (vitest, part of `npm test`):
- `apps/api/src/engine/reproduction/foundry2/foundry2.test.ts`: 24 tests on synthetic projects only. A recording solc stand-in
  checks the exact solc arguments and that only the closure files are materialised.
- `scripts/brain-cycle-foundry-v2.test.ts`: 3 tests. One of them pins the sha256 of the frozen engine and the frozen step.

## 3. Measurement: v1 against v2 (`raw/measure.json`)

```
AGENTSMITH_TOOLS_ROOT=/root/.cache/agentsmith-tools/image-fuzz npx tsx scripts/foundry2/measure.mts <scratchpad> eval/brief/FOUNDRY-2/raw/measure.json
```

Run details:
- Tools: lock `c2cc3559…` (`deploy/tools/tools.lock.json`), the image at `image-fuzz`, verified before use. Everything ran through
  the project runner (`runFixed` and the C4 sandbox).
- Run time: about 5 minutes. The same code gave identical numbers on two runs.

Corpora (non-sealed; pre-2023 audit contests; no file dated 2026 or later):
- **DEV-LIB:** the 124 Phase B units. Each is the located file plus its import closure, re-hashed against `closure.json`. There are
  no config files.
- **HUNTER-2:** 30 work directories in Foundry layout, read only. The target is the file named in `TASK.md`, and `test/` is left
  out.

The arms:
- **v1-cycle:** what the frozen cycle step does (one file).
- **v1-context:** the frozen compile with the closure as context and the known remappings, as Phase B ran it.
- **v2:** foundry/2 given the whole unit and no remappings.
- **v2-known:** foundry/2 also given the known remappings.

### Compile (one target contract per unit)

| corpus | v1-cycle | v1-context | v2 | v2-known |
|---|---|---|---|---|
| DEV-LIB (124) | 3 | 62 | **88** | **88** |
| HUNTER-2 (30) | 4 | 22 | **30** | **30** |
| all (154) | 7 (4.5%) | 84 (54.5%) | **118 (76.6%)** | **118 (76.6%)** |

- No unit that compiles under v1-context fails under v2.
- 34 units compile only under v2.
- For reference, DEV-LIB's own build pipeline compiled 85 of the 124 DEV-LIB units. Every one of those 85 also compiles under v2,
  and v2 compiles 3 more.
- 5 units needed the optimizer retry for "Stack too deep" (prepo, solc 0.8.7).

### Reach (the 47 Phase B anchors; class and template as in Phase B)

| | v1-cycle | v1-context | v2 (known remappings) |
|---|---|---|---|
| target compiled | 0 | 16 | **38** |
| harness ran under forge, both runs derived | 0 | 0 | **3** |

v2 outcome codes across the 47 anchors:

| code | anchors | meaning |
|---|---|---|
| `unsupported_by_model` | 25 | compiled; the frozen author does not model the target (was 15) |
| `library_link_required` | 10 | compiled; rigor `Project` links an external library (was hidden behind `old_solidity_not_compiled`, and 1 was `input_invalid`) |
| `compile_error` | 4 | the project's own code does not compile (defiProtocol `Basket`, a FrankenDAO fixed twin) |
| `solc_not_pinned` | 3 | velodrome needs solc 0.8.13 |
| `import_unresolved` | 1 | marginswap files absent from the repository at that commit |
| `pragma_conflict` | 1 | factorydao: 0.8.12 against 0.8.9 |
| derived `attack_not_executed` | 3 | defiProtocol `Auction` under T-AC-ROLE@1; inconclusive |

The 3 derived outcomes are inconclusive. They are reach only, not evidence.

### Compile abstentions that remain (v2-known, 36 units)

| code | units | where |
|---|---|---|
| `import_unresolved` | 19 | 11 mochi units (`@mochifi/*` workspace packages and `@uniswap/v2-periphery` are not in the closures), 7 marginswap units (files missing from the repository at that commit), 1 unlock unit (`@openzeppelin/contracts` proxy not vendored) |
| `solc_not_pinned` | 10 | velodrome and blur: solc 0.8.13 |
| `compile_error` | 6 | defiProtocol `Basket` and `Factory` (4), FrankenDAO fixed twins (2): real source errors |
| `pragma_conflict` | 1 | factorydao |

What would move these numbers:
- **Pinning solc 0.8.13** would recover 10 units. That is a lock change and needs TSK.
- **Snapshots that carry their workspace packages and vendored dependencies** would recover mochi and unlock. Those files are
  missing from the DEV-LIB closures, not from the real repositories.
- **Library linking in the harness** would cover the 10 `library_link_required` anchors. That needs a template or author change,
  and those are frozen.
- **New template coverage** would address the 25 `unsupported_by_model` anchors. That is now the main limit on reach. It is a
  template question, not a compile question.

## 4. Frozen files

Byte-identical to origin/main 66712f3:
- `apps/api/src/engine/tools/foundry.ts` `86b9bab5…`
- `scripts/brain-cycle/foundry.ts` `8bc325d7…`
- `run-template.ts`, `template-author.ts`, `registry.ts`, `derive.ts`, `cells.ts`, `apex.ts` and `experiments.ts`
- every `*.frozen.json`, `FROZEN.json` and pushed preregistration

## 5. Promotion (for the main session and TSK to decide)

foundry/2 is not wired anywhere. Promoting it would take these steps:

1. **Preregister.** Write a short preregistration before any run counts: the universe, the arms (v1-context against foundry/2),
   the metric (compiled, reached) and the pass rule. Then repeat this measurement on a fresh non-sealed set. These numbers are
   seen dev data.
2. **Wire a separate path.** Add a cycle path that calls `reproduceVersionV2` with the version's whole snapshot. The snapshot is
   already available to the other engines. Keep `foundry.ts` pinned and leave the existing path as it is, the way
   state-conditions/2 and H2/2 were run side by side. Cache keys already differ (`foundry/2:` prefix).
3. **Keep the record schema distinct.** The record schema is `agentsmith-brain-cycle-foundry/2`. Cells keep the frozen words
   (`foundryCellOfV2`), so the report shape does not change. A report would show the engine version next to the cell.
4. **Name the in-loop runner change separately.** The in-loop runner (`reproduction/steps.ts`, `compileTarget` with the run's
   `CompileContext`) would need the same change: pass the snapshot and dependency files to `compileProject` with the manifest's
   usable remappings. That is a separate change to a frozen path, and needs its own approval.
5. **Decide the lock and template work.** Pinning solc 0.8.13 is a lock change, and library linking is template work. Both are
   independent of this candidate.
