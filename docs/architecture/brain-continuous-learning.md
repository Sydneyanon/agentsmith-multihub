# AgentSmith Brain: continuous learning (design, 2026-12-03)

Owner direction (2026-12-03): "Do not build the Knowledge Library as a storage facility. Build it as a permanent source of research,
reasoning, experimentation and improvement for AgentSmith Brain." Learning runs continuously; promotion stays behind evidence and approval
gates. This design extends `security-knowledge-library-audit-and-plan.md` and the Forge (`apps/api/src/brain/forge/`); it adds no new
system.

## The cycle

    intake -> study -> understanding map -> hypotheses and proposals -> experiments -> experience -> (intake priorities)

1. **Intake.** New library entries (vulnerable code, explanation, exploit or reproduction, fix, why the fix works) arrive with a label
   tier: T1 reproduced by an exploit or test, T2 accepted by judges with a fix commit, T3 extracted, unchecked. Every entry carries its
   source, licence, exposure and partition (library, development pool, blind). Library material never enters a blind partition (G-KISO).
2. **Study (automatic, deterministic).** Each new entry triggers: every engine on the vulnerable and the fixed version; the Brain's rules
   on both; comparison with existing entries of the same class. Results are records, not opinions: detected / missed on the vulnerable
   version, quiet / false alarm on the fixed version.
3. **Understanding map: what the Brain does not understand yet.** One row per vulnerability class, with a level DERIVED from the
   records, never asserted:
   - `insufficient evidence`: fewer than the minimum number of T1/T2 pairs (the default for every class);
   - `needs research`: enough pairs, and the engines miss most vulnerable versions;
   - `weak`: engines catch some, or raise false alarms on fixed versions;
   - `understood (synthetic and library)`: engines catch the vulnerable versions and stay quiet on the fixed ones;
   - `understood on real code`: in addition, a development-pool loop supports it. Nothing higher exists without a blind result.
   The thresholds are fixed in code and tested before the first map is drawn, and changed only by a new dated version of the rules.
4. **Hypotheses and proposals.** The map drives priorities: the weakest classes with enough evidence get proposals first (a new
   specialist, a rule change, an experiment capability), each citing the entries and lessons it acts on. The map also says which library
   material to seek next: a class with insufficient evidence raises the priority of intake for that class.
5. **Experiments.** Candidates are built, then qualified on the library's vulnerable/fixed pairs: any case the incumbent got right and the
   candidate gets wrong rejects it. Survivors are measured on the development pool, chosen by its fixed selection rule (never by the
   map, so the map cannot bias what counts as real code).
6. **Experience.** Each turn records what worked, failed or stayed uncertain, as lessons with a check, and updates the map.

## What runs by itself and what does not

- **Deterministic steps run unattended:** intake validation, study, the map, proposal ranking, qualification of an existing candidate.
  They need no AI call.
- **Building a new engine needs a builder.** AgentSmith Brain has no code-writing model of its own. A proposal is handed to a builder
  (a Claude Code session) that writes the candidate on a branch. The Brain decides what to build and judges it; it does not write it.
- **Promotion never runs by itself:** the owner, an independent reviewer and a blind measurement (Forge promotion gate). The cycle can
  study and experiment without limit; it cannot change a production engine.

## Where it runs (owner decision 2026-12-03: option A, daily)

The owner chose A: a scheduled Claude Code session every day at 19:23 UTC (6:23 Sydney), a fresh session each run. It stops at once until
`brain:cycle` is on main, and with "nothing new" when nothing changed. It never merges, deploys, promotes or calls the AI API.


| option | cost | authority |
|---|---|---|
| A. A scheduled Claude Code session (for example daily) runs the deterministic cycle and, when the top proposal is new, builds its candidate on a branch. No merge, no deploy. | the owner's plan usage per run; no infrastructure | needs the owner's yes to create the scheduled task |
| B. The deterministic cycle on the existing (stopped) autopilot machine | small machine time | production machine: owner approval |
| C. A new machine | money | owner approval |

Recommended: A first, because it needs no infrastructure and keeps every change on a branch for review.

## Phase 1 as built (2026-12-03, branch feat/library-1)

| step | where | what it does |
|---|---|---|
| entry format | `apps/api/src/library/types.ts` | seven linked parts (vulnerable code, explanation, exploit or reproduction, fixed code, why the fix works, engine study records, lesson link); every label and part carries a tier (T1 reproduced, T2 accepted by judges with a fix commit, T3 extracted/unchecked, S synthetic); provenance (source, URL, licence, commit, retrieval date), exposure, partition and every referenced repository name with its POOL.md half |
| intake | `scripts/library/build.ts` | read-only clones pinned in `library/sources.json`; content written to the library store `AGENTSMITH_LIBRARY_DIR` (default `~/.cache/agentsmith-library`), outside the repository tree, one canary line per file; the repository holds names, hashes and decisions only (`library/records/*.json`) |
| study | `scripts/library/build.ts` | structural analyzer and Slither (verified tools image; else NOT RUN) on every stored vulnerable and fixed version; detected/missed and quiet/false-alarm per engine per entry (contract-level unit, as eval/layer1) |
| map | `apps/api/src/library/understanding.ts` | thresholds fixed and tested in the commit before the first map (`understanding-rules/2026-12-03`: 3 real pairs, below 50% caught needs research, 80% caught with no false alarm understood) |
| Forge link | `apps/api/src/library/proposals.ts` | map -> weaknesses -> proposals ranked by fixed rules, citing entries and lessons; `ready` = a build proposal with at least 3 studied T1/T2 pairs; `qualifyOnLibrary` uses the Forge's rejection-on-regression rule |
| isolation (G-KISO) | `apps/api/src/library/{reservations,isolation}.ts`, `eval/reserved-sources.json`, `kiso.test.ts`, `integration/library-isolation.integration.test.ts` | KISO-1 to KISO-7 as tests; `eval/library-used.json` lists every repository the library names |
| web | `apps/web/src/view-library.ts` | "What it doesn't understand yet" in "How it's getting better" (GET `/v1/brain/library`) |

## The scheduled cycle (contract)

`npm run brain:cycle -- --state <file> [--offline] [--main-sha <sha>]` (code: `scripts/brain-cycle.ts`, state helpers
`scripts/brain-cycle/state.ts`). Deterministic and idempotent; no AI call, no chain, no exploit execution; it never merges, pushes,
deploys or promotes (a test scans its code for any of these).

1. The session checks out `origin/main` and reads the state: `git show origin/brain-cycle/state:state.json > <file>` (absent on the first
   run: the cycle starts from the initial state). `readStateFromRef` does the same without a checkout.
2. It runs the cycle. Inputs: the checkout's commit (`main_sha`), the library manifest hash (sha256 over `library/sources.json`, the
   authored pairs in `library/synthetic`, `eval/reserved-sources.json`, the class/understanding/proposal rule versions and the engines
   that can run), and every Forge candidate's derived stage. When all three equal the state's, it prints `nothing new` and exits at once.
3. Otherwise it clones missing sources (read-only, at their pins), rebuilds the store, studies every version (Slither results cached by
   content hash and tools-lock digest), writes `library/records/*`, `apps/api/src/library/library.generated.ts`,
   `apps/web/test/fixtures/library.json` and `eval/library-used.json`, prints a change summary (entries added/removed, levels changed,
   proposals), and writes the new state.
4. `state.json` (`agentsmith-brain-cycle-state/1`): `main_sha`, `library_manifest_hash`, `candidates` (id, stage, next step), `records_hash`,
   `open_proposals` (top five with `ready` and next step), `runs`. The session commits ONLY this file to the branch `brain-cycle/state`.
   If the generated records changed, the session puts them on a separate review branch; the cycle never merges anything into main.
5. When the top proposal is `ready` and has no candidate yet, the session may hand it to a builder (a Claude Code session) on a branch.
   Promotion still needs the owner, an independent reviewer and a blind measurement (Forge gate).
