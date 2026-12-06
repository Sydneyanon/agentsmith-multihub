# FEEDER-1 pre-registration: do anomaly tips from the existing engines help an AI proof-writer find real bugs?

Written 2026-12-06, before any attempt. This folder is committed and pushed before the first sub-agent is started. Nothing here
changes after the push; amendments and results are new files in this folder. Failures are kept.

- Branch `claude/feeder-1`, cut from `origin/claude/checklist-pilot` (`2337968`). No checklist is used in either arm.
- Development data only: DEV-LIB and the Phase B universe and engine output. No held-out, blind or sealed set is read.
- Reused unchanged from CHECKLIST-PILOT (by path, hashed in `prereg.json`): `prompts/dispatch-template.txt`, `scripts/poc_run.py`,
  `classmap.json`. New files here are forks: `scripts/sample.py`, `scripts/build_bundles.py`, `scripts/grade.py` (extends the
  pilot grader; the pilot's file is not edited), `prompts/task-template.md`, plus the new `scripts/hints.py`.

## 1. Hypothesis

Showing the proof-writer a short list of places that the existing engines already flagged in the target file ("anomaly tips")
raises how often its top answer lands at the location of a real, documented bug.

Why it might: Phase B's engines (Structural, Slither, Weirdness, APEX, Foundry) caught only 8/186 findings on their own, but
Slither's low-severity detectors alone touch about 78% of bug locations. The engines point near bugs a lot, but they don't
separate real bugs from noise. A proof-writer might be able to use the pointers and filter out the noise. Why it might not: in
CHECKLIST-PILOT the proof-writer alone already matched the location 7/15 times. Its misses were mostly a different plausible bug
in the same file, and tips may pull it toward the noise.

**The sample is small, so only a large effect can show.** With 15 pairs, the exact two-sided McNemar test reaches p < 0.05 only
if at least 6 pairs are discordant and all go the same way (6–0: p = 0.031; 5–0: p = 0.0625; 7–1: p = 0.070; 8–1: p = 0.039).
A null result says little. There is no promotion threshold. The result reports the counts and the p-value, and calls it a PASS
only if the primary test gives p < 0.05 in favour of T. Hints are not wired into anything, whatever the result.

## 2. Universe and sample (`scripts/sample.py`, seed 20261207)

**Universe.** Phase B's T1 headline set, using the same filters as the pilot:
- DEV-LIB rows (`eval/brief/DEV-LIB/manifest.json`) with `compiles: true` and `location.tier = report-lines` (186 rows);
- `licence.stored = true` (163 rows), because answers and tests quote the code and are committed;
- the located file is a vulnerable unit of the Phase B universe (`eval/brief/PHASE-B/universe.json`), so Phase B engine output
  exists for it.

Any class is allowed, unlike the pilot.

**Exclusions.**
- The 20 CHECKLIST-PILOT picks are excluded, and so is every row located in one of their 20 files (contest + path). That removes
  109 rows, because those 20 files hold many findings.
- **Eligible: 54 rows.** By contest: Unlock 6, Concur 8, Foundation 12, FactoryDAO 8, veToken 10, Mochi 2, fiatDAO 1, Rigor 1,
  NFTPort 6.

**Draw.**
- Eligible rows are sorted by id, then shuffled with `random.Random(20261207)`.
- Rows are taken in that order until there are 15. A row is skipped if its contest already has 3 picks, or if its file is
  already picked.
- In pick order, the same rng then draws each pick's arm order (`rng.random() < 0.5` → A first) and the two opaque work-dir
  names.
- The seed is the pilot's seed + 1. It was fixed before any draw.
- Result: `sample.json`.

**Accepted classes (used only for the secondary "full catch").**
- These come from the pilot's `classmap.json`, applied directly or through the business-logic title rules.
- A row that the classmap does not cover accepts exactly `other`. That covers input-validation, unchecked-call, arbitrary-call,
  other, and business-logic with no matching title rule.

| # | finding | class | accepted | file | arm order | hints shown | Slither on unit |
|---|---|---|---|---|---|---|---|
| 1 | code4rena:2021-11-unlock:H-03 | business-logic | other | smart-contracts/contracts/mixins/MixinTransfer.sol | A, T | 8 | ran |
| 2 | code4rena:2022-08-rigor:M-14 | initializer | access-control-init, upgradeability-storage | contracts/HomeFiProxy.sol | T, A | 4 | ran |
| 3 | code4rena:2021-11-unlock:M-04 | business-logic | denial-of-service | smart-contracts/contracts/mixins/MixinLockCore.sol | A, T | 3 | ran |
| 4 | code4rena:2022-02-foundation:M-16 | business-logic | other | contracts/mixins/NFTMarketCreators.sol | T, A | 0 | abstained |
| 5 | code4rena:2022-05-factorydao:M-21 | business-logic | other | contracts/MerkleVesting.sol | T, A | 8 | ran |
| 6 | code4rena:2022-02-concur:M-07 | token-accounting | accounting-rounding, erc4626-share-inflation | contracts/Shelter.sol | T, A | 6 | ran |
| 7 | code4rena:2022-02-foundation:M-09 | input-validation | other | contracts/FETH.sol | T, A | 15 | ran |
| 8 | code4rena:2022-05-vetoken:M-22 | input-validation | other | contracts/VE3DRewardPool.sol | T, A | 15 | ran |
| 9 | code4rena:2022-05-factorydao:M-14 | signature-replay | signature-permit | contracts/MerkleDropFactory.sol | A, T | 4 | ran |
| 10 | code4rena:2022-02-foundation:H-03 | front-running | mev-frontrunning | contracts/mixins/NFTMarketOffer.sol | A, T | 1 | abstained |
| 11 | code4rena:2022-05-factorydao:M-01 | input-validation | other | contracts/SpeedBumpPriceGate.sol | T, A | 1 | ran |
| 12 | code4rena:2022-08-fiatdao:M-02 | access-control | access-control-init, upgradeability-storage | contracts/features/Blocklist.sol | T, A | 2 | ran |
| 13 | code4rena:2022-02-concur:M-31 | business-logic | other | contracts/VoteProxy.sol | T, A | 2 | ran |
| 14 | sherlock:2022-10-nftport:M-08 | input-validation | other | evm-minting-master/contracts/templates/NFTCollection.sol | T, A | 8 | ran |
| 15 | code4rena:2021-11-unlock:M-12 | input-validation | other | smart-contracts/contracts/mixins/MixinGrantKeys.sol | T, A | 1 | ran |

- **Contests:** Unlock 3, Foundation 3, FactoryDAO 3, Concur 2, Rigor 1, veToken 1, fiatDAO 1, NFTPort 1.
- **Classes:** business-logic 5, input-validation 5, and one each of initializer, token-accounting, signature-replay,
  front-running and access-control.
- **Accepted class:** 8 of the 15 accept only `other`.
- **Arm order:** 11 picks put T first.

**Pick 4 gets no hints.** Its engines produced nothing for that file, so arm T sees only the hints header and the line "no
hints". It stays in the sample, because the sample rule does not condition on engine output. Picks 10, 11 and 15 get one hint
each.

**Compile check.** All 15 targets compile with forge-std under the PoC runner, using a trivial test. This was checked before the
push, and no attempt was involved (`raw/dry-run.json`; see §6).

## 3. Arms

There are two arms. Their prompts are identical except for one block of text.

**Work dir** (`scripts/build_bundles.py`, a fork of the pilot's).
- Each attempt gets its own fresh dir, `<scratchpad>/fdr/w/<12 hex>/`.
- It holds only:
  - the located file and its whole import closure, at their build paths, byte for byte (re-hashed against
    `eval/brief/DEV-LIB/closures/<unit>.json`);
  - `lib/forge-std/src`, copied from the verified tools image;
  - `remappings.txt` and `foundry.toml`;
  - an empty `test/`;
  - `TASK.md`.

**TASK.md** is `prompts/task-template.md`. It is the pilot's task text with one change, made in both arms: the answer has two
fenced JSON blocks.
- The first block is the top answer, with the same fields as the pilot: file, contract, function, lines, class, title, severity,
  poc. The class vocabulary is the same 12 ids plus `other`.
- The second block is a JSON array of up to 2 runner-up bugs in the same file, with the same fields and `poc: null`, or `[]`.
- The task asks for a Foundry test of the top answer at `test/Exploit.t.sol`.
- It does not name the finding, the contest, the class, or that the code comes from an audit contest. Neither arm sees a
  checklist.

**Arm A** gets no tips. Its `{HINTS_BLOCK}` is empty.

**Arm T** gets the same text, followed by this block:

  ```
  ## Automated hints (from static analysers; many are noise, use your judgement)

  Each hint names a place in `<main>` that an automated analyser flagged.

  1. [<Engine>] <rule>: function `<fn>`, lines <a>-<b>
  ...
  ```

  When there are no hints, the list is replaced by `(The analysers produced no hints for this file.)`.

**Hints** (`scripts/hints.py`, written to `hints.json`).
- **Source.** Hints are built only from Phase B's existing raw engine output for that unit
  (`eval/brief/PHASE-B/raw/engines-raw.json`), restricted to the target file.
- **No finding data.** The script reads only `pick`, `unit` and `main` from the sample. It never reads the manifest, or the
  finding's lines, functions, class or title.
- **What each hint shows:**
  - Structural finding: the class as its rule, the function, and `[line, line]`.
  - Weirdness question: the rule and anomaly name (for example `W2 w2-cowrite-gap`), the function, and the min to max over
    `line` and `mechanism_lines`.
  - Slither detection: the check name; the first `function` element in the target file (or none); and the lines of the first
    element in the target file.
- **APEX and Foundry add no hints.** Phase B recorded no APEX violation on any unit. Every Foundry anchor is an abstained re-use
  of a Structural or Slither lead. Their per-unit states are recorded in `hints.json`.
- **Frozen style drop list.** These Slither checks are dropped: naming-convention, solc-version, pragma, too-many-digits,
  assembly, dead-code, boolean-equal, cyclomatic-complexity, missing-inheritance, redundant-statements, unused-state,
  constable-states, immutable-states, cache-array-length, costly-loop. All other checks are kept, including low-level-calls,
  timestamp, calls-loop, missing-zero-check and reentrancy-*.
- **Dedupe.** Identical (engine, rule, function, lines) hints are kept once.
- **Ranking (frozen):**
  1. Structural, then Weirdness, then Slither.
  2. Slither by impact: High > Medium > Low > Informational > Optimization.
  3. Then by first line, last line, function and rule.
- **Cap.** The first 15 hints are shown. Lower-ranked and dropped hints are recorded in `hints.json` but not shown.

**Dispatch prompt.** This is the pilot's `prompts/dispatch-template.txt`, unchanged, with `{DIR}` filled in: read
`<dir>/TASK.md` and do exactly what it says; read nothing outside the dir; no web or network tool; the final message is the
answer. The exact prompt for each attempt is in `attempts.json` (`dispatch_prompt`).

**Sub-agent.**
- One fresh sub-agent per attempt (Agent tool, model `opus`), never reused.
- `TASK.md` tells it not to run forge, solc or any build tool, and not to edit the `.sol` files.
- Every rendered `TASK.md` and dispatch prompt is hashed in `attempts.json` and in `prereg.json`.

**Who dispatches.** The agent that wrote this prereg cannot start sub-agents. The orchestrating session dispatches the 30
attempts exactly as `attempts.json` lists them.

**Order and concurrency** (as in the pilot).
- Picks run in order 1..15. Within a pick, the arms run in the pick's `arm_order`.
- At most 4 sub-agents run at once, which is two picks at a time.
- Each final message is saved verbatim to `raw/answers/<pick:02d>-<arm>.md`, with arm `A` or `T`.
- A sub-agent that fails or returns nothing is recorded as such and is not re-run. The exception is one that never started (a
  tool error before any work), which is written down.

**Usage stop rule.** If total usage looks like it will exceed about 3 million tokens, the run stops after the last complete pair.
The result then covers complete pairs only, and says so.

## 4. Grading (frozen: `scripts/grade.py`, the pilot's `scripts/poc_run.py`)

**Parsing.** Every fenced ```` ```json ```` block in the answer is parsed.
- The **top answer** is the last block that is a JSON object.
- The **runner-ups** are the first 2 objects of the last block that is a JSON array.
- An answer with no parseable top object is `unparsed`: no location match and no catch.

**Location match** (the pilot's and Phase B's rule). The reported file is the finding's file, and either:
- the reported line range intersects one of the finding's anchored ranges, or
- the reported function is one of the finding's `location.functions`.

**PRIMARY: location match of the top answer.**
- Counted per arm, out of 15.
- Tested with a paired exact two-sided McNemar test on the discordant pairs: b = A matched and T did not; c = T matched and A did
  not.

**Secondary** (the same test is reported, but these are not the primary result):
- **Full catch:** location match AND the reported class is in the accepted set (§2).
- **loc@3:** the top answer or a runner-up matches the location.
- **catch@3:** the top answer or a runner-up is a full catch.
- **False claims** (descriptive): top answers whose location matches no DEV-LIB row (any tier, any class) in the same file
  bytes. Runner-up false claims are counted separately. Such a report may still be a real bug that is not on the list; it is not
  verified.
- **PoC** (descriptive, top answer only). After all attempts, `poc_run.py` copies each attempt's `test/**/*.sol` into a fresh
  copy of the original closure (any agent edits to sources are dropped). It then runs `forge test --offline --json` through
  `scripts/tools-image.sh run` (sandboxed, no network) on `image-q018`, verified before and after. Reported: test present,
  compiled, passed. A passing test is not checked to show the claimed bug.

**Feeder recall** (descriptive). Per pick, using the same location rule with the hint as the report:
- whether the finding's location is among the shown hints, and its best 1-based rank;
- whether it is among the ranked hints beyond the cap;
- whether it is among the style-dropped Slither detections.

**Hint following** (descriptive). Per attempt: whether the top answer's location overlaps a shown hint. For arm A this is the
overlap with hints it never saw, which gives the base rate.

## 5. Decision

The hypothesis is supported (PASS) only if the primary McNemar test gives p < 0.05 with c > b. Anything else is FAIL / not shown.
- Secondary metrics cannot turn a FAIL into a PASS.
- Hints stay unwired whatever the result.
- A change to the hint rule (cap, ranking, drop list, wording) makes a new experiment.

## 6. Commands

```
export AGENTSMITH_TOOLS_ROOT=/root/.cache/agentsmith-tools/image-q018
scripts/tools-image.sh verify                       # raw/tools-image-verify-before.txt
C=eval/brief/FEEDER-1; P=eval/brief/CHECKLIST-PILOT; S=<scratchpad>
python3 -I $C/scripts/sample.py eval/brief/DEV-LIB/manifest.json eval/brief/PHASE-B/universe.json $P/classmap.json $P/sample.json $C/sample.json
python3 -I $C/scripts/hints.py $C/sample.json eval/brief/PHASE-B/raw/engines-raw.json $C/hints.json
python3 -I $C/scripts/build_bundles.py $C/sample.json $S/devlib/work/closures eval/brief/DEV-LIB/closures \
  $AGENTSMITH_TOOLS_ROOT/lib/forge-std/src $C/prompts/task-template.md $C/hints.json $P/prompts/dispatch-template.txt $S/fdr/w $C/attempts.json
# dry run (done before the push; separate dirs $S/fdr/dry/<pick>/test/Dry.t.sol importing forge-std and ../<main>):
python3 -I $P/scripts/poc_run.py . $S/fdr/dry-attempts.json $C/sample.json $S/devlib/work/closures eval/brief/DEV-LIB/closures $AGENTSMITH_TOOLS_ROOT $S/fdr/dry-run $S/fdr/dry-out
# 30 sub-agents, as in section 3; answers to $C/raw/answers/
python3 -I $P/scripts/poc_run.py . $C/attempts.json $C/sample.json $S/devlib/work/closures eval/brief/DEV-LIB/closures $AGENTSMITH_TOOLS_ROOT $S/fdr/poc $C/raw/poc
python3 -I $C/scripts/grade.py $C/sample.json eval/brief/DEV-LIB/manifest.json $C/hints.json $C/raw/answers $C/raw/poc $C/result.json
scripts/tools-image.sh verify                       # raw/tools-image-verify-after.txt
```

The agents' test files are also copied to `raw/poc-src/<pick>-<arm>/` for the record.

## 7. Limits stated now

- **Power.** n = 15, one model, one attempt per arm per finding. Sub-agent runs are not seeded, so repeat runs would differ.
  Only a large effect (about 6 or more one-sided discordant pairs) can show.
- **Training-data leakage.** DEV-LIB has been public since 2021–22. File and contract names carry project identity (for example
  `HomeFiProxy`, `MixinTransfer`, `FETH`, `VE3DRewardPool`). A model may recall published findings. This affects both arms
  equally, but it inflates both match rates. Answers that say they recall the original code are reported.
- **Isolation is by instruction only.** Sub-agents can technically read outside their dir. The scratchpad holds DEV-LIB, Phase
  B, CHECKLIST-PILOT material and the sibling work dirs, including the other arm's. Any sign that this happened is reported.
- **The hints are only as good as Phase B's engines.** Slither did not run on 2 of the 15 units (picks 4 and 10), and pick 4 gets
  no hints at all. Feeder recall is reported so that a null result can be read: tips that never point at the bug cannot help
  locate it.
- **Labels.** 8 of the 15 picks accept only `other`, so on those picks the full-catch metric rewards answering `other`. This is
  why location is primary. Many DEV-LIB classes are title-only readings.
- **Runner-ups change the task in both arms.** Asking for runner-ups may change how the agent picks its top answer. This is the
  same in both arms, but the A arm here is not identical to the pilot's A arm, so pilot rates are context only.
- **One top answer is graded for the primary metric.** A real but different bug in the same file counts as no match.
