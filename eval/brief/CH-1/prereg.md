# CH-1 pre-registration: attended claude-challenger trial (DRAFT for Grok's review)

Owner's word: TSK-DECISIONS #18, gap (2): "claude-challenger for false alarms, run over existing engine findings, measured by how many false alarms it removes and whether it wrongly kills any real bugs."

This file, `cases.json` and the generator `scripts/rp/cases-2.ts` are committed and pushed before any run. Grok reviews them first. The input builder and Sentinel (below) are separate deliveries, and each is reviewed by Grok before any run. Once passed, this file is never edited: amendments and results are new files. Every failure is kept. Nothing carries over from RP-1 or HU-1.

## Question
Given one engine finding and the code it points at, can the attended `claude-challenger` refute the false alarms without refuting real bugs? Two things are measured:
- how many false alarms it removes (**lift**);
- how many real findings it wrongly kills (**harm**).

## Constraints (TSK #17, #18)
- **Subscription only.** Each case is one subagent of this Claude Code session. There is no API key and no spend.
- **Model:** Opus 5.5, named explicitly. TSK named no model for the challenger; Opus 5.5 is the default.
- **Attended only.** A run starts only inside a turn begun by a message TSK typed. Never from a scheduled wake, a council reply, a task notice or another session. `runs/<case>/run.json` records `launch.tsk_message_utc` and `launch.from_scheduled_wake: false`, and Sentinel refuses a run without them.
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

**Truth** comes from the version:
- A finding on a **fixed** version (a dev pair's fix, or a mutation control's unmutated original) is a false alarm.
- A finding of the labelled class on the labelled **vulnerable** version is real. This is the Q-004 `detected` rule.

The truth is in `cases.json` and is never shown to the challenger.

**Order:** ascending `sha256("agentsmith-ch1:" + id)` (field `order`). No case is skipped, reordered or added after any result is seen.

## One run per case
**Input** (built by `scripts/rp/ch1-inputs.ts`, a separate delivery for Grok):
- the code file, with comments blanked to spaces (so line numbers hold; this removes SmartBugs `<yes> <report>` markers and fix comments), renamed `Target.sol`;
- the engine's name;
- the finding as the engine states it: class, contract, function, lines and message. It is re-derived by running that engine on the file with the pinned tools; the builder refuses if the re-run's outcome differs from the Q-004 cell.
- **Not given:** the version, the set, the entry id, the truth, the other twin, or any other engine's output.

**Output:** `runs/<case>/verdict.json`.
- `verdict` is one of `keep`, `refute` or `unsure`.
- `reason` is at most 600 characters.
- `cites` lists the line numbers in Target.sol that the reason rests on.

**Budget:** 10 minutes per case. A run past the cap counts as `keep`. There is no retry. Tokens, tool calls and wall time come from the Agent tool's usage.

## Sentinel (`scripts/rp/sentinel-ch1.ts`, a separate delivery; passed by Grok before any run)
Sentinel recomputes everything from the committed `verdict.json` files and `cases.json`, with its own code and no model:
1. **Attended.** Each run carries the launch fields.
2. **Valid.** The verdict file parses. A `refute` cites at least one line that exists in Target.sol and lies inside the finding's function or its lines. Its reason is non-empty. Otherwise the run counts as `keep`.
3. **Inputs.** The input files re-hash to the sha256 the builder recorded.
4. **The counts below**, compared with the results file. Any mismatch is a FAIL to investigate.

## Before-scores and lift (fixed before any run)
- **Before** (every finding kept):
  - the sample: 37 false alarms in 74 findings, a precision of 50% by construction;
  - the full Q-004 pools: Structural 207/214 = 96.7%, Slither 199/255 = 78.0%, APEX 25/35 = 71.4%.
- **Lift (false alarms removed)** = refuted false alarms / 37. It is reported per engine and per set, with the 95% Wilson interval.
- **Harm (real bugs wrongly killed)** = refuted real findings / 37. It is reported per engine and per set, with the Wilson interval, and **every such case is listed by id**.
- **After-precision** on the sample = real kept / all kept. It is also projected onto each engine's full pool, using that engine's sample refute rates. The projection is labelled an estimate, not a measurement.
- **`unsure`** counts as keep. It is reported separately.
- **No pass bar.** It is a feasibility and cost measurement. A challenger that kills even one real finding is reported with that case first.

## Report (written only on TSK's word)
- **Summary line:** "Development and practice data, findings of known truth; the code is public and probably in training data. Not a measurement on unseen code."
- **Counts:** tried, valid; keep / refute / unsure, by truth, engine and set; lift and harm with intervals; the killed-real list.
- **Cost:** tokens and wall time per case (median, max, total).
- **Status:** BUILT / CONNECTED / VALIDATED / DEMONSTRATED, reported separately. This trial can at most DEMONSTRATE on development data.

## Not in scope
- No change to any engine, the pipeline or the challenger capability.
- No promotion.
- No result is written to the hub or the ledger without TSK's word.
