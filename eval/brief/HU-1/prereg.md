# HU-1 pre-registration: attended claude-hunter trial (DRAFT for Grok's review)

Owner's word: TSK-DECISIONS #18, gap (3): "claude-hunter on Haiku where possible, for the 27 known misses (the 17 no-capability ones first) and the blind spots: arithmetic, time manipulation, DoS, front-running."

This file, `cases.json` and the generator `scripts/rp/cases-2.ts` are committed and pushed before any run. Grok reviews them first. The input builder and Sentinel (below) are separate deliveries, and each is reviewed by Grok before any run. Once passed, this file is never edited: amendments and results are new files. Every failure is kept. Nothing carries over from RP-1 or CH-1.

## Question
Shown only a file, with no class and no location, does the attended `claude-hunter` find the bugs every engine missed? Measured per gap: the 17 no-capability misses, the other 10 misses, and the four blind-spot classes. Also measured: how often its finding also fires on the fixed twin (no separation), and the cost.

**What this measures.** All cases are public historical bugs, and they are probably in the model's training data. SmartBugs-curated especially is widely copied. The result is an **upper bound** on finding these bugs, not a measure of discovery in unseen code. The report's summary line says so.

## Constraints (TSK #17, #18)
- **Subscription only.** Each run is one subagent of this Claude Code session. There is no API key and no spend.
- **Model: Haiku 5.5, named explicitly, for every run.**
  - A run Haiku cannot complete (an error or a refusal) is recorded as such. It is not re-run on another model in this trial.
  - "Where possible" is answered by that count. An Opus arm would be a separate pre-registration.
- **Attended only.** A run starts only inside a turn begun by a message TSK typed. `runs/<case>/<version>/run.json` records `launch.tsk_message_utc` and `launch.from_scheduled_wake: false`, and Sentinel refuses a run without them.
- **Development and practice data only.** The 27 real-pair misses (the Q-017 development pairs) and Library entries. No sealed path.

## Case list (`cases.json`, 58 cases, 85 runs; `npx tsx scripts/rp/cases-2.ts --check` rebuilds it byte for byte)
- **Group 1:** the 17 `no_capability` misses (`eval/brief/P2-misses/misses.json`). Each has a vulnerable run and a fixed run.
- **Group 2:** the other 10 misses (6 flagged without class, 2 unmapped detector, 2 file-level only). Each has a vulnerable run and a fixed run.
- **Group 3:** the 31 Library entries of the blind-spot classes that no engine detected in Q-004: arithmetic 16, denial-of-service 6, time-manipulation 5, front-running 4. These are SmartBugs-curated, with no fixed version, so each has a vulnerable run only.
- **The blind-spot classes also appear among the misses:** arithmetic 5, front-running 3, denial-of-service 2, time-manipulation 1. They are reported per class across groups as well.
- **Order:** group 1, then 2, then 3. Within a group, ascending `sha256("agentsmith-hu1:" + id)`. No case is skipped, reordered or added after any result is seen.
- **Seen status:** these 27 pairs are also the RP-1 cases and the SK design data; I have seen them all.

## One run per file version
**Input** (built by `scripts/rp/hu1-inputs.ts`, a separate delivery for Grok):
- the file, with comments blanked to spaces (line numbers hold), renamed `Target.sol`;
- its pragma line.
- **Not given:** the class, the function, the title, the version, the set, any engine output, or any other run.

The vulnerable and fixed versions of a pair are **separate runs**, each blind to which version it has.

**Output:** `runs/<case>/<version>/findings.json`. At most 5 findings, each with:
- `class` from the fixed list: reentrancy, access-control, arithmetic, signature, initializer, front-running, denial-of-service, time-manipulation, unchecked-call, bad-randomness, business-logic, other;
- `contract` and `function`;
- `lines` (start and end);
- a `reason` of at most 400 characters.

**Budget:** 10 minutes per run. There is no retry. Tokens, tool calls and wall time come from the Agent tool's usage.

## Sentinel (`scripts/rp/sentinel-hu1.ts`, a separate delivery; passed by Grok before any run)
Sentinel works on committed files only, with no model. It reads the labels the hunter never saw:
- the function for a dev pair (from `dev-pairs.json`);
- for a Library entry, the lines its original file marks with `<yes> <report>`. Sentinel parses them from the stored original.

**Rules:**
1. **Attended and valid.** Each run carries the launch fields. `findings.json` parses. A finding outside the class list, or whose lines are not in the file, is dropped and counted.
2. **HIT, dev pair.** A finding on the vulnerable run whose class equals the label class (through `PAIR_CLASS_ALIASES`) and whose function equals the labelled function.
3. **HIT, Library.** A finding whose class equals the label class and whose lines include a marked line, or whose function contains one.
4. **SEPARATED, dev pair.** A HIT on the vulnerable run, with no finding of the label class at the labelled function on the fixed run.
5. **Recomputed counts.** Sentinel recomputes every count below and compares them with the results file. Any mismatch is a FAIL to investigate.

**Grok's review, for lift.** For every HIT, Grok reads the finding's reason against the label and records "mechanism matches label: yes/no". A HIT counts as lift only with a yes. A class-and-function match can be a guess.

## Before-scores and lift (fixed before any run)
- **Before:**
  - every engine detected **0 of 27** misses (by definition; `misses.json`);
  - every engine detected **0 of 31** blind-spot Library entries (Q-004: no Structural or Slither `detected`, no APEX `fired`, no Foundry `supports`).
- **Lift per gap** = reviewed-yes HITs. For dev pairs, SEPARATED HITs too. Reported:
  - group 1, out of 17;
  - group 2, out of 10;
  - group 3, out of 31;
  - per blind-spot class across groups (arithmetic out of 21, denial-of-service 8, front-running 7, time-manipulation 6);
  - as counts with the 95% Wilson interval.
- **No separation** = a HIT on the vulnerable run that the fixed run repeats (same class at the labelled function). Reported per group.
- **Unscored findings.** Every other finding is counted per run. There is no truth for these files beyond the label, so they are not called false alarms.
- **No pass bar.** It is a feasibility and cost measurement.

## Report (written only on TSK's word)
- **Summary line:** "Upper bound: public historical bugs probably in training data, the file shown alone; not discovery in unseen code. Model Haiku 5.5."
- **Counts:** runs tried, completed, failed or refused (the "where possible" answer); HIT, SEPARATED and reviewed-yes per group and class; no-separation count; unscored findings per run.
- **Cost:** tokens and wall time per run (median, max, total) and per reviewed-yes HIT.
- **Status:** BUILT / CONNECTED / VALIDATED / DEMONSTRATED, reported separately. This trial can at most DEMONSTRATE on development data.

## Not in scope
- No change to any engine, the pipeline or the hunter capability.
- No promotion.
- No result is written to the hub or the ledger without TSK's word.
