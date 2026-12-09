# Judge exam: preregistration (written 9 Dec 2026, before any model has answered any item)

Fixed here, before any scoring: the exam, the metric, the pass rule, the sample size and what a result may and may not
change. `PREREG-HASHES.json` holds the sha256 of `exam.jsonl`, `key.jsonl`, `split.json`, `EXAM-ADAPTER.md`,
`build_exam.py`, `run_exam.py` and this file; `tests/test_judge_exam.py` fails if any of them changes. Changing any of
them makes a new exam version (new folder); results under this version keep this version's rule.

## Question
Does a candidate gate-judge prompt reject fewer truly valid findings than the current one, without accepting more
rejected ones, on the same items, with the same two judge models?

## Items and split
`exam.jsonl` / `key.jsonl` as built on 9 Dec 2026 (829 items). Decisions use the **test split only: 392 items (229 valid,
163 rejected) from 88 contests.** The dev split (437 items) may be read, run and used to write or tune prompts. Test-split
items, answers and per-item results are never shown to anyone writing or editing a judge prompt; only the aggregate
numbers below leave a run. A judge prompt edited after its test result was seen is a new candidate; the old result stands.

## How an arm is run
- Arms: the current gate-judge prompt (RULES-CURRENT.json `current.gate_judge_prompt`) and one candidate prompt file,
  each followed by `EXAM-ADAPTER.md` (identical for every arm), as written by `run_exam.py prepare`.
- Judges: one Opus agent and one Fable agent per item and arm, models named explicitly, the same two models for both arms,
  a fresh agent per arm, no tools, no files, not told another arm exists. The reply is saved as received.
- The test split may be covered over several nights (`--sample`, `--skip-done`); each item's answers for one arm must
  come from one judge-prompt file (same sha256), which `run_exam.py` checks. The first answer saved for an item counts;
  re-runs are kept and reported but do not replace it.

## Reading an answer
- Per judge: **accepted** = `c5.verdict` VALID with severity High or Medium (VALID with no severity counts as accepted;
  VALID at Low/QA counts as not accepted). INVALID, CANNOT TELL and an unreadable reply are not accepted.
- **Panel outcome (primary):** put forward = at least one of the two judges accepted (VALIDITY-GATE v4 Rule 5: one judge
  VALID at first ruling is PROBABLE). An item missing either judge's reply is left out of the paired comparison.
- Real outcome: `valid` (paid High or Medium) or `rejected` (Sherlock invalid / false / low-info folder).

## Metrics
- **False-reject rate (FR)** = valid items not put forward / valid items. The number that matters most.
- **False-accept rate (FA)** = rejected items put forward / rejected items.
- Reported, not decisive: agreement on valid / not valid; severity agreement on accepted valid items; FR and FA per
  model, for "both judges VALID", by reason class, platform, stratum, year; the grounds given on false rejects. Rates carry
  95% Wilson intervals.
- Paired tests between arms on the same items: exact one-sided McNemar (binomial, p = 1/2) on the discordant items; 95%
  interval of the difference by resampling contests (2,000 resamples, seed 20261209).

## Pass rule ("candidate beats current on the exam")
A comparison is **decisive** only if: test split only; at least 95% of the 392 test items paired (both arms, both judges
answered); at most 5% of replies missing or unreadable for each arm and model; both arms answered by the same two models.
On a decisive comparison:
- **PASS** iff all three hold:
  - P1. FR(candidate) < FR(current), and the exact one-sided McNemar p on valid items is at most 0.05;
  - P2. FA(candidate) <= FA(current) (point estimate), and the upper end of the 95% interval of FA(candidate) - FA(current)
    is at most 0.10;
  - P3. for each of the two models alone, FR(candidate) <= FR(current) (point estimate).
- **WORSE** iff FR(candidate) > FR(current) with one-sided p <= 0.05 and FA(candidate) >= FA(current); or FA(candidate) >
  FA(current) with one-sided p <= 0.05 and FR(candidate) >= FR(current).
- Otherwise **INCONCLUSIVE**.
`run_exam.py compare` applies exactly this rule. A non-decisive comparison (a nightly slice, dev items, missing answers)
prints the same numbers marked "information only" and decides nothing.

Sample size, stated: 229 valid and 163 rejected test items. With few discordant items going the wrong way, P1 needs the
candidate to fix about 12 or more valid items net (for example 20 fixed against 7 broken gives p = 0.01; 15 against 7
gives p = 0.07), i.e. a false-reject drop of roughly 5 points or more.

## What a result may change
- An exam result is **evidence for the queue**. A PASS may move a candidate up `rule-proposals/QUEUE.json` (registration
  order or `information_order`); a WORSE is evidence to retire a candidate (proposed to TSK; its files are kept and the
  result is written beside it). INCONCLUSIVE changes nothing.
- It **never adopts a rule** and never edits RULES-CURRENT.json, a rule file or a prompt. Adoption stays with the
  unseen-graded-run condition in `tools/rule_candidate.py` (AUTOPILOT.md step 9).
- The exam is not unseen data: the models may remember these public contests (README.md). It ranks prompts; it does not
  estimate how a prompt will do on a new contest.
- Failures and inconclusive results are kept, like passes.
