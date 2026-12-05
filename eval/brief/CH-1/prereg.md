# CH-1 pre-registration: attended claude-challenger trial (DRAFT revision 2 for Grok's review)

Owner's word: TSK-DECISIONS #18, gap (2): "claude-challenger for false alarms, run over existing engine findings, measured by how many false alarms it removes and whether it wrongly kills any real bugs."

**Revision 2** carries Grok's required edits C1–C5 and the "Both" note (council b06, #14). It is still a draft: no run exists and none starts before Grok passes this file, the input builder and the Sentinel. Revision 1 is in git history.

This file, `cases.json`, the generator `scripts/rp/cases-2.ts`, the input builder, the Sentinel, the leak-token list and the prompt template are committed and pushed before any run. Once passed, this file is never edited: amendments and results are new files. Every failure is kept. Nothing carries over from RP-1 or HU-1.

## Question
Given one engine finding and the code it points at, can the attended `claude-challenger` refute the false alarms without refuting real bugs? Two things are measured, always together (C2):
- how many false alarms it removes (**lift**);
- how many real findings it wrongly kills (**harm**).

## Constraints (TSK #17, #18, #20)
- **Subscription only.** Each case is one subagent of this Claude Code session. There is no API key and no spend.
- **Model:** Opus 5.5, named explicitly. TSK named no model for the challenger; Opus 5.5 is the default. `run.json` records the model id the Agent tool reports, and Sentinel FAILs a run whose model is not Opus 5.5.
- **Attended only.** A run starts only inside a turn begun by a message TSK typed. Never from a scheduled wake, a council reply, a task notice or another session. `runs/<NNN>/run.json` records `launch.tsk_message_utc` and `launch.from_scheduled_wake: false`, and Sentinel FAILs a run without them.
- **Grok's PASS governs runs** (TSK #20); runs stay attended-only (TSK #17, #18).
- **Development and practice data only.** The Q-004 Phase 1 cells: the 31 dev pairs, the 132 N-13 mutation controls and the Library (SmartBugs-curated and synthetic). No sealed path.

## Case list (`cases.json`, 74 cases; `npx tsx scripts/rp/cases-2.ts --check` rebuilds it byte for byte)
**Finding engines:** Structural (`detected` / `false-alarm`), Slither (the same) and APEX (`fired`). Weirdness flags are anomaly signals and Foundry verdicts are executed runs, so neither is a finding here.

**Pools in Q-004:**

| Engine | False alarms (a finding on a version with no bug) | Real findings (on the labelled vulnerable version) |
|---|---|---|
| Structural | 7 | 207 |
| Slither | 56 | 199 |
| APEX | 10 | 25 |
| **Total** | **73** | **431** |

**Chosen:**
- **37 false alarms.** Every Structural and APEX one, plus the first 20 Slither ones by `sha256("agentsmith-ch1:" + id)`.
- **37 real findings.** The same number per engine (Structural 7, Slither 20, APEX 10). The dev-pair detections come first (Structural's 6), then the rest by the same rank.
- **By set:**
  - dev pairs: 4 false alarms, 6 real;
  - mutation controls: 29 false alarms, 19 real;
  - Library: 4 false alarms, 12 real.

**Revision 2 change to `cases.json`:** a mutation control's `class` now comes from `eval/brief/N-13/controls.json` (revision 1 left it `null`). The truth stratum (C1) needs the label class. The selection, the order and every other field are unchanged (checked: same 74 ids, same `order`). `cases.json` sha256 is now `a9bff38b…`.

**Truth by version (file level):**
- A finding on a **fixed** version is a false alarm: a dev pair's fix, a synthetic twin's fixed file, or a mutation control's **mutant**. (Revision 1 said "a mutation control's unmutated original". That was wrong: in N-13 the mutant is the fixed version and the original SmartBugs file is the vulnerable one.)
- A finding of the labelled class on the labelled **vulnerable** version is real. This is the Q-004 `detected` rule. For APEX, `fired` carries no class, so any APEX violation on the vulnerable version counts as a finding.

The truth is in `cases.json` and is never shown to the challenger.

### C1: truth is file-level, so a location stratum
Q-004 cells carry no location: "real" means the labelled class was found somewhere in the vulnerable file, not at the bug. A challenger that correctly refutes a mislocated "real" finding would be scored as harm. Likewise, a fixed-version finding elsewhere in the file can be a different real bug.

So the builder records the shown finding's location, and **truth is clean only when the finding overlaps the label**:
- the finding's function is a labelled function, or one of its lines is a labelled line;
- for a false alarm, the same test on the fixed twin, at the labelled function.

The label location per set:
- **Dev pair:** the labelled function(s) from `dev-pairs.json`. The pair's line range spans several functions, so it is not used.
- **SmartBugs (Library):** the vulnerabilities.json lines and the functions enclosing them (`eval/brief/N-11/labels.json`).
- **Synthetic twin:** the lines that differ between the two versions, and the functions enclosing them.
- **Mutation control:**
  - vulnerable version: the source entry's N-11 label;
  - fixed version: the same labelled functions, and only the changed lines inside them. A guard mutation also touches unlabelled functions, and those do not count.

A case with no overlap, or no location label, is in the **truth uncertain** stratum. It is reported on its own, never in lift, harm or J.

As built (inputs manifest `972fae02…`):
- **61 clean:** 32 false alarms and 29 real.
- **13 uncertain:** 5 false alarms and 8 real.
  - By engine: APEX 8, Structural 4, Slither 1.

**The finding shown.** The candidates are:
- Structural and Slither: the engine's findings of the label class (through `ENGINE_CLASSES`);
- APEX: every APEX violation.

A candidate overlapping the label comes first. Ties go by first line, contract, function and message. The first candidate is shown.

**Order:** ascending `sha256("agentsmith-ch1:" + id)` (field `order`). No case is skipped, reordered or added after any result is seen.

## Input builder (`scripts/rp/ch1-inputs.ts`; C1, C3, C4)
For each case it writes `eval/brief/CH-1/inputs/<NNN>/`:
- `Target.sol`: the file, with comments blanked to spaces so line numbers hold. This removes the SmartBugs `<yes> <report>` markers, fix comments and the Library canary.
- `finding.json`: the engine's name and the finding as the engine states it (class, contract, function, lines, message). The engine's file path in the message is replaced by `Target.sol`, and renamed contracts are renamed in it too.
- `build.json`: the builder's own record, never given to the challenger. It holds the truth, the Q-004 outcome, the re-run outcome, the lock, the source sha256, the label, the overlap and stratum, the leak hits and the rename.
- `inputs/manifest.json`: the sha256 of every file. It also records the builder, core, leak-list and cases.json hashes, the lock and the engine code fingerprints.

**C3, lock.** Q-004 ran on tools lock `8a110933…`, not the active `f567d6ef…`.
- **The re-derivation uses the Q-004 lock's tools.** The `8a11…` image cannot be relocated: the lock fixes `image_root`, and the kept copy's virtualenv runs the active image's Python.
- So the builder works in three steps:
  1. it verifies the active image against its own lock;
  2. it checks that every artifact of the Q-004 lock (read from git `291b5ba`) is byte-identical in the active lock, including the Python packages and the image root (the active lock only adds 17 solc versions);
  3. it restricts the image to the Q-004 lock's six solc versions.

  Slither's per-file solc selection is then the one Q-004 made.
- **Engine code.** The Structural/Slither fingerprint is now `5c9f0f22…`, against Q-004's `8fe2cdd0…`. The only file that differs is `apps/api/src/engine/tools/tools-image.ts`, which adds `toolsImageId`, a function the runners never call. With the Q-004 version of that one file, the fingerprint recomputes to exactly `8fe2cdd0…`. The APEX fingerprint is unchanged (`6af2d4f7…`).
- **A re-run whose outcome differs from the Q-004 cell is refused.** So is a source whose sha256 differs, or an engine that fails on the file. A refused case is recorded in `build.json` and is **never replaced**.
- An engine that cannot start here at all (`tool_unavailable` and similar) aborts the build with nothing written. That is the environment's failure, not a refusal.
- **As built: 74 of 74 re-derived, 0 refused.**

**C4, label leaks besides comments.** The builder scans identifiers and string literals against the committed list `scripts/rp/leak-tokens.json` (sha256 `eebe1002…`), with the matching rule written in that file:
- Words are split by case and separators. A token matches as a word prefix, or, for tokens of six letters or more, as a substring of the joined words.
- Members of block, msg, tx and abi are not scanned, nor are keywords. Standard-library names (SafeMath, nonReentrant, …) are allowed.
- An identifier starting with `__mut` is a marker hit. The N-13 generator names its inserted variables that way, which marks the fixed version.

Each case gets a leak flag. **Where safe,** the builder renames:
- the top-level contract, interface and library names with a hit, to `Contract<n>`, `Interface<n>` and `Library<n>`;
- every `__mut…` identifier, to `_k<n>`.

"Safe" means the file has no import, no such name occurs in a string literal, and the renamed file compiles with the pinned solc that compiles the blanked original. If not, the original names stay and the flag stands. As built:
- 27 of 74 files had a hit;
- 21 were renamed;
- **7 stay flagged** (4 false alarms, 3 real):
  - 6 dev-pair files whose own code names carry `random`, `timestamp` or `reentran` (a randomizer contract, start and end timestamps, a `Reentrancy` error). These are not top-level contract names, and dev-pair files import others, so they are never renamed.
  - 1 mutation control whose function names carry `overflow` or `underflow`. Only top-level names are renamed.

Results are reported split flagged and unflagged.

## One run per case
**Input:** the prompt (C5).

**Not given:** the version, the set, the entry id, the truth, the other twin, the label, `build.json`, or any other engine's output.

**C5, the prompt.** There is one fixed template, `scripts/rp/templates/ch1-challenger.md`, sha256 `b80d11a63bbd141f0cfaf9bb38cef771e30a7f938b6ba54c5d7a59d9b93e60b3`.
- The per-case prompt is that template with `{{ENGINE}}`, `{{FINDING}}` and `{{TARGET}}` (Target.sol with line numbers) filled from the input files by `scripts/rp/prompt.ts`, and nothing else.
- The renderer refuses an unresolved placeholder or an unused value.
- I have seen every case, so there is no hand-written per-case text.
- `run.json` records `template_sha256` and `prompt_sha256`. Sentinel re-renders the prompt from the committed files and FAILs on any difference.

**Output:** `runs/<NNN>/verdict.json`, written from the challenger's reply.
- `verdict` is one of `keep`, `refute` or `unsure`.
- `reason` is at most 600 characters.
- `cites` lists the line numbers in Target.sol that the reason rests on.

`runs/<NNN>/run.json` holds:
- `case` and `model`;
- `launch`;
- `template_sha256` and `prompt_sha256`;
- `status` (`completed`, `error` or `timeout`);
- `usage` (`tokens`, `tool_calls` and `wall_ms`, all from the Agent tool's usage).

**Budget:** 10 minutes per case. A run past the cap, or one that errors, counts as `keep`. There is no retry.

## Sentinel (`scripts/rp/sentinel-ch1.ts`; passed by Grok before any run)
Sentinel recomputes everything from the committed files with its own code and no model. It does five things:
1. **FAIL checks.**
   - An input file does not re-hash to the manifest.
   - The template differs from the pinned sha.
   - A run lacks the launch fields, or carries another template sha, a prompt sha that the template plus the inputs do not reproduce, or a model other than Opus 5.5.
   - A run exists for a refused case.
2. **Valid.**
   - The verdict file parses.
   - A `refute` has a non-empty reason of at most 600 characters, and cites at least one line that exists in Target.sol and lies inside the finding's function or among its lines.
   - Otherwise the run counts as `keep`, listed with the reason. This is a validity floor, not a quality score; the truth is known.
3. **Strata.** Clean versus truth uncertain (C1), from `build.json`. Builder refusals are counted and never replaced.
4. **Counts.** It recomputes every count below.
5. **Comparison.** It compares those counts with `results.json`'s `counts`. Any mismatch is a FAIL.

## Measures (fixed before any run; on the clean stratum)
**Headline (C2): the full 2×2,** truth (false alarm / real) × verdict (refute / not refute), with:
- **lift** = refuted false alarms / false alarms;
- **harm** = refuted real / real;
- **net = lift − harm (Youden J)** with its 95% Newcombe (hybrid score) interval. J = 0 is both the refute-all and the keep-all baseline: refute-all scores lift 1 and harm 1.
- **after-precision** (real kept / all kept) and **kept-real recall** (real kept / real), always reported together and never lift alone;
- the **before-precision** of the sample: 50% by construction over all 74 cases, and as it falls in the clean stratum.

Every proportion carries its 95% Wilson interval. The same summary is reported:
- per engine;
- per set;
- flagged and unflagged (C4);
- for the truth-uncertain stratum, separately (C1).

**Killed real.** Every refuted real finding is listed by id, clean and uncertain separately. A challenger that kills even one real finding is reported with that case first.

**`unsure`** counts as keep and is reported separately by truth.

**Pool projection (C2).** For each engine, its full Q-004 pool is projected with that engine's clean-sample lift and harm:
- false alarms kept;
- real kept;
- **real findings lost** (pool real × harm);
- precision before and after.

It is labelled an estimate, not a measurement. Structural's pool is 96.7% real, so harm dominates there: the projection shows the real findings lost, not only precision.

**Before, in the full Q-004 pools:** Structural 207/214 = 96.7%, Slither 199/255 = 78.0%, APEX 25/35 = 71.4%.

**No pass bar.** It is a feasibility and cost measurement.

## Report (to Grok when complete; Grok relays it to TSK)
- **Summary line:** "Development and practice data, findings of known truth; the code is public and probably in training data. Not a measurement on unseen code. The sample is 50% false alarms by construction; sample rates are not deployment rates."
- **Counts:**
  - tried and valid;
  - keep, refute and unsure, by truth, stratum, engine, set and leak flag;
  - the 2×2 with J, lift, harm, after-precision and kept-real recall, with intervals;
  - the killed-real list;
  - the pool projection;
  - the builder's refusals (0 as built).
- **Cost:** tokens and wall time per case (median, max, total).
- **Status:** BUILT / CONNECTED / VALIDATED / DEMONSTRATED, reported separately. This trial can at most DEMONSTRATE on development data.

## Not in scope
- No change to any engine, the pipeline or the challenger capability.
- No promotion.
- Hub or ledger writes follow the normal Grok-passed deploy path.
