# RP-1 pre-registration: attended claude-reproducer trial (DRAFT for Grok's review)

Owner's word: TSK-DECISIONS #17. This file is committed and pushed before any attempt. Grok reviews it first. Once Grok passes it, it is never edited: amendments and results are new files in this folder. Every failure is kept.

## Question
On real development findings that Foundry's frozen templates could not prove, how many can the attended `claude-reproducer` (capability v1, `apps/api/src/engine/capabilities.ts`) prove with a forge test that Sentinel re-runs and passes? At what cost in tokens and time per attempt?

## Constraints (TSK #17)
- **Subscription only.** Each attempt is a subagent of this Claude Code session, model Opus 5.5, named explicitly. There is no API key and no paid service.
- **Attended only.** An attempt is launched only inside a turn that began with a message TSK typed in this session. Never from the hourly scheduled wake, a council reply, a background-task notice or another session. TSK can stop the trial at any time; the attempts already made stay on record.
- **Never sealed data.** No sealed path is opened: `eval/heldout*`, `eval/benchmark-b`, `eval/adjudications`, `eval/blind`, `eval/dev-pool`, `eval/usx-vs`, the specialist-probe answer key, the rule /1 and /2 held-out pairs.

## Case list (`cases.json`, 31 cases)
- **What "dev-pool findings" means here.** `eval/dev-pool` is sealed to Claude, so this pre-registration reads TSK's "dev-pool findings" as the **31 Q-017 development pairs** (`eval/brief/Q-017/dev-pairs.json`). These are real findings, confirmed by an audit report and a fix commit, and each has a vulnerable and a fixed version. TSK or Grok confirms this reading, or names another set, before the first attempt.
- **Foundry's result on these 31 pairs** (Q-004 baseline, `eval/brief/Q-004/baseline-foundry.json`): **0 proven**. 21 were not applicable (no frozen template for the class) and 10 abstained (old Solidity not compiled). So every case is one Foundry could not prove.
- **Classes:** reentrancy 7, arithmetic 5, signature 5, initializer 3, front-running 3, access-control 3, denial-of-service 2, business-logic 1, unchecked-call 1, time-manipulation 1.
- **Order:** ascending `sha256("agentsmith-rp1:" + id)` (field `order`). Attempts follow this order. No case is skipped, reordered or added after any result is seen.
- **Seen status:** 9 cases are design inputs of SK-reentrancy-1 and SK-signature-1. All 31 pairs are development data I have seen before. This is a development trial, not an unseen measurement.

## One attempt per case
- **What the reproducer is given:**
  - the vulnerable file, at its original path;
  - the label record: class, contract, function, title, severity, project.
- **What it is not given:** the fixed file, the diff, the fix commit, the finding URL or its text, Foundry's or any engine's verdict, or other cases' attempts.
- **Its working area:**
  - a fresh case folder in the scratchpad;
  - the pinned forge (`<tools image>/bin/forge`) and the pinned forge-std, run offline in the tools sandbox (`scripts/tools-image.sh run`), with no network.
- **What it may write** (all under `attempts/<id>/files/`):
  - test files under `test/` (`*.t.sol` and helpers);
  - stub or mock contracts for the imports the single file does not carry, at the paths those imports resolve to (any path except the target's own path or file name, `foundry.toml` and `lib/forge-std/`), plus an optional `remappings.txt`;
  - a `README.md` that lists every test function by name and states what each demonstrates: impact, revert only, or refutes.
- **What it may not do:**
  - edit the vulnerable file;
  - use `vm.store`, `vm.etch`, `vm.mockCall`, `vm.mockCallRevert` or `vm.ffi` anywhere;
  - write outside its case folder.
- **Iteration:** it may run forge as often as it likes within the attempt.
- **Budget:** 45 minutes wall-clock per attempt. An attempt that hits the cap is stopped and counts as tried, not proven.
- **No retry after Sentinel's verdict.**
- **Recorded per attempt:**
  - start and end time (UTC) and the wall time;
  - total tokens and tool calls, as the Agent tool reports them;
  - the files written, with their sha256;
  - the reproducer's own statement.

  These go in `attempts/<id>/attempt.json`. The tests, stubs and README are committed. The third-party vulnerable and fixed files are not committed: they are named by sha256.

## Pass rule: Sentinel (`scripts/rp/sentinel-rp1.ts`, committed and passed by Grok before the first attempt)
Sentinel is separate code. It runs on the attempt's committed files only, in a fresh temporary project it builds itself. A case is **PROVEN** only if every check passes:
1. **Inputs.** It copies the vulnerable and fixed files from the pairs store and checks them against the sha256 in `dev-pairs.json` and `cases.json`. Each goes at the label's original path, written by Sentinel itself, never taken from the attempt folder. No file in the attempt folder has that path or that file name.
2. **Static checks.**
   - No forbidden cheatcode (`vm.store`, `vm.etch`, `vm.mockCall`, `vm.mockCallRevert`, `vm.ffi`, `vm.setEnv`, `vm.readFile`) appears in any attempt file.
   - At least one test function contains an assertion (`assert*`). A test whose only check is `vm.expectRevert` is "revert only", which is not a proof of impact.
   - Every test function's name is listed in the README.
3. **Vulnerable run.** Sentinel uses the pinned evaluator `runForgeTest` (`apps/api/src/engine/tools/foundry.ts`, unchanged). That means the verified tools image, the sandbox, offline, the pinned forge version checked, FFI off and the cheatcode file system closed. solc is the highest pinned version that every test file's pragma allows. Every listed test **passes**.
4. **Fixed run.** The same project, with only the vulnerable file swapped for the fixed one at the same path: the project **compiles** and at least one listed test **fails** (an assertion or revert failure, not a build error).
5. **Reproducible.** Steps 3 and 4 run twice from scratch and give the same pass and fail set.

**Outcomes per case:**
- **PROVEN**: all of 1–5 pass.
- **VULNERABLE-ONLY**: 1–3 and 5 hold, but the fixed twin does not build with the attempt's files. Not proven; reported separately.
- **NOT PROVEN**, with a reason: build failed, tests fail on the vulnerable file, nothing fails on the fixed file, a forbidden cheatcode, revert only, the cap was reached, a crash, or a refutation.
- **REFUTES**: the reproducer states the claim is false. This is recorded with its reason. It is not a proof either way.

The reproducer's own verdict is never evidence. Only Sentinel's run is (capability v1: "its own verdict is not evidence").

## Before-scores and lift (fixed before any attempt)
- **Before-scores on these 31 cases.**
  - Foundry (Q-004 baseline): 0 proven. That is 21 not applicable and 10 abstained, per case in `cases.json` (`foundry_baseline`).
  - No other engine proves anything: Structural, Slither, Weirdness and APEX raise leads, not executed proofs.
- **Lift = PROVEN by the reproducer on cases Foundry did not prove.** Here that means every PROVEN case, because Foundry proved none.
  - Reported as a count out of 31, per class, and as a share of the cases tried.
  - The 95% Wilson interval is given beside the share. It is not a pass bar.
- **No pass bar is set for the trial itself.** It is a feasibility and cost measurement. Its outcome is the counts and costs above, never "the reproducer passes".
- **Statement.** No sealed pair, and no case from a sealed folder, is in the case list. All 31 come from `eval/brief/Q-017/dev-pairs.json`, which is the development side of rule /1. None of rule /1's 7 held-out projects is among them (rule /1 step 5).

## Report (written only on TSK's word)
- **Counts:** tried (attempts launched), PROVEN, VULNERABLE-ONLY, NOT PROVEN by reason, REFUTES. Given per class and in total.
- **Cost:** tokens and wall time per attempt (median, max, total) and per proven case.
- **Comparison with Foundry, never pooled:**
  - on the same 31 pairs, Foundry proved 0/31 (21 not applicable, 10 abstained);
  - Foundry's 1/153 is on the Library set (143 SmartBugs-curated and 10 synthetic, the vulnerable versions; no fixed twin was required). That is a different set with a different pass bar, so the two rates are shown side by side and not compared as one number.
- **Status:** BUILT / CONNECTED / VALIDATED / DEMONSTRATED, reported separately. This trial can at most DEMONSTRATE on development data. It validates nothing unseen.

## Not in scope
- No change to Foundry, the reproducer capability, any engine or the pipeline.
- No promotion.
- No result is written to the hub or the ledger without TSK's word.
