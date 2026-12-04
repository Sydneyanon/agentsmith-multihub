# Audit part B: the implementation against the understanding (Q-002)

Code reading by an independent read-only agent, merged with the session's live checks on 2026-12-04 at about 20:30 UTC. No sealed path was opened.

## Live production state (session check, read-only)

| Machine | State | Schedule | Image | Command |
|---|---|---|---|---|
| 2870320f99dd68 | started | (API) | sha256:17817e64… (3fe22e3) | npm start |
| 48ed1eeb944028 autopilot | stopped between runs | hourly | same | autopilot-main.js; last log `autopilot_off` |
| 8ed972ea15d178 bounty-collector-2 | stopped between runs | hourly | same | collect-main.js |
| 8d9269be207118 bounty-enrich | stopped between runs | daily | same | enrich-main.js --max 10 |

- Production migrations: 0001–0007, 0011–0017, 0034, 0036, 0049 and 0051. 0050 (research mode) is not applied.
- No machine runs brain:cycle, the Loop, Slither, Foundry, APEX or Weirdness.
- Every research engine run so far happened inside Claude sessions, offline.

**Verdict for the owner's purpose:** there is no unattended engine improvement anywhere today.
- The only production research is passive Structural analysis through the autopilot, which is off.
- The calibration work (Q-003 onward) runs in the scheduled Claude sessions, offline, against the historical library.


Checkout: `claude/autonomous-loop` @ 3bb26e0 (merge in progress; the files read had no conflict markers). Main = `origin/main` 3fe22e3.
Production = the approved image commit `af81098` (deploy/release.json:30-34), which is **not** an ancestor of this branch. Paths are relative
to the repo root. The sealed paths were not opened. `eval/blind-exclusions.json`, `eval/results/heldout*` and `docs/research-runs/usx-*`
were not read either. Method: code, deploy config and git objects. Nothing was run except read-only `git show`, `ls` and `grep`.

Status legend: **RUNS** = code, tests and a production entrypoint that invokes it. **BUILT-IDLE** = code and tests, but nothing
scheduled invokes it. **INCOMPLETE** = stub, draft or flag-gated off.

## 1. Built and working

| Component | Evidence |
|---|---|
| Bounty collection (community board; Sherlock and HackenProof once enabled in the DB) | Adapters `apps/api/src/bounties/adapters.ts:101,252,301,393`. Hourly job `bounty-collector-2` (deploy/fleet.json:15-26). In-API watchdog `apps/api/src/server.ts:44-47` + `BOUNTY_COLLECTION_WATCHDOG="true"` (fly.hub.toml). 10 unit test files plus `integration/bounties*.integration.test.ts`. |
| Bounty enrichment | Daily job `bounty-enrich`, created 2026-12-03, first run exit 0 (deploy/fleet.json:28-42). |
| Hub API and read views (Brain, Loop, Library, Forge, review queue) | `apps/api/src/app.ts:85-101`. `apps/api/src/brain/brain.ts:440-449`. `apps/api/src/mission/investigation.ts:103,111`. Always-on machine (fly.hub.toml `min_machines_running = 1`). |
| Structural engine + challenge + dossier (passive) | Steps `analysis/solidity/keys.ts:2-5`, dispatched at `analysis/solidity/step.ts:216-219`, executed by the autopilot (`autopilot/autopilot.ts:64-75`). **It has run in production**: 6 runs on 2026-12-04, all succeeded (docs/research-runs/brain-overnight-2026-12-04/evidence/six-runs-cap-five.md:10-20). `keys.ts:10-11` names 5d6ccd1 as "the first production research run". 21 unit test files in analysis/. |
| Autopilot (policy approval, pin, score, run) | `autopilot/autopilot.ts:117-198`, `policy.ts:41`. Hourly machine (deploy/fleet.json:44-56). Tests: `policy.test.ts`, `integration/autopilot{,-cap,-resume}.integration.test.ts`. **Currently stopped and switched off** (release.json:34; six-runs-cap-five.md, 10:27 `autopilot_off`). |

## 2. Built but not running

- **Bounty bridge** (`bounties/promote-main.ts`) and **repository monitor** (`bounties/monitor-main.ts`). Both are listed in
  deploy/fleet.json:58-89, but neither has a "Created/Machine" note, unlike the three live jobs. Both now only *propose*
  (`bounties/promote.ts:181`, `bounties/monitor.ts:105`) and refuse to start without 0034 (`approvals/require-gate.ts`).
- **Research worker.** `worker-main.ts`, fleet entry `research-worker` (deploy/fleet.json:91-112), gate "worker activation". It has
  never been created. `fly.worker.toml:2` says "PREPARED ONLY". `fly.hub.toml` `[processes]` has `app` only.
- **Slither in production.** `slither_scan` is claimable only with `SLITHER_SCAN_ENABLED=true` plus binaries
  (`analysis/solidity/keys.ts:13-19`, `worker-runtime.ts:1065-1066`). No fly*.toml or fleet entry sets it. The runtime image ships no
  Slither or forge (Dockerfile: node only). The autopilot never claims it (`autopilot.ts:70` claims ACQUIRE + ANALYSIS keys only).
- **Foundry and the engine loop.** `foundry_validate` is in `ENGINE_STEP_KEYS`, gated by `ENGINE_LOOP_ENABLED` (`engine/steps.ts:25-26`,
  `worker-runtime.ts:1064`). That switch appears in no deploy config.
- **APEX.** `apex_shadow` is restricted to one owner-approved target, USX (`apex/shadow-target.ts:2-9`): "No environment variable
  turns it on".
- **Weirdness.** `weirdness_questions/_challenge` (`engine/weirdness/steps.ts:28-29`) is claimed by no worker. It is invoked only from
  `scripts/first-investigation-rehearsal.ts:544-555` and `scripts/local-research-demo.ts:81,251`. The router marks it
  `unattended: false` (`brain/engines.ts:35`).
- **Operator engine-loop CLI** (`npm run loop`, `scripts/research-loop.ts`, `engine/cli.ts`). It depends on draft tables
  (`engine/loop.ts:69` reads `research_coverage`, which exists only in db/drafts/t144-research-memory/0009_research_memory.sql:26).
- **brain:cycle** (`scripts/brain-cycle.ts`) and the **Loop** (`eval/loop/*`). They run only inside Claude sessions, never on a Fly
  machine. Evidence: the `origin/brain-cycle/state` branch was committed 3 times on 2026-12-04 (a40ca18, 8e2a61a, 09fcf3f), and the
  schedule is "every four hours" by session protocol (eval/loop/MISSION.md). The repo holds no scheduler for either.

## 3. Incomplete

- **Drafts not in db/migrations** (db/drafts/*): a29-engine-loop (0010 `research_decisions`), b1-brain-verdicts (`lead_verdicts`,
  `experience_records`), b2-decision-ledger (`brain_decisions*`), c2, c3, r3b, s1-memory-core (0024-0027), t144-research-memory (0009
  `research_coverage`, `research_effort`, `missed_in_runs`, `hypothesis_outcomes`, `ground_truth_adjudications`), v1, w0. The code
  degrades to a no-op when they are absent:
  - `brain/ledger.ts:29-37` (`recordDecision` returns null);
  - `brain/ledger.ts:65-66`;
  - `brain/brain.ts:285` (`fullVocabulary`);
  - `brain/brain.ts:150` comment: "there is no experience-record store yet".
- **Migrations present but not in production:**
  - 0035 (signatures): "NOT applied to production" (deploy/next-release.json:25).
  - 0050 (research mode): only on this branch; main stops at 0051 (git ls-tree origin/main). Production: 0051 applied, 0050 not applied (live, 20:13 UTC).
  - 0051 (autopilot_starts): on main and applied in production 2026-12-04 20:13 UTC; in neither release list on this branch (deploy/release.json migrations; next-release.json).
- **Brain router is a fixed rule set, not learned.** Rules R1-R6 (`brain/engines.ts:165-205`). `brain.ts` reports `learned: false`.
  Engine reliability is "NOT MEASURED" until SUFF-1 (`brain/engines.ts:113-115`).
- **Adjudication vocabulary.** "out_of_scope / valid_wrong_severity / duplicate" are refused until the b1 draft is applied
  (`brain/brain.ts:280-289,305`).
- **Library understanding map.** All 18 classes are at `level: "insufficient evidence"` (library/records/map.json). `MIN_REAL_PAIRS = 3`
  (`library/understanding.ts:19`), but `real_pairs: 0` (library/records/summary.json).
- **Foundry/APEX in the cycle on main.** `executes: "not_enabled_yet"` for apex and foundry (`git show origin/main:scripts/brain-cycle/engines.ts`).
  On this branch all five are `"yes"` (`scripts/brain-cycle/engines.ts:44-58`; asserted at `scripts/brain-cycle-cells.test.ts:77`).
- **Report/submission writer.** None exists. The dossier (`analysis/solidity/step.ts:205`) is the terminal artefact.

## 4. Disconnected (produced, never consumed)

1. **Human-approved runs have no executor.** The hub can decide and start an approved run (`approvals/api.ts:59,71` →
   `approvals/store.ts:249`). The only live executor, the autopilot, resumes only runs with `decided_by_kind='policy'` or an
   `autopilot_starts` row (`autopilot/autopilot.ts:82-90`), and the research worker does not exist. A human-approved run stays queued.
2. **experience_records has no reader that changes a decision.** It is written only by `adjudicate` (`brain/brain.ts:323`, draft table)
   and read only for display (`brain.ts:158-160,410`). The router (`engines.ts:175`) and `researchScore` (`autopilot/policy.ts:41`) never
   read it.
3. **knowledge_items has no writer.** It is created in `db/migrations/0001_initial.sql` and read by `brain/brain.ts:151-153,183,188` and
   `engine-status.ts:77`. The only INSERT anywhere is in a test (`integration/brain.integration.test.ts:151`). **Part A confirmed.**
4. **The brain_decisions ledger is unwired where it matters.** The autopilot writes decisions before runs (`autopilot.ts:155-164`), but
   the tables are a draft, so in production nothing is recorded. `brain/hypothesize.ts:132` is the only reader.
5. **brain:cycle and Loop outputs never reach the production Brain.**
   - The cycle writes `library/records/*` and `apps/api/src/library/library.generated.ts`, which are shown read-only at `GET /v1/brain/library`.
   - Loop memory `eval/loop/memory/*.json` is read only by the dev planner (`brain/loop/planner.ts:7-8`, "the production Brain is
     unchanged"), whose importers are `eval/loop/later-investigation*.ts`, `write-memory.ts` and `loop.test.ts`.
   - The autopilot imports neither.
6. **The Loop ledger is a static compiled constant.** `GET /v1/loop` (`brain/brain.ts:442`) serves `LEDGER` from
   `brain/loop/ledger.generated.ts:1` ("GENERATED … Do not edit"), compiled from hand-maintained `eval/loop/ledger.json` by
   `scripts/loop-ledger.ts`. All three trees hold the identical snapshot: production af81098, main and HEAD all have `generated_at`
   2026-12-04T19:20:00Z with 26 events. The page reads no live data.
7. **Engine outputs other than Structural never reach the hub's Brain in production.**
   - `engineProfiles` builds from `hypotheses`, `hypothesis_evaluations`, `hypothesis_reviews` and `workflow_steps`
     (`brain/engines.ts:85-150`), which only production runs fill: Structural and challenge.
   - Slither, Weirdness, APEX and Foundry results exist only as files: the cycle's raw store in `~/.cache/agentsmith-library`, the
     `brain-cycle/state` branch, and docs/research-runs/…/run5-all.json.
8. **Sentinel verdicts are terminal.** `scripts/brain-cycle/sentinel.ts` returns pure verdicts that only gate lessons inside the cycle
   (`scripts/brain-cycle/investigate.ts:69-74`). The Loop's "Sentinel reviews" are markdown files
   (`eval/loop/experiments/*/sentinel-review.md`) that nothing parses.
9. **Bounty → research.** Proposals from bridge and monitor (`promote.ts:181`, `monitor.ts:105`) wait for a human decision. The autopilot
   bypasses them by creating its own policy decisions (`approvals/store.ts` `approveByPolicy`), so the proposal queue and the autopilot
   are parallel paths.

## 5. Still manual

- **Research mode.** Only the owner's migration role can change it; a trigger refuses any other role
  (`db/migrations/0050_research_mode.sql:9-12`). There is no hub or API route.
- **Autopilot on/off.** A hub switch (`apps/web/src/view-autopilot.ts:64` → `POST /v1/autopilot/control`, `autopilot/routes.ts:33`).
- **Human approvals.** Hub decision (`apps/web/src/view-proposals.ts:62`). Owner Ed25519 signature by CLI (`npm run approvals:sign`,
  `approvals/sign-main.ts`), which needs 0035. Commit pin CLI `approvals/pin-commit-main.ts`.
- **Adjudication.** An HTTP route exists (`POST /v1/brain/leads/:id/adjudication`, `brain/brain.ts:458`; also present on main and in
  af81098), but **the hub UI never calls it**: no `.post(` to it in apps/web/src. Adjudicating means a raw API call or the CLI.
- **Loop.** Each step is a Claude session following eval/loop/MISSION.md: lock file, queue, preregistration and grading scripts
  (`eval/loop/grade-*.ts`), Sentinel review as a hand-written md, and a hand-edited `eval/loop/ledger.json` → `npm run loop:ledger`.
- **brain:cycle.** Started by a session; the session commits state to `brain-cycle/state` (`scripts/brain-cycle.ts:1-8`).
- **Deploys, machine creation, migrations and source enabling** are owner-gated (deploy/release.json `approved`;
  `db/migrations/0011_bounty_intelligence.sql:160-172` seeds every source except community-board as `enabled=false`).
- **Tools image.** `scripts/tools-image.sh build` downloads once (needs network). It needs root namespaces for the sandbox
  (`deploy/tools/sandbox.sh:12`: "Requires root … Never used in production").

## 6. Blockers to an unattended cycle

1. **Research mode is collection-only by design.**
   - This branch's autopilot refuses without 0050 set to `research_enabled` (`autopilot.ts:120-122`; `approvals/research-mode.ts:22-31`
     fails closed when the table is missing).
   - Production has no 0050; the owner rule is "no target scanning" (0050 header lines 3-6; MISSION.md "Production autopilot stays OFF").
2. ~~Migration 0051 is missing in production.~~ **Corrected by the session (live check):** 0051 was applied in production at
   2026-12-04 20:13:16 UTC (`fly logs`: "Applied 0051_autopilot_starts.sql") with release 3fe22e3. The code audit read the stale
   `deploy/release.json` on this branch; the release record for 3fe22e3 (76ee734) is unmerged.
3. **No executor for non-policy runs and no worker machine** (§4.1, §2).
4. **Only Structural is wired for unattended production.** The router skips Slither and Foundry: R3, not available on the machine,
   since the image has no tools. It skips Weirdness (R2) and APEX (no capability) (`brain/engines.ts:31-35,184-188`). Foundry is never
   allocated up front (R5).
5. **No learning store applied.** b1, b2 and t144 are drafts, so adjudication → experience → decision cannot close in production (§4.2-4.4).
6. **The Loop and the cycle depend on Claude sessions.** They hold their state in git branches and files, not in the DB. The single lock is
   `eval/loop/lock.json`.
7. **Real pairs = 0.** The library cannot certify any class, so the understanding map and G1/G2 cannot pass (§3).

## 7. Doc-vs-behaviour: Part A items verified or refuted

| Part A claim | Verdict | Evidence |
|---|---|---|
| Engine count 5 / 7 / 8 | **Reconciled.** Code has 7 Brain engines (`brain/engines.ts:29-37`: structural, slither, challenge, foundry, apex, weirdness, claude). The cycle uses the 5 study engines (`scripts/brain-cycle/engines.ts:18`). No Grok engine exists in code; Grok appears only in the Council chat (0049). | as cited |
| "Cycle test says Foundry/APEX not_enabled_yet" | **True on main, false on this branch.** All five execute here (`scripts/brain-cycle-cells.test.ts:77`). | `git show origin/main:scripts/brain-cycle/engines.ts` |
| "No engine has ever run in production" vs "structural+challenge run via autopilot" | **The second is correct.** Structural, challenge and dossier ran 6 times in production on 2026-12-04. The other four engines never ran in production (no tools, switches unset). | six-runs-cap-five.md:10-20; Dockerfile; fly*.toml |
| "Five engines ran on 466 contracts" (Loop ledger) | **True, but offline and local, not production.** An ad-hoc script ran over the recovered flattened contracts. Coverage: Structural 466, Weirdness 466, Slither 224 (241 compile_failed), APEX 225, Foundry 8 (3 weakens, 5 inconclusive, 0 supports). | docs/research-runs/brain-overnight-2026-12-04/scripts/run5.mts:1-2; recovered-run/run5-coverage.json |
| 0034 header says "Never in db/migrations … THROWAWAY only" | **The header is stale.** The file is in db/migrations, ships in the release migration list, and is "applied 2026-12-03 with 0036". | db/migrations/0034_research_approvals.sql:1-4; deploy/release.json migrations; next-release.json:25 |
| Sentinel absent (`apps/api/src/sentinel/` missing) | **Confirmed missing**, but a Sentinel exists in two other forms: (a) pure check functions `scripts/brain-cycle/sentinel.ts` (73 lines, 9 fixed checks, same codebase and process); (b) session-written `sentinel-review.md` files. Neither is a separate role or process, and neither has the DB isolation the plan asks for. | scripts/brain-cycle/sentinel.ts:1-26 |
| knowledge_items has no writer | **Confirmed** (§4.3). | |
| Adjudication: "CLI exists, no HTTP route or hub UI" | **Half refuted.** The HTTP route exists on main and in production (`brain/brain.ts:458`). There is still no hub UI. | |
| Loop evidence files (`eval/loop/**`, `docs/research-runs/brain-overnight-2026-12-04/**`) missing on main | **Still missing on main**: 0 matching paths in `git ls-tree origin/main`. **Present in this checkout**: all 49 cited paths resolve. The 3 apparent misses are annotated strings whose files exist. | python check over ledger.generated.ts |
| Experiences changed later decisions | **Only in a dev script.** D-0001 and D-0002 ran `eval/loop/later-investigation*.ts` through `brain/loop/planner.ts`. The production Brain does not read loop memory. | planner.ts:7-8 |
| Policy autopilot is the canonical route | **Code agrees.** Bridge and monitor only propose. The autopilot is the only live executor. | §4.1, §4.9 |

## Engine runners available (offline, on one contract, today)

The local tools image is present at `/root/.cache/agentsmith-tools/image`, with forge, a Slither venv and solc
0.4.11/0.4.15/0.4.26/0.8.28/0.8.30/0.8.33. This is verified by `verifyToolsImage` (`engine/tools/tools-image.ts:53`). Only 6 solc
versions are present, which explains 241 of 466 Slither compile failures.

| Engine | Entry point (pure or in-process unless noted) | Needs |
|---|---|---|
| Structural | `structuralRaw(path, text)` at `scripts/brain-cycle/cells.ts:129`; library form `scripts/library/build.ts:178,184` | nothing |
| Slither | `slitherRawRunner(image)` at `scripts/brain-cycle/cells.ts:103`; `slitherRunner` at `scripts/library/build.ts:168`; sandbox via `engine/tools/run-tool.ts` + `deploy/tools/sandbox.sh` | verified image; root for namespaces; no network |
| Weirdness | `weirdnessRaw(path, text, manifest)` at `scripts/brain-cycle/cells.ts:121` (rules `engine/weirdness/rules.ts`) | nothing |
| APEX | `apexRaw(path, text)` at `scripts/brain-cycle/apex.ts:58` (→ `apex/shadow.ts:127 computeApexShadow`) | nothing; bounded transitions |
| Foundry | `foundryRunner(image)` + `reproduceVersion` at `scripts/brain-cycle/foundry.ts:106,122` (frozen templates `engine/reproduction/registry.ts`) | verified image; leads from the other three |

**Ready-made all-five harness:** `docs/research-runs/brain-overnight-2026-12-04/scripts/run5.mts`. Its arguments are worktree, index
JSON, output and an optional filter. It is resumable, makes one record per contract, and has already run over 466 files. The full
library driver is `npm run brain:cycle [--offline]`, which writes `library/records/*`.

## Historical material available (non-sealed)

- **library/records/entries.json: 1,072 entries.**
  - By source: DeFiHackLabs 919, SmartBugs-curated 143, synthetic 10.
  - Tiers: T3 1,062, S 20.
  - Vulnerable code: present for SmartBugs and synthetic. **Absent for all 919 DeFiHackLabs entries**, which hold PoC references only.
  - Pairs: **0 real**, 10 synthetic, 1 withheld (agave; blind-reserved) (library/records/summary.json).
  - Classes: unclassified 262, business-logic 177, price-manipulation 140, access-control 126, reentrancy 93, unchecked-call 54,
    arithmetic 52, others ≤42.
- **Pinned sources** (library/sources.json): smartbugs-curated@230e649, defihacklabs@2e8e2b3. Plus 2 fix_review repositories
  (agave, paraspace), 1 reference_only (polynetwork), Code4rena on hold.
- **Recovered contracts:**
  - The local cache `/root/.cache/agentsmith-library/recovered` holds 398 entry dirs (133 MB cache total).
  - `recovered-run/flat-index.json` lists 466 flattened files over 397 entries; run5-all.json has the per-engine results.
  - The cache is **not in git**; the scripts to rebuild it are in docs/research-runs/brain-overnight-2026-12-04/scripts (fetch.py, flatten_all.py).
- **library/synthetic:** 10 twin pairs (reentrancy ×2, access ×3, arithmetic, initializer, randomness, unchecked-call, unchecked-send).
- **eval (non-sealed):**
  - dev/: 52 files, including 5 contracts and labels.json with 31 labels;
  - real-runs/not-so-smart-contracts: 19 files, 7 dossiers;
  - ground-truth: 14;
  - bench/: 6 files, the B3 benchmark runner over `eval/run-eval.ts`;
  - layer1: 8; baseline-prototype: 6; production-cycle-1: 5; hunting/controlled-reentrancy: 3; integrity: 3; studies: 2;
  - candidates.json: 3 frozen candidates, 4 corpora, 8 baseline results;
  - results/: 61 files, of which benchmark* 12 and heldout* 34 were not opened;
  - loop/experiments: 7 (LX-0001…0006, D-0001/2).
- **Measurements:** `engine-evaluation/registry.generated.ts` holds 42 recorded measurements (structural 22, baseline 13, weirdness 3,
  apex 2, slither 1, foundry 1).
- **apps/api/src/benchmark/** holds only `usx-vs`, which is sealed and was not opened. **apps/api/src/library/** is code plus the
  generated view (`library.generated.ts`), not data.

## Follow-up tasks (prioritised)

1. **G1 blocker: build real vulnerable/fixed pairs.** `real_pairs: 0` (summary.json) and every class is "insufficient evidence"
   (map.json; understanding.ts:19). Mine fix commits for SmartBugs-curated (143, code present) and DeFiHackLabs targets
   (fix_review already lists 2).
2. **Make DeFiHackLabs code part of the benchmark record.** 919 entries have "vulnerable_code_present: absent". Commit the
   flat-index/recovery manifest with hashes, so a G1 run is reproducible beyond `~/.cache`.
3. **Promote run5.mts into a committed, tested benchmark runner.** Five engines per contract (`scripts/brain-cycle/cells.ts:103-129`,
   `apex.ts:58`, `foundry.ts:106-122`). Today it lives in docs/research-runs and imports by path.
4. **Widen solc coverage in tools.lock.json.** 241 of 466 Slither runs ended in compile_failed. The image has 6 solc versions
   (`/root/.cache/agentsmith-tools/image/solc`; `analysis/solc-pin-proposal.json`).
5. **Write an authoritative engine inventory (Q-011).** Brain 7 (`brain/engines.ts:29-37`) vs cycle 5 (`scripts/brain-cycle/engines.ts:18`);
   the main/branch difference on apex/foundry `executes`.
6. **Fix the 0034 header.** It still says "Never in db/migrations" but is applied (0034:1-4 vs next-release.json:25).
7. **Make Sentinel independent (Q-014).** Today it is pure functions in the same process (`scripts/brain-cycle/sentinel.ts`) plus md
   files. Plan: separate role, import-boundary test, machine-readable verdicts that the ledger consumes.
8. **Give lessons a reader (Q-015).** No writer for knowledge_items (§4.3); experience_records is display-only (§4.2); loop memory is
   read only by the dev planner (`brain/loop/planner.ts:7-8`). Wire the planner into the cycle or the router behind a candidate flag.
9. **Generate the Loop ledger from data.** It is a static constant (`brain/brain.ts:442`, `ledger.generated.ts`). Derive it from
   queue.json, sessions.md and calibration outputs (Q-008).
10. **Executor for human-approved runs.** `unfinishedPolicyRuns` excludes them (`autopilot.ts:82-90`) and the research worker was never
    created (fleet.json:91-112). Decide: worker or autopilot resume. Owner-gated.
11. **Hub adjudication UI.** The route exists (`brain/brain.ts:458`) but no web caller does. Without verdicts, reliability stays NOT
    MEASURED (`engines.ts:113`).
12. **Owner decisions to list, not to do:** apply b1/b2/t144 drafts; apply 0050 to production before any autopilot re-enable
    (production 3fe22e3 has 0051 but no research-mode check); production engines beyond Structural need a tools image on a worker.
