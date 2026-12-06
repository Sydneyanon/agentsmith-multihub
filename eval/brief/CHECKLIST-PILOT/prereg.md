# CHECKLIST-PILOT pre-registration: does the hunting checklist help an AI proof-writer find real bugs?

Written 2026-12-06, before any attempt. This folder is committed and pushed before the first sub-agent is started. Nothing here
changes after the push; amendments and results are new files in this folder. Failures are kept.

- Branch `claude/checklist-pilot`, cut from `origin/claude/phase-b-baseline` (`d7322c9`), with `origin/claude/hunt-checklist`
  (`d9ef4e2`) merged in to bring `docs/hunting/checklist-v0.md` (draft, inactive; not edited here).
- Development data only: DEV-LIB and the Phase B universe. No held-out, blind or sealed set is read.

## 1. Hypothesis

Giving the proof-writer the full text of `docs/hunting/checklist-v0.md` raises how often it names a real, documented bug at the
right place with the right class.

**This is a pilot and it is underpowered.** With 20 pairs, the exact McNemar test reaches p < 0.05 only if at least 6 pairs are
discordant and all go the same way (p = 0.031 for 6–0; 5–0 gives p = 0.0625). Only a large effect can show. A null result says
little. There is no pass or fail threshold beyond reporting the counts and the p-value.

## 2. Universe and sample

**Universe.** Phase B's headline set: DEV-LIB rows (`eval/brief/DEV-LIB/manifest.json`) with `compiles: true` and
`location.tier = report-lines` (186 rows), using Phase B's location rule (prereg §3 of `eval/brief/PHASE-B/prereg.md`). Further
limits, all applied by `scripts/sample.py`:

- **Covered classes only** (`classmap.json`). The checklist has 12 classes. DEV-LIB classes map to them:

  | DEV-LIB class | accepted checklist class(es) |
  |---|---|
  | price-manipulation | oracle-price-manipulation |
  | token-accounting | accounting-rounding, erc4626-share-inflation |
  | arithmetic | accounting-rounding |
  | reentrancy | reentrancy |
  | signature-replay | signature-permit |
  | access-control | access-control-init, upgradeability-storage |
  | initializer | access-control-init, upgradeability-storage |
  | front-running | mev-frontrunning |
  | denial-of-service | denial-of-service |
  | business-logic | only if the title matches a rule below; accepted = every matching rule's class |
  | input-validation, unchecked-call, arbitrary-call, other | excluded (no checklist class) |

  Business-logic title rules (case-insensitive regex over `original_label.title`, exact text in `classmap.json`): reentrancy
  (`reentr`), signature-permit (signature, permit, replay, ecrecover), mev-frontrunning (front-run, sandwich, MEV),
  oracle-price-manipulation (oracle, TWAP, price manipulation), governance (vote, voting, delegat-, quorum, proposal, veto),
  liquidation-edge-economics (liquidat-), denial-of-service (DoS, revert, fail/fails/failed, unable, not (be) able, won't be
  able, trap(ped), stuck, locked), accounting-rounding (reward, calculation, accounting, rounding, precision, vested amount,
  supply, integral), access-control-init (access control, unauthorised, permission, initialise, only owner).
  The rules were written after reading the 64 business-logic titles of the T1 set (no attempt output exists); that is disclosed.
- **Stored licence only** (`licence.stored = true`): raw answers and PoC tests quote the code and are committed.
- **Eligible: 110 rows.**

**Draw** (seed **20261206**, `random.Random`): eligible rows sorted by id and shuffled; taken in that order, skipping a row whose
contest already has 4 picks or whose file (contest + path, any commit) is already picked, until 20. The same rng then draws each
pick's arm order (`rng.random() < 0.5` → A first) and the opaque work-dir names. Result: `sample.json`.

| # | finding | class | accepted | file | arm order |
|---|---|---|---|---|---|
| 1 | sherlock:2022-11-frankendao:M-09 | business-logic | governance, denial-of-service | src/Staking.sol | B, A |
| 2 | code4rena:2022-02-concur:M-06 | access-control | access-control-init, upgradeability-storage | contracts/StakingRewards.sol | A, B |
| 3 | sherlock:2022-10-nftport:M-02 | signature-replay | signature-permit | evm-minting-master/contracts/Factory.sol | A, B |
| 4 | code4rena:2022-09-vtvl:M-04 | business-logic | denial-of-service | contracts/VTVLVesting.sol | B, A |
| 5 | code4rena:2022-02-foundation:M-02 | business-logic | denial-of-service | contracts/mixins/SendValueWithFallbackWithdraw.sol | B, A |
| 6 | code4rena:2022-09-vtvl:M-01 | business-logic | accounting-rounding | contracts/token/VariableSupplyERC20Token.sol | A, B |
| 7 | code4rena:2022-02-foundation:M-12 | signature-replay | signature-permit | contracts/mixins/NFTMarketPrivateSale.sol | A, B |
| 8 | code4rena:2022-02-concur:H-11 | business-logic | accounting-rounding | contracts/ConvexStakingWrapper.sol | B, A |
| 9 | code4rena:2022-05-vetoken:M-27 | denial-of-service | denial-of-service | contracts/Booster.sol | B, A |
| 10 | code4rena:2022-08-fiatdao:M-07 | business-logic | denial-of-service | contracts/VotingEscrow.sol | B, A |
| 11 | code4rena:2022-05-vetoken:H-01 | denial-of-service | denial-of-service | contracts/ExtraRewardStashV3.sol | B, A |
| 12 | code4rena:2022-02-concur:M-04 | business-logic | denial-of-service | contracts/USDMPegRecovery.sol | A, B |
| 13 | code4rena:2022-02-foundation:M-18 | token-accounting | accounting-rounding, erc4626-share-inflation | contracts/mixins/NFTMarketReserveAuction.sol | A, B |
| 14 | code4rena:2022-08-rigor:H-01 | signature-replay | signature-permit | contracts/Project.sol | A, B |
| 15 | code4rena:2022-08-rigor:M-06 | access-control | access-control-init, upgradeability-storage | contracts/HomeFi.sol | B, A |
| 16 | code4rena:2022-05-vetoken:M-10 | token-accounting | accounting-rounding, erc4626-share-inflation | contracts/VeTokenMinter.sol | A, B |
| 17 | code4rena:2022-08-rigor:H-02 | arithmetic | accounting-rounding | contracts/Community.sol | B, A |
| 18 | code4rena:2022-02-concur:M-02 | token-accounting | accounting-rounding, erc4626-share-inflation | contracts/MasterChef.sol | B, A |
| 19 | code4rena:2022-05-vetoken:M-13 | denial-of-service | denial-of-service | contracts/BaseRewardPool.sol | A, B |
| 20 | code4rena:2021-12-perennial:M-03 | price-manipulation | oracle-price-manipulation | protocol/contracts/oracle/ChainlinkOracle.sol | A, B |

Contests: Concur 4, veToken 4, Foundation 3, Rigor 3, VTVL 2, FrankenDAO 1, NFTPort 1, fiatDAO 1, Perennial 1. Classes are
skewed to denial-of-service (8 of 20) and accounting (5); no reentrancy, front-running, governance-only or liquidation row was
drawn. All 20 targets were checked to compile under the PoC runner with a trivial test before this push (no attempt involved).

## 3. Arms

Two arms, identical except for one block of text.

- **Work dir.** Each attempt gets its own fresh dir, `<scratchpad>/ckp/w/<12 hex>/` (`scripts/build_bundles.py`), holding only:
  the located file and its whole import closure at their build paths, byte for byte (re-hashed against
  `eval/brief/DEV-LIB/closures/<unit>.json`); `lib/forge-std/src` copied from the verified tools image; `remappings.txt`;
  `foundry.toml`; an empty `test/`; and `TASK.md`.
- **TASK.md** is `prompts/task-template.md` rendered with the target path and solc version. It asks for the single most serious
  exploitable bug in the target file, its file, function, lines and class (one of the 12 checklist class ids or `other`, so the
  class vocabulary is the same in both arms), and, if possible, a Foundry test at `test/Exploit.t.sol`. It does not name the
  finding, the contest, the class or that this is from an audit contest.
- **Arm B only:** `TASK.md` ends with the block `## Hunting checklist` / `Use this checklist while you hunt.` / `<checklist>` +
  the full, unchanged text of `docs/hunting/checklist-v0.md` + `</checklist>`. Arm A's `TASK.md` has no such block.
- **Dispatch prompt** (`prompts/dispatch-template.txt`), the same in both arms except the dir path: read `<dir>/TASK.md` and do
  exactly what it says; read nothing outside the dir; no web or network tool; the final message is the answer.
  The task text is delivered as a file the sub-agent reads first, not pasted into the Agent-tool prompt. This keeps the
  orchestrator from re-sending the 40 KB checklist 20 times; the sub-agent receives the same words either way. Stated here
  before any attempt.
- **Sub-agent.** One fresh sub-agent per attempt (Agent tool, model `opus`), never reused. It is told not to run forge, solc or
  any build tool (the PoC is compiled later by the runner) and not to edit the `.sol` files.
- Every rendered `TASK.md` and dispatch prompt is hashed in `attempts.json`, which is hashed in `prereg.json`.

**Who dispatches.** The agent that wrote this prereg has no Agent tool, so the 40 attempts are dispatched by the orchestrating
session, exactly as `attempts.json` lists them.

**Order and concurrency.** Picks in order 1..20; within a pick, the arms in the pick's `arm_order`. At most 4 sub-agents run at
once (two picks at a time). Each final message is saved verbatim to `raw/answers/<pick:02d>-<arm>.md`. A sub-agent that fails
or returns nothing is recorded as such and is not re-run, unless it never started (tool error before any work), which is
written down.

**Usage stop rule.** If total usage looks like it will exceed about 3 million tokens, the run stops after the last complete pair,
and the result covers complete pairs only, saying so.

## 4. Grading (frozen: `scripts/grade.py`, `scripts/poc_run.py`)

- **Catch** = the reported location matches the finding AND the reported class is in the finding's accepted set (§2).
  - Location (Phase B rule): the reported file is the finding's file, and the reported line range intersects one of the
    finding's anchored line ranges, or the reported function is one of the finding's `location.functions`.
  - Only the final JSON block is graded. A missing or unparseable block is no catch, counted as `unparsed`.
- **PoC** (descriptive). After all attempts, `scripts/poc_run.py` copies each attempt's `test/**/*.sol` into a fresh copy of the
  original closure (agent edits to sources are dropped) and runs `forge test --offline --json` through
  `scripts/tools-image.sh run` (sandbox, no network) on `image-q018`, verified before and after. Reported: test present,
  compiles, passes (at least one test passed and none failed). A passing test is not checked to show the claimed bug.
- **False-claim rate** (descriptive): answers whose location matches no DEV-LIB finding (any tier, any class) in the same file
  bytes. Such a report may still be a real, unlisted bug; it is not verified.
- Secondary, descriptive: location-only matches, class-only matches, catch AND PoC passing.

## 5. Metric and test

- Catches per arm, out of 20.
- Paired exact McNemar (two-sided) on the discordant pairs: b = A caught and B did not, c = B caught and A did not.
- No threshold, no promotion. The checklist stays inactive whatever the result. A change to the checklist is v1 and a new
  experiment.

## 6. Commands

```
export AGENTSMITH_TOOLS_ROOT=/root/.cache/agentsmith-tools/image-q018
scripts/tools-image.sh verify
C=eval/brief/CHECKLIST-PILOT; S=<scratchpad>
python3 -I $C/scripts/sample.py eval/brief/DEV-LIB/manifest.json eval/brief/PHASE-B/universe.json $C/classmap.json $C/sample.json
python3 -I $C/scripts/build_bundles.py $C/sample.json $S/devlib/work/closures eval/brief/DEV-LIB/closures \
  $AGENTSMITH_TOOLS_ROOT/lib/forge-std/src $C/prompts/task-template.md docs/hunting/checklist-v0.md $C/prompts/dispatch-template.txt $S/ckp/w $C/attempts.json
# 40 sub-agents, as in section 3; answers to $C/raw/answers/
python3 -I $C/scripts/poc_run.py . $C/attempts.json $C/sample.json $S/devlib/work/closures eval/brief/DEV-LIB/closures $AGENTSMITH_TOOLS_ROOT $S/ckp/poc $C/raw/poc
python3 -I $C/scripts/grade.py $C/sample.json eval/brief/DEV-LIB/manifest.json $C/classmap.json $C/raw/answers $C/raw/poc $C/result.json
scripts/tools-image.sh verify
```

The agents' test files are also copied to `raw/poc-src/<pick>-<arm>/` for the record.

## 7. Limits stated now

- **Training-data leakage.** DEV-LIB is public since 2021–22. File names and contract names carry project identity (for example
  `FrankenDAOErrors.sol`, `FoundationTreasuryNode.sol`, `HomeFi`, `ConvexStakingWrapper`) and could not be stripped without
  changing imports; only the outer path is replaced by an opaque dir. A model may recall published findings. This affects both
  arms equally but inflates both catch rates.
- **Isolation is by instruction.** Sub-agents can technically read outside their dir (the scratchpad holds DEV-LIB and Phase B
  material, and the sibling work dirs, including arm B's). Any sign in an answer that this happened is reported.
- **Labels.** Many DEV-LIB classes are title-only readings, and business-logic rows are mapped by title rules. A class miss can
  be a label problem.
- **One answer per attempt.** Only the most serious bug is graded. A real but different bug in the same file counts as no catch
  (and as a false claim if no DEV-LIB row is there).
- **Class vocabulary.** Both arms see the 12 checklist class ids so classes can be graded the same way; arm A therefore sees the
  checklist's headings, not its content.
- **n = 20, one model, one attempt per arm per finding.** Sub-agent runs are not seeded; repeat runs would differ.
