# HANDOFF to Claude: hunt-engine + hunt-library (state at 2026-12-08 ~17:00 Sydney, UTC+11)

Written by Captain Fantastic (Grok side) for TSK. This doc gives the full picture. Sources: README.md, PROGRESS.md
(the step log), reports/*, engine/, templates/ and /home/box/hunt-library.
Rules carried over: past contests only. No live bounty targets, submissions, money/paid services, secrets, or
git push/merge without TSK. Don't trust earlier results (including mine) without re-checking.

## 0. TL;DR
- Ramses (C4 2024-10): blind A/B **2/2** Mediums found, both arms.
- Brix (C4 2025-11): first blind **0/3**. The cause was harness coverage: all 3 Mediums are in LayerZero cross-chain code
  we couldn't deploy offline.
- Fixes since then:
  - generic LayerZero V2 mock (P4)
  - 4 cross-chain static detectors (P1–P3)
  - strict autopsy matcher (P5)
  - untested_money cap (P6)
  - race fix in stage 2
- Brix RECHECK (**NOT blind**): M-01 fuzz + static (static after an inheritance fix), M-02 static (fuzz masked by
  noise), M-03 static. New detectors: 0 false positives on Ramses / Uniswap / Ethena / OZ / LZ libs.
- Megapot (C4 2025-11, 3H/8M) is prepped as **blind #3**: harness built, findings sealed and unread. Not run.
- The only tools with confirmed value so far: Foundry invariant, Medusa, Echidna, fork_diff, time_adversary,
  shadow_ledger (likely), xchain detectors (recheck only, not blind yet). Everything else is at 0 (section 9).

## 1. Architecture and how to run
Code: `/home/box/hunt-engine` (entry `./hunt` -> `engine/cli.py`). Library: `/home/box/hunt-library`.
```
./hunt doctor
./hunt run <target> [--protocol-type amm,rewards] [--budget-minutes 45] [--harness auto|generic|ai] [--harness-dir DIR]
           [--library /home/box/hunt-library] [--new-stages all|none|a,b] [--disable-stage order_swap] [--new-stage-share 0.3] [--name X]
./hunt resume <run-dir> --from-stage 2 [--harness ai --harness-dir DIR] [--budget-minutes N]
./hunt stage <fork_diff|time_adversary|order_swap|shadow_ledger|untested_money> <run-dir> [--seconds N]
HUNT_DETECTORS_OUT=/tmp/x.jsonl ./hunt autopsy <run-dir> <key-findings.json>   # use the env var on non-blind/rechecks so the library is not polluted
```
Stages:
- **0 setup**: copy the target into `runs/<name>-<ts>/workspace` (the original is never modified). It also:
  - auto-repairs remappings and solc
  - sets `dynamic_test_linking=false`
  - vendors Chimera + forge-std
- **1 static**: Slither, Aderyn, Wake, **money map**, **xchain detectors**, known-issue filter, protocol-type detection
  and promise selection.
- **2 fuzz**: one Chimera harness (`test/recon/Setup|Properties|TargetFunctions`), run first in a short phase, then a
  long phase:
  - Foundry invariant (`CryticToFoundry`)
  - Medusa and Echidna (`CryticTester`)
  - ItyFuzz
  - Halmos prebuild also happens in stage 2.
- **3 prove**: forge `--symbolic` + Halmos (`HuntSymbolic` = one check per wrapper from post-setup state), Echidna
  verification mode, Certora (local OSS build; AI specs or a generic sanity rule), forge mutation.
- **4 report**: each counterexample becomes `repro/Repro_*.sol`, replayed sequentially with nice and `--threads 2`.
  **Proven = the repro FAILS on replay.** Then dedupe by root cause, KNOWN marking, and ranking by
  proof x money x rarity. Outputs: `report.md` and `results.json`.
- **v1.1 new stages**: section 4. With `--new-stages` the total budget stays the same. 30% is reserved for them, and
  stages 2–3 run to an earlier deadline. untested_money is capped at 40% of that reserve (`untested_money_share`).
- Harness paths:
  - `generic`: deterministic auto-deploy; elementary-arg wrappers plus auto promises. It is LZ-aware (section 5).
  - `ai`: an agent fills `ai-tasks/01..06` (prompts in `prompts/`; 02 = harness rules), then `./hunt resume --from-stage 2`.
- Wrappers carry `/// @money`, properties are `property_*` with `/// promise <ID>` above them, and actors are fixed.

## 2. Money map (Wake Arena method, reimplemented; Wake Arena itself is not used)
`engine/slither_extract.py` + stage 1:
- For every value transfer (ERC20 transfer/transferFrom/mint/burn, ETH call/send), the map uses Slither IR data
  dependency to trace which params and state feed the amount and the recipient.
- Output: `stage1/money-map.md`, plus Wake control-flow graphs of money functions (`stage1/money-cfg/*.dot`).
- Harness authors must wrap every money-map row. Leads from new stages are overlaid on it.
- On its own it is a helper, not a detector: after P5 the autopsy no longer counts "row exists" as a catch.

## 3. Promises library (`/home/box/hunt-library`)
- `findings.jsonl` holds 731 H/M from 41 contests (C4 + Sherlock) that **ended before 2025-06-01** (the train split).
  Each row records the broken promise, root-cause tag, trigger, an invariant template and a tool hint.
- Ramses and Althea are excluded because they were already used as tests. Contests ending on or after 2025-06-01 are
  held out.
- `promises.json` (`by_protocol_type`: AMM 37, NFT 23, bridges 26, governance 12, lending 44, LST 21, perps 38,
  stablecoins 29, staking 10, vaults 33) + `promises.md` + `checklist.md` (top 30) + `detectors.jsonl` (autopsy
  candidates) + `upstreams/registry.json` (fork_diff upstreams: v3-core, v3-periphery, ethena-2023-10).
- Selection: stage 1 detects protocol types (or uses `--protocol-type`), maps library types to engine types, and picks
  promises ranked rarer / higher rank_score first. The picks are listed as TODO(AI) blocks in the generated
  Properties, and the AI harness binds them.
- Tagging: put `/// promise <ID>` above each `property_*` (comment lines in between are tolerated). Stage 4 uses the
  tags to group and rank breaks.
- `proposals/` holds unmerged candidates: `2026-12-08-xchain-P1-P3.json` (X-PARITY, X-DUST-MINAMOUNT,
  X-RETURN-RECIPIENT) and `2026-12-08-xchain-detectors.jsonl`.
- **Rule: proposals go into proposals/ first. Merge into the library only after a blind test or a review.**
- `scripts/` rebuilds everything (build.py, build_promises.py, parsers.py, patterns.py).

## 4. The six new stages (`engine/new_stages/`, each on/off, each runnable alone) + xchain detectors
| stage | idea | status / evidence |
|---|---|---|
| fork_diff | Find the upstream (identifier Jaccard + stem vs registry) and diff at function level; rank changed money-math lines. The **partial-port** check flags an identifier whose arithmetic role changed in one function but not in its sibling. | Ramses M-02 in 0.2 s (possible overfit: designed knowing M-02). Brix: 4 leads, none on the bugs. |
| time_adversary | Auto-detect periods; generated tests skip 1..12 periods, probe the boundary at -1s/0/+1s, call twice in one block, take a long gap, use other start offsets; every property is checked after each phase. | Ramses M-02. On Brix it only re-hit noisy properties. |
| order_swap | Same start state and same set of actions in two orders; per-user value must match. | **0 everywhere** (cut candidate). |
| shadow_ledger | AI writes a minimal "who is owed what" model from the docs only (`shadow/*.sol`); the engine runs it as Foundry + Medusa. | Ramses M-01 (likely). Brix 0. |
| untested_money | Money-line-only mutants; survivors = money logic no property notices. Baseline is cached from stage-2 breaks. | 0 bugs. 13–14 survivor leads/run (harness-quality signal). Can overrun its cap by one mutant (deadline checked per mutant). |
| miss_autopsy | After reveal: which cheap signal touched each missed finding. Writes `autopsy-<id>.md` and a detector candidate. **P5 strict:** function+contract match (bases included); theme text has identifiers and paths stripped; a fuzz hit only counts if a wrapper in the failing sequence actually calls that function on that contract; no theme fallback. | Old matcher gave 3 spurious Brix hits; the strict one gives 0. Recheck: M-02/M-03 cheapest = static. |
| **xchain detectors** (`engine/xchain_detectors.py`, stage 1 tool "xchain") | Regex/structure checks, see the list below. **Inheritance scan:** in-repo base contracts of in-scope contracts are scanned too (non-overridden functions only), tagged `[inherited, not overridden, by in-scope X]`. | Brix: 5 leads at the 3 bug sites. FP: 0 on Ramses, Ethena-2023-10, Uniswap v3, LZ-v2 libs, OZ. Not blind-tested yet. |

The four xchain checks:
- `XC-PARITY-UNUSED-ID`: a commented-out or unread identity param on a state-changing value mover.
- `XC-PARITY-PROXY-SELF`: a proxy/composer acting as itself, so restrictions on the real user are lost.
- `XC-MINAMOUNT-EQ`: `minAmountLD = amountLD` on a dust-removing OFT, which causes a revert and a stuck message.
- `XC-RETURN-TO-SENDER`: a cross-chain message hardcodes the recipient to msg.sender, which breaks for AA wallets and
  multisigs with different addresses per chain.
- P2 and P3 only fire in LZ files and skip view/pure functions.

## 5. LayerZero V2 mock mixin (`templates/harness/lz/`)
- `HuntLzMock.sol`:
  - `HuntLzHub` queues packets and composes, with explicit delivery (`deliver/deliverNext/deliverAll/deliverCompose`)
    and fault injection (`setDelay/setFailNext/setValueOverride/setNativeFee`).
  - Counters: `delivered, deliveryReverts, composeReverts, naturalReverts, lastRevert`.
  - `HuntLzEndpoint` per chain (eid 30101+i) implements quote and send. Fee = flat + type-3 option executor value.
    It also has sendCompose, executeReceive/Compose, and no-op admin functions.
- `HuntLzHarness.sol`:
  - `HuntLzBase._lzInit(n)`.
  - **`HuntLzTargets`**: virtual `lz_deliver*` wrappers go through `_lzTracked`, plus `lz_setDelay` and
    `lz_injectFailure`.
  - **`_lzAdminFrozen()` virtual hook**: the harness returns true while a documented admin freeze is active (paused,
    transfers disabled, blacklisted actor).
  - `HuntLzProps.property_lz_no_natural_revert` is raw: any delivery revert breaks it.
  - **`property_lz_no_clean_revert`** counts reverts only while the harness is not frozen.
- `engine/harness.py`:
  - `install_lz_mock` runs when the harness references HuntLz* or the target imports OAppCore/OFTCore/OFTAdapter/
    ILayerZeroEndpointV2/ILayerZeroComposer.
  - `parse_harness` picks up the lz_* wrappers.
  - The generic generator maps endpoint ctor params to the mock, sets loopback peers and adds the mixins.
- **Lesson: one broken global property masks all its other causes.** Fuzzers stop testing a property once it breaks.
  In the recheck, all of the following broke the lz property first, so the real M-02 dust revert was never reported:
  - Medusa: admin setTransferState, then bridge back
  - Foundry/Echidna: unstake with no cooldown, which reverts `NoAssetsToUnstake`
- Partial fix: the freeze hook covers admin noise but **not user-error noise**.
- Next step:
  - Wrappers should send only messages expected to succeed (preconditions such as a matured cooldown).
  - Or keep per-selector revert counters and one property per expected-success flow.
  - Apply the same idea to any "no revert" style property.

## 6. Tool fixes made today (all in engine; dates and times in PROGRESS.md)
1. **`dynamic_test_linking=false`** (stage 0): this was the root cause of the Medusa/Echidna crytic-compile
   FileNotFoundError, the Halmos "Unsupported cheat code deployCode" error and the ItyFuzz `UnknownSelector 0x29ce9dde`
   error.
2. **Medusa whitelist** `targetFunctionSignatures` with full param types (an exclusion without types silently did
   nothing). **Echidna** runs in testMode property with a `filterFunctions` whitelist, so callbacks and hunt_assertAll
   are no longer fuzzed. Medusa `failOnArithmeticUnderflow=false`.
3. **Per-tool Echidna/Medusa export dirs** (`crytic-export-<tool>-<label>`) fix a shared-dir race that caused
   unlinked libraries. Foundry builds into `out-foundry-inv`. `prepare_crytic_artifacts` drops partial build-info and
   (new today) tolerates files vanishing mid-copy; this race killed the recheck's stage 2.
4. **foundry.toml regex**: profile-block removal stopped early, which created a duplicate `[profile.hunt_echidna]`.
   Fixed.
5. **0.1% rounding tolerance** in harness properties (dust breaks were false positives). Prompt 02 tells harness
   authors to do this.
6. **Halmos prebuild** in stage 2, with a stage-3 slot of at least 420 s and a library-link workaround (in the Ramses A/B
   it starved while compiling).
7. **untested_money**: baseline cached from stage-2 breaks, seeded build dirs, deadline-driven plan, and the **cap**
   (P6).
8. **Repros run sequentially** (nice, `--threads 2`): parallel solc caused OOM SIGKILL in the A/B.
9. **ItyFuzz parser**: count breaks only when libafl `objectives > 0`. Compile-warning lines used to be counted as
   breaks.
10. **Echidna autolink probe**: a probe that doesn't compile is recorded as FAILED, and the predeploy-library
    workaround is applied.
11. **Foundry duplicate breaks deduped.** Promise tag parsing tolerates comment lines.
12. **Autopsy matcher** (P5) and `HUNT_DETECTORS_OUT`.
13. Generic generator: width-safe uint literals and LZ wiring.

`install/install-all.sh` (`--with-certora` adds `install/certora.sh`, about 2 GB) installs pinned versions of: forge
1.10.1, medusa 1.5.1, echidna 2.4.0, ityfuzz nightly 35b7f08, slither 0.11.x, crytic-compile, solc-select, halmos
0.3.3, wake 5.0.0, aderyn 0.6.8 (git tag, RUSTC_BOOTSTRAP=1), vendored MIT sources and fork_diff upstreams. Run
`./hunt doctor` afterwards. Not in git (rebuilt by the script): `tools-bin/`, `opt/`, `vendor/`, `runs/`, `upstreams/*/`.

## 7. Every run today (times Sydney)
| run | blind? | result |
|---|---|---|
| smoke-generic 08:00–08:45 | n/a | 0 real breaks. ItyFuzz's "2 breaks" were parser false positives (fixed) |
| smoke-ai 08:46–09:40 | **not blind** (harness written knowing H-SKIP) | Foundry long proved the skipped-period bug (1.97x credit). Medusa/Echidna died on the build-info race. Halmos/ItyFuzz died on deployCode |
| rerun-ai 10:05–10:47 | not blind | Foundry + Medusa broke owed/seconds (reproduced). Echidna export-dir bug (fixed). Halmos 5/7 pass in a side run |
| **Ramses blind A/B** 11:07–12:08 (`ab-a-old-…110710` vs `ab-b-new-…110730`) | blind-ish (author had seen SCOUT-5's summary) | **Both arms 2/2.** Arm b adds fork_diff (M-02), time_adversary (M-02), shadow_ledger (M-01 likely). Both ran ~60 min vs a 42 min budget |
| **Brix blind #2** 14:46–15:34 (`blind-brix-…144622`) | **blind** | **0/3.** All Mediums are in the undeployed LZ composer/messenger. 2 noise breaks (admin vesting, whitelist), 16/16 reproduced |
| **Brix RECHECK** 16:13–16:57 (`recheck-brix-…161331`) | **NOT blind: never counts** | M-01: fuzz yes (Foundry/Echidna/Medusa). M-02: static yes, fuzz masked. M-03: static yes. Stage 2 crashed at 16:34 (race, fixed) |

## 8. Cumulative per-tool scorecard (blind runs only; rechecks excluded)
| tool | Ramses (2 M) | Brix (3 M) | verdict |
|---|---|---|---|
| Foundry invariant | 2/2 | 0/3 (unreachable) | **KEEP** |
| Medusa | 2/2 | 0/3 | **KEEP** |
| Echidna | 2/2 | 0/3 | **KEEP** |
| fork_diff | M-02 | 0 | **KEEP** (cheap; watch for overfit) |
| time_adversary | M-02 | 0 | **KEEP** (cheap) |
| shadow_ledger | M-01 (likely) | 0 | MAYBE (costly ~12 min; AI-dependent) |
| xchain detectors | n/a | n/a blind (recheck 3/3 post-fix) | MAYBE until a blind hit |
| money map / promises | helper | helper | KEEP as inputs |
| Slither / Aderyn / Wake | 0 (22 noise) | 0 (293 leads) | MAYBE (feed AI triage only) |
| Halmos | did not run | 0 | MAYBE |
| untested_money | 0 | 0 | MAYBE (harness-quality metric, not a bug finder) |
| Certora sanity / Echidna verify / forge mutate | 0 | 0 | MAYBE -> cut if still 0 |
| forge --symbolic | 0 | 0 ("Stuck" every check) | **CUT candidate** |
| ItyFuzz | 0 | 0 (0 objectives) | **CUT candidate** |
| order_swap | 0 | 0 | **CUT candidate** |

Cut the CUT candidates after 2–3 more fresh blind contests if they are still at 0. That frees about 5–8 min of budget
per run for the long fuzz phase.

## 9. Autopsy proposals P1–P6 (from Brix blind #2; TSK GO 16:05)
| id | what | status |
|---|---|---|
| P1 | role/identity propagation through composer/proxy paths | **built** (XC-PARITY-*), library proposal unmerged |
| P2 | LZ `minAmountLD == amountLD` dust DoS | **built** (XC-MINAMOUNT-EQ), proposal unmerged |
| P3 | cross-chain recipient = msg.sender | **built** (XC-RETURN-TO-SENDER), proposal unmerged |
| P4 | LZ mock endpoint harness template | **built + smoke-tested 5/5**; masking lesson partly fixed |
| P5 | strict autopsy matcher | **built**, verified (0 spurious) |
| P6 | cap untested_money | **built** (0.4 of reserve; per-mutant overrun remains) |

## 10. Closed-loop design (target operating model)
**map -> think -> attack -> prove -> learn**, and every hunt reads the library first.
1. **Map**: money map + CFGs + fork_diff upstream + xchain/static leads.
2. **Think**: the brain (AI step) reads the library (promises for the detected types + checklist + detectors), then
   writes the harness rules (properties tagged `/// promise`) and the shadow ledger.
3. **Attack**: all fuzzers and new stages run in parallel against the same harness.
4. **Prove**: each break becomes a Foundry repro, and **it counts only if the repro fails on replay**. Symbolic and
   Certora are extra proof where they work.
5. **Learn**: after the reveal, miss_autopsy turns each miss into a detector or library candidate, which goes to
   `proposals/` and is reviewed before merging.
- **Claude adds to the library weekly.**
- **X scout (planned, not built):** a daily scout appends new public hack/exploit write-ups to
  `/home/box/hunt-library/inbox/x-hacks.jsonl` (the dir does not exist yet). Claude folds them in weekly under the
  train/test split rule.

## 11. Next blind test: Megapot (prepped and sealed)
- C4 2025-11-megapot, ended 2025-11-13 20:00 UTC, 1709 nSLOC, **3 H / 8 M** (count only).
- Repo pinned at f0a7297 (the later commit adds a discord export and is excluded). Build copy:
  `targets/2025-11-megapot-hunt` (2.6 s, via_ir off).
- Harness `examples/megapot-blind-harness`:
  - real ScaledEntropyProvider over the Pyth EntropyMock, the bridge manager and MockDepository
  - 8 properties
  - the smoke test passes
- Sealed report `/tmp/sealed/2025-11-megapot-report.html`: **unread**. Morpheus and Garden reports are also sealed and
  unread in `/tmp/sealed/old-unused`. `/tmp` does not survive a box replacement, so re-fetch after the run if it's gone.
- Its bridge is a relay/arbitrary-call bridge, not LZ, so it tests generality.
- Suggested run: `./hunt run targets/2025-11-megapot-hunt --budget-minutes 45 --harness ai --harness-dir
  examples/megapot-blind-harness --new-stages all --name blind-megapot`. Open the report only after every tool has
  finished.

## 12. Honesty rules
- Blind = the findings were not read before every tool finished. Only the H/M counts line may be peeked. Write
  pre-reveal notes before opening the report.
- Contests must have **ended on or after 2025-06-01**: that is the library's held-out split. Pin the contest-start
  commit and exclude post-contest commits (discord exports).
- State contamination caveats: whether the author saw summaries, and whether a heuristic was designed after knowing a
  bug.
- **Rechecks and reruns never count as scores.** Label them NOT BLIND. Run the autopsy with `HUNT_DETECTORS_OUT` so
  the library isn't polluted.
- "Proven" = the repro fails on replay. Admin-only or documented-behaviour breaks count as noise.
- Library merges only via proposals plus review.

## 13. Open problems / next steps
1. Fix the masking pattern: per-flow expected-success properties, or per-selector revert counters (section 5).
2. Run megapot blind (45 min). Then 1–2 more blind contests after 2025-06-01, preferring LZ/bridge ones (to blind-test
   the xchain detectors) and non-bridge ones.
3. Stages overrun their budgets: Echidna shrinking, and untested_money's per-mutant deadline.
4. forge --symbolic is "Stuck" on every check. Investigate or cut. Halmos also needs multi-call checks, since a
   single call from setup can't reach "restrict then deposit".
5. Medusa long and ItyFuzz didn't run in the recheck (crash). After the race fix, a 2nd recheck pass was planned but
   TSK stopped it.
6. The autopsy reads `stage2/summary.json`; if stage 2 crashes it misses fuzz evidence. Make it fall back to the logs.
7. `hunt-library/detectors.jsonl` holds 2 Ramses candidates written by the **old** matcher on 2026-12-08 11:06.
   Re-score them with P5 before trusting them.
8. Build the X scout and inbox. Review and merge the xchain proposals after a blind test.
9. Harness: Medusa/Echidna sender metadata is dropped in repros (`claimed_le_funded` didn't reproduce on Ramses).

## 14. File index
| path | what |
|---|---|
| hunt-engine/README.md, PROGRESS.md, HANDOFF-CLAUDE-2026-12-08.md | overview, step log, this doc |
| hunt-engine/engine/cli.py, common.py, ai_tasks.py | CLI, run object, AI task files |
| engine/stage0_setup.py … stage4_report.py | stages 0–4 |
| engine/slither_extract.py | money map |
| engine/harness.py | generic generator, harness parsing, LZ mock install |
| engine/xchain_detectors.py | P1–P3 detectors (run alone: `python3 engine/xchain_detectors.py <repo>`) |
| engine/new_stages/*.py | fork_diff, time_adversary, order_swap, shadow_ledger, untested_money, miss_autopsy, budget split |
| templates/harness/lz/HuntLzMock.sol, HuntLzHarness.sol | LZ mock + mixins |
| templates/harness/MockToken.sol, templates/promises_generic.json | generic fallbacks |
| prompts/01..06 | AI steps (02 = harness rules incl. LZ + X-PARITY) |
| examples/ramses-{ai,blind}-harness, ramses-key-findings | Ramses |
| examples/brix-blind-harness (+PRE-REVEAL-NOTES.md), brix-recheck-harness, brix-key-findings | Brix |
| examples/megapot-blind-harness | blind #3 (unrun) |
| reports/SMOKE-REPORT, AB-BLIND-RAMSES, BLIND-brix-money (+autopsy-proposals .md/.jsonl), RECHECK-brix | results |
| tools/collect_ab.py | A/B table builder |
| install/install-all.sh, install/certora.sh | rebuild |
| runs/<name>-<ts>/ (box only; summaries in git under runs-summaries/) | raw runs |
| /home/box/hunt-library/{findings.jsonl,promises.json,promises.md,checklist.md,detectors.jsonl,upstreams/registry.json,proposals/,scripts/} | library |
| /home/box/hunt-engine-backups/ | engine-20261208-1450, engine-20261208-1610, library-20261208-1700, registry.before-ethena.json |
