# HUNTER-2 pre-registration: does a proof-writer that can run its own tests and must rule on 3 engine tips find more real bugs?

Written 2026-12-06, before any attempt. This folder is committed and pushed before the first sub-agent starts. Nothing here
changes after the push. Amendments and results go in new files in this folder. Failures are kept.

- Branch `claude/hunter-2`, cut from `origin/main` (`ede7c25`).
- Development data only, pre-2023 contests: DEV-LIB, the Phase B universe and engine output, and the CHECKLIST-PILOT and
  FEEDER-1 samples. No held-out, blind or sealed set is read.
- These inputs are not on `origin/main`. They are read from commit `41ef08a` (branch `claude/feeder-1`, unchanged), and their
  sha256 values are pinned in `prereg.json`. Below, `D` is a checkout of `41ef08a`.
- Copied byte for byte from `41ef08a`:
  - `classmap.json` and `prompts/dispatch-template.txt`, from CHECKLIST-PILOT;
  - `prompts/task-template-A.md`, which is FEEDER-1's `prompts/task-template.md`.
- Forked from FEEDER-1: `scripts/sample.py`, `scripts/hints.py`, `scripts/build_bundles.py` and `scripts/grade.py`.
- New here:
  - `prompts/task-template-H.md`;
  - `scripts/h2run.py`, the test runner, which is also the graded PoC runner;
  - `scripts/poc_grade.py`.

## 1. Hypothesis

A proof-writer that (a) may compile and run its own Foundry tests while it works, and (b) gets at most 3 ranked engine tips and
must write a verdict on each one before it answers, lands its top answer on the location of a real, documented bug more often
than the FEEDER-1 arm-A proof-writer. Arm A has no tips and may not run anything.

Why it might work:
- In FEEDER-1 the engines' first tip was often right (7 of 15 picks), but the proof-writer ignored it. On picks 5, 6 and 9 the
  true location was tip #1 and both arms missed it.
- Long tip lists distracted the proof-writer (picks 7 and 14).
- Here the list is short. Each tip must be checked and either confirmed with a passing test or rejected in writing. Running
  tests lets the agent drop wrong ideas before it commits to an answer.

Why it might not work:
- Arm A already matched 9 of 15 locations in FEEDER-1.
- Tests can confirm a shallow, real-but-unlisted bug just as easily as the documented one.
- Checking tips costs effort that could have gone into reading the code.

**Two changes are tested together, as one package. This is deliberate.** Arm H differs from arm A in two ways: it can run tests,
and it has tips with mandatory verdicts. A difference between the arms cannot be credited to either change alone. On the 6
picks that have no tips, H differs from A only in being able to run tests. That split is reported, but descriptively only (§7).

**Power.** Only a large effect can show. With n complete pairs, the exact two-sided McNemar test reaches p < 0.05 only when at
least 6 pairs are discordant and almost all go one way:
- 6–0 gives p = 0.031;
- 7–1 gives p = 0.070;
- 8–1 gives p = 0.039.

The expected n is about 12 (§3, stop rule). A null result says little.

## 2. Universe and sample (`scripts/sample.py`, seed 20261208)

**Universe.** The same filters as FEEDER-1:
- DEV-LIB rows with `compiles: true` and `location.tier = report-lines`;
- `licence.stored = true`;
- the located file is a vulnerable unit of the Phase B universe, so Phase B engine output exists for it;
- any class.

**Exclusions.**
- The 20 CHECKLIST-PILOT picks and the 15 FEEDER-1 picks.
- Every row located in the file of any of those 35 picks (contest + path).
- This removes 143 rows, leaving **20 eligible rows in 15 distinct files**:

| Contest | Eligible rows |
|---|---|
| veToken | 5 |
| Foundation | 4 |
| FactoryDAO | 3 |
| NFTPort | 3 |
| Mochi | 2 |
| Unlock | 2 |
| Concur | 1 |

**Tips available.** A file "has tips" if Phase B engines give at least 1 ranked tip for it under the `hints.py` rule. That rule
uses the file only and never looks at the finding. 12 of the 20 rows (9 of the 15 files) have tips.

**Draw.**
1. Sort the eligible rows by id, then shuffle them with `random.Random(20261208)`, which is FEEDER-1's seed + 1, fixed before
   any draw.
2. Stably move every row that has tips ahead of every row that has none (the "prefer tips" rule).
3. Take rows in that order until there are 15. Skip a row if its contest already has 3 picks or its file is already picked.
4. From the same rng, draw one coin to set pick 1's arm order. The arm that goes first then alternates pick by pick: odd picks
   run A first and even picks run H first.
5. Draw the 30 opaque work-dir names.

Because every one of the 15 eligible files is picked, the draw only chooses which finding stands for each file, and the
pick order. **9 picks have tips** (pick 1 has 2 tips; picks 2–9 have 3). **6 picks (10–15) have none.** The pool does not
hold more files with tips. Picks with tips come first in the order, so if the stop rule cuts the run short, it cuts no-tip
picks first.

| # | finding | class | accepted | file | arm order | tips shown | ranked | Slither |
|---|---|---|---|---|---|---|---|---|
| 1 | code4rena:2021-11-unlock:M-05 | business-logic | other | smart-contracts/contracts/mixins/MixinRefunds.sol | A, H | 2 | 2 | ran |
| 2 | code4rena:2021-10-mochi:H-13 | front-running | mev-frontrunning | projects/mochi-core/contracts/emission/VestedRewardPool.sol | H, A | 3 | 12 | ran |
| 3 | code4rena:2022-05-vetoken:M-26 | arithmetic | accounting-rounding | contracts/VE3DLocker.sol | A, H | 3 | 43 | ran |
| 4 | sherlock:2022-10-nftport:M-10 | input-validation | other | evm-minting-master/contracts/templates/ERC1155NFTProduct.sol | H, A | 3 | 14 | ran |
| 5 | code4rena:2022-05-vetoken:M-12 | access-control | access-control-init, upgradeability-storage | contracts/VoterProxy.sol | A, H | 3 | 10 | ran |
| 6 | code4rena:2022-02-concur:M-21 | reentrancy | reentrancy | contracts/ConcurRewardPool.sol | H, A | 3 | 3 | ran |
| 7 | code4rena:2022-05-vetoken:M-28 | denial-of-service | denial-of-service | contracts/ExtraRewardStashV2.sol | A, H | 3 | 19 | ran |
| 8 | code4rena:2022-05-factorydao:M-06 | input-validation | other | contracts/MerkleIdentity.sol | H, A | 3 | 4 | ran |
| 9 | code4rena:2022-05-factorydao:M-20 | input-validation | other | contracts/MerkleResistor.sol | A, H | 3 | 10 | ran |
| 10 | sherlock:2022-10-nftport:M-06 | access-control | access-control-init, upgradeability-storage | evm-minting-master/contracts/lib/GranularRoles.sol | H, A | 0 | 0 | ran |
| 11 | code4rena:2022-02-foundation:M-08 | token-accounting | accounting-rounding, erc4626-share-inflation | contracts/mixins/NFTMarketFees.sol | A, H | 0 | 0 | abstained |
| 12 | code4rena:2021-11-unlock:M-08 | initializer | access-control-init, upgradeability-storage | smart-contracts/contracts/PublicLock.sol | H, A | 0 | 0 | ran |
| 13 | code4rena:2022-02-foundation:M-10 | arithmetic | accounting-rounding | contracts/libraries/LockedBalance.sol | A, H | 0 | 0 | ran |
| 14 | code4rena:2022-05-factorydao:M-04 | other | other | contracts/MerkleLib.sol | H, A | 0 | 0 | ran |
| 15 | code4rena:2021-10-mochi:M-13 | unchecked-call | other | projects/mochi-library/contracts/BeaconProxyDeployer.sol | A, H | 0 | 0 | ran |

- **Contests:** veToken 3, FactoryDAO 3, Unlock 2, Mochi 2, NFTPort 2, Foundation 2, Concur 1.
- **Accepted class:** 6 of the 15 picks accept only `other`. Accepted classes use the CHECKLIST-PILOT classmap rule, exactly as
  in FEEDER-1, and are used only for the secondary "catch" metric.
- **Compile check.** All 15 targets compile under the runner with a trivial forge-std test. This was checked in separate
  throwaway copies, never the graded dirs (`raw/dry-run.json`).

## 3. Arms, runner, dispatch

**Work dirs.** Built by `scripts/build_bundles.py` as `<scratchpad>/h2/w/<12 hex>/`, one fresh dir per attempt.
- Both arms get the same base contents, exactly as in FEEDER-1:
  - the located file and its whole import closure, byte for byte, re-hashed against `D/eval/brief/DEV-LIB/closures/<unit>.json`;
  - `lib/forge-std/src`, copied from the verified image;
  - `remappings.txt` and `foundry.toml`;
  - an empty `test/`;
  - `TASK.md`.
- Arm H also gets `run-tests.sh`.

**Arm A.** FEEDER-1's arm A, unchanged.
- `TASK.md` is FEEDER-1's task template with an empty hints block.
- It says: do not run forge, solc or any build tool.
- The answer is the top answer plus up to 2 runner-ups.

**Arm H.** `TASK.md` is `prompts/task-template-H.md`. It keeps arm A's task, bug definition and answer fields, and differs in
these ways:
- It may compile and run tests, but only through `<dir>/run-tests.sh [test/File.t.sol [testNameRegex]]`. It must not run forge,
  solc or any other binary itself.
- Forge fuzz tests and invariant tests are described and allowed.
- It gets up to 3 tips, ranked exactly as in FEEDER-1:
  1. Structural first, then Weirdness, then Slither;
  2. within Slither, by impact;
  3. then by line;
  4. with the same style drop list.

  The cap is 3 instead of 15 (`scripts/hints.py`, `hints.json`). Like FEEDER-1's, the tip builder never reads the finding.
- It must give a verdict on every tip before its own answer:
  - `confirmed` means it wrote `test/Tip<n>.t.sol` and that test passes under the runner;
  - `rejected` means a one- or two-sentence reason.
- The top answer may be a confirmed tip or a different bug.
- Its PoC, `test/Exploit.t.sol`, must not import any other test file and must pass when run alone.
- The answer ends with three fenced JSON blocks, in this order:
  1. `{"tip_verdicts": [...]}`;
  2. the top answer;
  3. the runner-ups.
- With no tips, the tip list reads "(The analysers produced no tips for this file.)" and the verdict list is `[]`.

**Runner** (`scripts/h2run.py`). `<dir>/run-tests.sh` runs `python3 -I <scratchpad>/h2/bin/h2run.py <scratchpad>/h2/cfg/<hex>.json`.
`bin/h2run.py` is a byte copy of the frozen script. The per-attempt config lives outside the work dir, so the agent cannot edit
it. Each call does this:
1. Builds a fresh run dir under `<scratchpad>/h2/runs/` holding:
   - the **original** closure files, re-hashed, so edits the agent made to sources never count;
   - every `test/**/*.sol` from the work dir;
   - a generated `foundry.toml`. This is exactly CHECKLIST-PILOT `poc_run.py`'s: image solc, the row's optimizer flag, closure
     remappings, forge-std from the image, `offline`, `ffi = false`, `fs_permissions = []`, outputs in the sandbox workspace.
     It adds fuzz settings (256 runs, seed 0x2026) and invariant settings (64 runs, depth 64, seed 0x2026), with failure files
     kept in the workspace.
2. Runs `scripts/tools-image.sh run --src <run dir> -- <image>/bin/forge test --offline -vvv [--match-path F] [--match-test R]`.
   This is the repo's sandbox, the same path `poc_run.py` uses: no network namespace, non-root, read-only source, fresh
   workspace, and the image is verified on every call.
3. Stops the run after 120 s.
4. Prints the output with ANSI codes stripped. Long output keeps the first 3000 and the last 9000 characters.
5. Exits with forge's exit code, or 124 on timeout.

Arguments are checked: the file argument must be a path under `test/` ending in `.sol` with no `..`, and the test name must be
a simple regex.

**Fuzzers.** Medusa and Echidna are **not offered**. The active lock on `origin/main` is image-q018, which has no fuzzers. The
image-fuzz lock (`c2cc3559…`) exists only on the unmerged `claude/fuzz-switch` branch. Forge's built-in fuzz and invariant
testing is what H gets, and the dry run showed both working.

**Tools image (pinned).**
- Root: `/root/.cache/agentsmith-tools/image-q018`.
- Lock: `deploy/tools/tools.lock.json`, sha256 `f0bb47807d03b37256843db86fb6725990e721ef28ab17429c71f860c19724a6`.
- Contents: forge 1.5.1, solc per row.
- Verified before the build (`raw/tools-image-verify-before.txt`). It is verified again after the attempts and after grading.

**Dry run** (`raw/dry-run.json`). Everything below ran from Bash exactly as a sub-agent would call it (`<dir>/run-tests.sh …`,
cwd `/root`), in two throwaway arm-H dirs. They were built by this `build_bundles.py` from two FEEDER-1 picks, not graded picks.
- Unit, fuzz and invariant tests passed. A failing assertion was reported.
- `vm.createSelectFork` failed (no DNS or network). `vm.ffi` was refused. `vm.readFile("/etc/hostname")` was refused.
- A `..` path was refused. A compile error was shown.
- The 120 s limit fired at about 121.5 s with exit 124, and no process was left behind.
- 4 calls ran at once without trouble.
- `poc_grade.py`, `h2run.py --grade` and `grade.py` ran end to end on dummy answers.
- The pilot's `poc_run.py` also ran on a dummy. It copies every test file, so a deliberately failing extra test made the PoC
  read as failed. **That is why HUNTER-2 grades `test/Exploit.t.sol` alone.**
- There was no permission prompt or sandbox denial in this session. Sub-agents were not started here (this agent cannot start
  them). If a sub-agent is denied running `run-tests.sh`, the orchestrator records that attempt as failed and stops the run. It
  does not work around the denial.

**Dispatch.**
- The prompt is CHECKLIST-PILOT's `prompts/dispatch-template.txt`, unchanged, with `{DIR}` filled in.
- One fresh general-purpose sub-agent per attempt, model `opus`, never reused.
- Every rendered prompt and `TASK.md` is hashed in `attempts.json`, along with H's `run-tests.sh`, its config and `h2run.py`.
- `attempts.json` lists the 30 attempts in dispatch order (`dispatch_index`): picks 1..15, and within a pick, its arm order.
- At most 4 sub-agents run at once, which means two picks at a time.
- Each final message is saved verbatim to `raw/answers/<pick:02d>-<arm>.md`, with arm `A` or `H`.
- A sub-agent that fails or returns nothing is recorded as such and is not re-run. The exception is one that never started (a
  tool error before any work), which is written down.
- Per-attempt token usage, as the harness reports it, goes in `raw/usage.json`.

**Cost estimate and stop rule.**
- Arm A matches FEEDER-1 (2.76M tokens over 30 attempts, about 92k each), so assume about 90k.
- Arm H could not be measured with a real sub-agent here. It is estimated from the dry run:
  - `TASK.md` is 5.1 kB against A's 2.3 kB;
  - one runner call returns 0.4–6 kB of output;
  - a hunter that checks 3 tips and writes a PoC is expected to make 8–20 calls, each with a test file written or edited.
- That puts H at about 160–250k tokens per attempt, and a pair at about 250–340k.

**Stop rule:**
- The budget is **4.0M sub-agent tokens in total**.
- Before starting a pick's pair, the orchestrator adds three amounts: the tokens already used, an estimate for the pairs still
  running, and an estimate for this pair. The estimate is the mean of the completed pairs, or 300k until one pair is done.
- If the sum is above 4.0M, the pair is not started.
- Only complete pairs are graded, and the result says how many there were.
- **Expected: about 12 pairs (range 11–15)**, covering all 9 picks with tips and some of the no-tip picks.

## 4. Grading (frozen: `scripts/poc_grade.py`, `scripts/h2run.py --grade`, `scripts/grade.py`)

**PoC runs.** After every attempt has finished, `poc_grade.py` runs `test/Exploit.t.sol` **alone** for both arms:
- it uses the original closure, the same generated `foundry.toml` and the same sandbox;
- the time limit is 600 s, as in `poc_run.py`;
- the result is "passed" only if at least 1 test passed and none failed.

For arm H it also runs, alone, the test file named by each `confirmed` verdict. The agent's own claim of a pass is never used.
It records how many times each agent called the runner, and arm A must show 0. It copies every agent test file to
`raw/poc-src/`.

**Parsing.** Every fenced `json` block in the answer is parsed:
- the tip verdicts are the last object with a `tip_verdicts` key;
- the top answer is the last object without that key;
- the runner-ups are the first 2 objects of the last array.

For arm A, which has no verdict object, this is FEEDER-1's parser.

**Location match.** This is the FEEDER-1 rule, with the code copied unchanged. The reported file is the pick's file, and either
the reported line range intersects one of the finding's ranges, or the reported function is one of the finding's functions.

**PRIMARY: location match of the top answer.**
- Counted per arm over the complete pairs.
- Tested with a paired exact two-sided McNemar test: b = A matched and H did not; c = H matched and A did not.

**Secondary** (the same test is reported, but they are not primary):
- **Catch:** location match and an accepted class.
- **PoC passed:** our own run.
- **Catch with PoC passed.**
- **loc@3:** the top answer or a runner-up matches the location.
- **catch@3:** the top answer or a runner-up is a catch.

**Tip verdicts** (arm H, descriptive). For each shown tip, the grader records:
- whether it is a *true tip*, meaning it matches the pick's finding by the location rule;
- whether it is a *known tip*, meaning it matches any known row of that file;
- the agent's verdict;
- for a `confirmed` verdict, whether our run of the named test passed.

The summary reports:
- true tips confirmed, and confirmed with our run passing;
- true tips rejected;
- other tips rejected;
- other tips confirmed, and confirmed with our run passing;
- verdicts missing or invalid;
- attempts with complete verdicts.

**Unlisted suspects** (new, descriptive only, not judged in this experiment).
- **What counts.** Every top answer and runner-up, in both arms, whose location matches **no** known DEV-LIB row of that file.
  Known rows are those of the same contest and path, with the same file sha256, any tier and any class.
- **Where they go.** `unlisted-suspects.json`, in a stable order: pick, then A before H, then top, r1, r2.
- **What each entry holds:**
  - an id `<pick:02d>-<arm>-<rank>`;
  - the reported fields;
  - the PoC result (top answers only);
  - the ids of the other suspects of the same pick at an overlapping place.
- **Purpose.** The list is for later human or agent review of whether any of them is a real bug the original auditors missed.
  This experiment draws no conclusion from it.

**Also descriptive:**
- False claims and runner-up false claims, as in FEEDER-1.
- Feeder recall with the cap-3 list: whether the finding's location is among the shown tips, its rank, and whether it is among
  the ranked tips beyond the cap or the style-dropped ones.
- Hint following: whether the top answer is at a shown tip. For arm A this is the overlap with tips it never saw.
- The split of the primary counts into picks with tips and picks without.

## 5. Decision

**PASS** only if the primary McNemar test gives p < 0.05 with c > b. Anything else is FAIL / not shown.
- Secondary metrics cannot turn a FAIL into a PASS.
- Nothing is wired into the product, whatever the result.
- Changing the runner, the tip cap or ranking, the verdict rule, or the task wording makes a new experiment.

## 6. Commands

```
D=<checkout of 41ef08a>; S=<scratchpad>; C=eval/brief/HUNTER-2; T=/root/.cache/agentsmith-tools/image-q018
export AGENTSMITH_TOOLS_ROOT=$T
scripts/tools-image.sh verify                                    # raw/tools-image-verify-before.txt
python3 -I $C/scripts/sample.py $D/eval/brief/DEV-LIB/manifest.json $D/eval/brief/PHASE-B/universe.json \
  $D/eval/brief/PHASE-B/raw/engines-raw.json $C/classmap.json $D/eval/brief/CHECKLIST-PILOT/sample.json \
  $D/eval/brief/FEEDER-1/sample.json $C/sample.json
python3 -I $C/scripts/hints.py $C/sample.json $D/eval/brief/PHASE-B/raw/engines-raw.json $C/hints.json
python3 -I $C/scripts/build_bundles.py $C/sample.json $S/devlib/work/closures $D/eval/brief/DEV-LIB/closures \
  $T/lib/forge-std/src $C/prompts/task-template-A.md $C/prompts/task-template-H.md $C/hints.json \
  $C/prompts/dispatch-template.txt $C/scripts/h2run.py $T $PWD $S/h2 $C/attempts.json
# --- push the prereg; then the orchestrator dispatches the attempts in attempts.json order (section 3) ---
# answers -> $C/raw/answers/<pick:02d>-<arm>.md ; usage -> $C/raw/usage.json
scripts/tools-image.sh verify                                    # raw/tools-image-verify-after-attempts.txt
python3 -I $C/scripts/poc_grade.py $C/attempts.json $C/raw/answers $S/h2/bin/h2run.py $C/raw/poc $C/raw/poc-src
python3 -I $C/scripts/grade.py $C/sample.json $D/eval/brief/DEV-LIB/manifest.json $C/hints.json $C/raw/answers $C/raw/poc \
  $C/result.json $C/unlisted-suspects.json
scripts/tools-image.sh verify                                    # raw/tools-image-verify-after.txt
```

The runner needs this worktree (repo root `$PWD`, for `scripts/tools-image.sh` and `node_modules`) and `$S/h2` to stay in
place until grading is done. The graded work dirs, configs and `bin/h2run.py` were built by the commands above before the push.
`sha256sum $S/h2/bin/h2run.py` must equal the hash of `scripts/h2run.py` in `prereg.json`.

## 7. Limits stated now

- **Bundled factors.** H changes two things at once: it can run tests, and it has at most 3 tips with mandatory verdicts. A
  PASS or FAIL is about the package. The tip / no-tip split of the primary counts is descriptive, too small to test, and
  confounded with which picks have tips.
- **H also has a longer `TASK.md` and more turns.** Effort is not matched between the arms.
- **Power.** About 12 pairs, one model, one attempt per arm per finding, and unseeded sub-agents. Only a large effect can show.
- **Upstream-memory leakage.** DEV-LIB has been public since 2021–22, and file and contract names carry project identity
  (`PublicLock`, `VoterProxy`, `VE3DLocker`, `MerkleResistor`, …). A model may recall published findings or the upstream code.
  FEEDER-1 answers said they compared the file with upstream code from memory. Both arms are affected, and that inflates both
  match rates. H's tests could also be steered by recalled exploits. Answers that cite memory are reported.
- **Isolation is by instruction only.**
  - Sub-agents can technically read outside their dir. The scratchpad holds DEV-LIB, Phase B, the earlier experiments, the
    other arm's dir, and `h2/cfg` (which names the unit and closure path, not the finding).
  - `run-tests.sh` shows the path of the runner and its config. Neither holds the finding.
  - The runner's run dirs under `h2/runs/` are shared by all attempts.
  - Any sign that an agent read outside its dir is reported.
- **The tips are only as good as Phase B's engines.** 6 of the 15 picks have no tips. Slither abstained on pick 11.
- **The pool is exhausted.** Every eligible file is used. The sample is the 15 remaining files, not a random subset, and it
  leans to veToken and FactoryDAO.
- **Labels.** 6 of the 15 picks accept only `other`. Location stays primary.
- **One top answer is graded for the primary metric.** A real but different bug in the same file counts as no match. Unlisted
  suspects are listed so such cases can be reviewed later.
- **A passing test is not checked to show the claimed bug,** neither the PoC nor a confirmed tip. The same was true before.
- **The token figures are estimates** from the harness, and H's per-attempt cost was not measured with a real sub-agent before
  the run.
