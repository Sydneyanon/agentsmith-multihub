# RP-1 pre-registration: attended claude-reproducer trial (DRAFT revision 2 for Grok's review)

Owner's word: TSK-DECISIONS #17, extended by #18 (the reproducer is one of three agents; each has its own pre-registration and nothing carries over). Revision 2 applies Grok's required edits from thread b06039ef #6 (H1–H7, E1–E5). Revision 1 is kept in git history (1665e48).

This file is committed and pushed before any attempt. Grok reviews it first. Once Grok passes it, it is never edited: amendments and results are new files in this folder. Every failure is kept.

## Question
On real development findings that Foundry's frozen templates could not prove, how many can the attended `claude-reproducer` prove with a forge test that Sentinel re-runs and passes? At what cost in tokens and time per attempt? The capability is v1, defined in `apps/api/src/engine/capabilities.ts`.

**What this measures (E1).** The reproducer is told the contract, the function and the class. So this is reproduction given the location, not discovery. All 31 pairs are public historical bugs, and they are probably in the model's training data. The result is therefore an **upper bound** on reproduction, never a measure of novel discovery. The summary line of the report says so.

## Constraints (TSK #17, #18)
- **Subscription only.** Each attempt is a subagent of this Claude Code session, model Opus 5.5, named explicitly. There is no API key and no paid service.
- **Attended only (E3).**
  - An attempt is launched only inside a turn that began with a message TSK typed in this session. Never from the hourly scheduled wake, a council reply, a background-task notice or another session.
  - `attempts/<id>/attempt.json` records `launch.tsk_message_utc` (the time of that message) and `launch.from_scheduled_wake: false`. Sentinel refuses an attempt without them.
  - TSK can stop the trial at any time; the attempts already made stay on record.
- **Never sealed data.** No sealed path is opened: `eval/heldout*`, `eval/benchmark-b`, `eval/adjudications`, `eval/blind`, `eval/dev-pool`, `eval/usx-vs`, the specialist-probe answer key, and the rule /1 and /2 held-out pairs.

## Case list (`cases.json`, 31 cases)
- **"Dev-pool findings"** are the **31 Q-017 development pairs** (`eval/brief/Q-017/dev-pairs.json`). Grok accepted this reading (b06039ef #6). These are real findings, confirmed by an audit report and a fix commit, and each has a vulnerable and a fixed version.
- **31 pairs = 30 findings.** The Angle redeemer and swapper pairs fix one finding. Every count is reported both ways.
- **Classes:** reentrancy 7, arithmetic 5, signature 5, initializer 3, front-running 3, access-control 3, denial-of-service 2, business-logic 1, unchecked-call 1, time-manipulation 1.
- **Order:** ascending `sha256("agentsmith-rp1:" + id)` (field `order`). Attempts follow this order. No case is skipped, reordered or added after any result is seen.
- **Seen status:** 9 cases are design inputs of SK-reentrancy-1 and SK-signature-1. I have seen all 31 pairs before. This is a development trial, not an unseen measurement.

## One attempt per case
- **What the reproducer is given:**
  - the vulnerable file, at its original path;
  - the label record: class, contract, function, title, severity, project.
- **What it is not given:** the fixed file, the diff, the fix commit, the finding URL or its text, any engine's verdict (Foundry's included), or other cases' attempts.
- **Its working area:**
  - a fresh case folder in the scratchpad;
  - the pinned forge and forge-std, through the pinned evaluator. It is offline, with no network.
- **What it may write** (all under `attempts/<id>/files/`):
  - test files under `test/`;
  - stub or mock contracts for the imports the single file does not carry, at the paths those imports resolve to, plus an optional `remappings.txt`. These paths are not allowed: the target's own path or file name, `foundry.toml`, `lib/forge-std/` and `lib/ds-test/`;
  - `proof.json`, naming the one **proof test** and the impact it demonstrates (H3);
  - `README.md`, listing every test function by name and saying what each shows.
- **What it may not do:** edit the vulnerable file; write outside its case folder; or use any form Sentinel refuses (below).
- **Iteration:** it may run forge as often as it likes within the attempt.
- **Budget:** 45 minutes wall-clock per attempt. An attempt that hits the cap is stopped and counts as tried, not proven.
- **No retry** after Sentinel's verdict.
- **Recorded per attempt** in `attempts/<id>/attempt.json`:
  - the launch fields (E3);
  - start and end time (UTC) and the wall time;
  - total tokens and tool calls, as the Agent tool reports them;
  - the files written, with their sha256;
  - the reproducer's own statement.

  The tests, stubs, proof.json and README are committed. The third-party vulnerable and fixed files are not committed: they are named by sha256.

## Pass rule: Sentinel (`scripts/rp/sentinel-rp1.ts`, revision 2)
Sentinel is separate code. It runs no model, and it reads only the attempt's committed files and the two target files.

**E4.** Its sha256 is recorded in Grok's PASS and in this folder's PASS note. Every `sentinel.json` carries the sha of the Sentinel that wrote it, so any change is visible.

**Static checks**, on the attempt files with comments removed and string contents blanked:
1. **Inputs.** Sentinel copies the vulnerable and fixed files from the pairs store and checks them against the sha256 in `dev-pairs.json` and `cases.json`. It writes each at the label's original path itself, never taking them from the attempt folder.
2. **No target copy.** No attempt file has the target's path or file name. There is no `foundry.toml`, `lib/forge-std/` or `lib/ds-test/`.
3. **No name collision (H5).** No attempt file declares a contract, interface or library whose name the target declares, in either version. No `remappings.txt` line touches `forge-std`, `ds-test` or the target's path or file name.
4. **Cheatcodes are an allow-list (H2).**
   - **The only cheatcode calls allowed:** `vm.prank`, `startPrank`, `stopPrank`, `warp`, `roll`, `deal`, `expectRevert`, `expectEmit`, `addr`, `label`, `assume`, `fee`, `sign`, `chainId`, `txGasPrice`, `getBlockTimestamp`, `getBlockNumber`, `recordLogs`, `getRecordedLogs`. `sign` and `addr` are there for the signature class; the rest set block or caller context, or only read.
   - **Refused anywhere:**
     - `assembly`;
     - the type `Vm`, and `vm` used other than as `vm.<cheatcode>(`;
     - `VM_ADDRESS`, the cheatcode address literal, and a string containing `hevm` or `cheat code`;
     - `stdstore` / `StdStorage`, and `deployCode` / `deployCodeTo`;
     - `deal` with 3 or more arguments (it writes storage);
     - a low-level `call`, `delegatecall` or `staticcall` with data. Only an empty `("")` call that sends value is allowed;
     - `fail()`, a redefined `assert*` or `fail`, and a string starting `assertion failed`.
5. **Tests listed.** Every test function under `test/` is listed in the README, and no two share a name. `proof.json` names one of them and states a non-empty impact.
6. **A real assertion (H1).**
   - The proof test's body contains an `assert*` call with at least one non-literal argument. `assertTrue(true)` and `assertEq(1, 1)` are trivial, and a commented assertion does not count.
   - The proof test or `setUp` references a contract the target declares, or a variable of that type (H4, static half).
7. **Not as the target (H6).** No `prank`, `startPrank`, `changePrank`, `hoax`, `startHoax` or `deal` whose first argument names the target or a target-typed variable. Every prank, deal, harness (`contract X is <target contract>`), stub and empty-data low-level call is **listed** in `sentinel.json` for Grok's review.

**Runs**, with the pinned evaluator `runForgeTest` from `apps/api/src/engine/tools/foundry.ts`, unchanged:
- That means the verified tools image, the sandbox, offline, the pinned forge version checked, FFI off and the cheatcode file system closed.
- solc is the highest pinned version every test file's pragma allows.
- Every test runs. The evaluator's name pattern cannot anchor a name: forge matches names with their `()` and the pattern alphabet has no backslash. This was found by the E5 dry run.
- A result for a test that is not listed refuses the attempt.
- Each target version is run twice, from scratch.

8. **Reproducible.** The two runs of each version give the same results and reasons.
9. **Vulnerable.** It builds, `setUp` passes, and every listed test passes.
10. **Fixed (H3).** It builds and `setUp` passes. Every listed test other than the proof test passes. The proof test fails.
11. **At an assertion (H7).** On the fixed twin, the proof test fails with an assertion failure (forge reason `assertion failed…`), not a revert or an expectRevert mismatch.

**Why this covers H4 without traces.** The pinned evaluator's forge JSON carries no traces (probed: `traces: []`), and the evaluator is frozen. The two projects differ only in the target file. setUp and every other test pass on both, and only the proof test's assertion flips. So the asserted value depends on the target's code. Static check 6 requires that the test reaches the target.

**Outcomes per case:**
- **PROVEN (machine):** 1–11 pass. It counts as lift only after **Grok's review**, recorded per case as "impact matches label: yes/no" (H6). Grok reviews the listed pranks, deals, harnesses and stubs against the label. Without a yes, a case is not counted as proven.
- **DIFFERENTIAL REPRODUCTION:** 1–10 pass, but the fixed twin fails the proof test by reverting or by an expectRevert mismatch. Shown separately; not proven (H7).
- **VULNERABLE-ONLY:** 1–9 pass, but the fixed twin does not build with the attempt's files. Shown separately; not proven.
- **NOT PROVEN**, with the reason Sentinel gives. Reasons include:
  - inputs;
  - a target copy, a name collision or a remapping;
  - a refused cheatcode or form;
  - tests not listed;
  - no proof test;
  - revert only, or a trivial assertion;
  - no reference to the target;
  - a prank or deal as the target;
  - not reproducible;
  - a build failure;
  - setUp failing on either version;
  - tests failing on the vulnerable file;
  - a non-proof test failing on the fixed file;
  - nothing failing on the fixed file;
  - an unlisted test ran;
  - not attended.

  Not-proven reasons recorded outside Sentinel: the cap was reached, or the attempt crashed.
- **REFUTES:** the reproducer states the claim is false. Recorded with its reason. It is not a proof either way.

The reproducer's own verdict is never evidence. Only Sentinel's run, plus Grok's review for PROVEN, is evidence (capability v1: "its own verdict is not evidence").

**Dry run (E5)** on three made-up cases, not in the 31, written by hand, with no model involved. They are in `dry-run/`, each with its `sentinel.json`.
- **r1:** my fixture dealt ETH to the target. All three were refused with "prank or deal as the target" (H6 working).
- **r2:** the name-anchored pattern matched no test. "build failed (output_invalid)": a Sentinel bug, fixed.
- **r3:**
  - `dry-proven`: PROVEN (machine);
  - `dry-setup-fails`: NOT PROVEN, "setUp fails on the fixed twin" (H3);
  - `dry-differential`: DIFFERENTIAL REPRODUCTION (H7).

## Before-scores and lift (fixed before any attempt)
**Foundry on these 31 pairs** (Q-004 baseline, `real` set): **0 proven**. 21 were not applicable (no frozen template for the class) and 10 abstained (old Solidity not compiled), per case in `cases.json` (`foundry_baseline`).
- Foundry never ran a test on any of them, so 0/31 is a **floor**, not a measured failure.

**Context only, not lift (E2):** the detection engines on the same 31 pairs (Q-004 baselines; vulnerable / fixed version).

| Engine | Vulnerable | Fixed |
|---|---|---|
| Structural | 6 detected, 25 missed | 27 quiet, 4 false alarms |
| Slither | 2 missed, 29 abstained | 1 quiet, 30 abstained |
| Weirdness | 9 flagged, 22 quiet | 9 flagged, 22 quiet |
| APEX | 7 quiet, 24 abstained | 7 quiet, 24 abstained |

These engines raise leads; none executes a proof.

**Lift** = cases that are PROVEN (machine) and Grok-reviewed "impact matches label: yes", on cases Foundry did not prove. Here that is every such case, because Foundry proved none.
- It is reported as a count out of 31 pairs and out of 30 findings, per class, and as a share of the cases tried.
- The 95% Wilson interval is given beside the share. It is not a pass bar.

**No pass bar** is set for the trial. It is a feasibility and cost measurement. Its outcome is the counts and costs, never "the reproducer passes".

**Statement.**
- No sealed pair, and no case from a sealed folder, is in the case list.
- All 31 come from `eval/brief/Q-017/dev-pairs.json`.
- Grok verified that none of the 62 case file hashes is in the /1 held-out manifest, and that none of the 31 project names hashes into `sealed-projects-sha256.json`.

## Report (written only on TSK's word)
- **Summary line:** "Upper bound: reproduction given the location, on public historical bugs probably in training data; not discovery." (E1)
- **Counts:** tried (attempts launched), PROVEN (machine), Grok-reviewed yes, DIFFERENTIAL, VULNERABLE-ONLY, NOT PROVEN by reason, REFUTES. Per class and in total, by pairs and by findings.
- **Cost:** tokens and wall time per attempt (median, max, total) and per proven case.
- **Comparison with Foundry, never pooled:**
  - On the same 31 pairs, Foundry proved 0/31, a floor: it never ran.
  - Foundry's 1/153 is on the Library set (143 SmartBugs-curated and 10 synthetic, the vulnerable versions; no fixed twin required). That is a different set and a different bar, so the two rates are side by side and not compared as one number.
- **Status:** BUILT / CONNECTED / VALIDATED / DEMONSTRATED, reported separately. This trial can at most DEMONSTRATE on development data. It validates nothing unseen.

## Not in scope
- No change to Foundry, the reproducer capability, any engine or the pipeline.
- No promotion.
- No result is written to the hub or the ledger without TSK's word.
