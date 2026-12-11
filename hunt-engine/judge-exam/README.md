# Judge exam: test the judge step alone, offline

Our gate judges throw out real bugs ("known issue", "ineligible", "QA") that real judges pay, so the top lists stay
empty. A judge-prompt change can today only be tested by a whole hunt on an unseen contest, about once a month. This
folder gives a cheap, repeatable test of the **judge step alone**: real past submissions with the real contest judge's
final outcome, ruled on by our two model judges under the current prompt and under a candidate, scored against the key.

It never calls a model. `run_exam.py` writes prompt files and reads answer files; the nightly worker runs the judges as
its own agents. The pass rule is fixed in `PREREG.md` before any model is scored. An exam result is **evidence for the
queue, never an adoption**: adoption stays with the unseen-graded-run condition in `tools/rule_candidate.py`.

## Files
| File | What it is |
|---|---|
| `build_exam.py` | builds the exam from data already in the repo; leak check; `--check` rebuilds in memory and compares |
| `exam.jsonl` | the inputs, one per item: `id`, `platform`, `year`, `title`, `body`. Nothing else |
| `key.jsonl` | the answers: real outcome (`valid` / `rejected`), final severity, claimed severity where known, reason class, judge's recorded words, contest, split, stratum, source URL. **Never given to a judge** |
| `split.json` | fixed split by contest (seed 20261209), the reason each forced-dev contest is dev, item ids per split |
| `EXAM-ADAPTER.md` | the exam-mode section appended to every judge prompt (identical for every arm) |
| `run_exam.py` | `prepare` (prompt files), `score` (one arm), `compare` (two arms, paired, applies the pass rule) |
| `BUILD-REPORT.json` | counts, what was dropped and why, surface cues, sha256 of every source file |
| `PREREG.md`, `PREREG-HASHES.json` | metric and pass rule, fixed before any scoring; hashes of the frozen files |

## Size, balance, split (built 9 Dec 2026)
829 items from 174 contests: **297 rejected, 532 valid (157 High, 375 Medium)**.

| Stratum | What | dev | test |
|---|---|---|---|
| `core-balanced` | Sherlock contests 2022-09 .. 2023-05 that have both rejected and accepted submissions in the library: the same number of each per contest (at most 8 + 8) | 134 rejected + 134 valid | 163 rejected + 163 valid |
| `valid-only` | accepted High/Medium, Code4rena 2021-2025 and Sherlock 2023-2025, 15 per platform-year, at most 2 per contest | 58 valid | 66 valid |
| `judge-record` | every other eligible accepted Sherlock item whose real judging left a record (escalation, coded judge comment, claimed High paid Medium) | 111 valid | 0 (all their contests are in the judge-reasons candidate's `tuned_on`) |

Test split: **392 items** (163 rejected, 229 valid) from 88 contests. Dev split: 437 items from 86 contests.
By platform: Sherlock 2022 (117 rejected, 121 valid), Sherlock 2023 (180, 266), Sherlock 2024 (0, 47), Sherlock 2025
(0, 23), Code4rena 2021-2025 (0, 15 a year).

**Why not "half accepted, half rejected, every platform and year":** the repository holds the submitted text of rejected
findings only for **Sherlock contests whose judging repos started 2022-09 .. 2023-04** (2,856 rows from 55 repos in
`hunt-library/findings-v2/findings.jsonl`). There is no rejected Code4rena text at all and no rejected text after April
2023. So false accepts can be measured only on 2022-2023 Sherlock; false rejects are measured on every platform and year.
The core stratum is balanced inside each contest (same contest, same number of each), which removes the contest as a
cue; the other strata add valid items only.

**Split.** By contest, never by item. Forced to dev: any contest whose protocol name matches a `tuned_on` entry of the
registered candidate or of any rule proposal (prefix match on the name part, any month: every Notional, PoolTogether,
Perennial, Olympus, Ajna ... contest), and any contest our practice runs used (Cap, Mantra, WOOFi, Wildcat, Basin, LoopFi,
Munchables, ...). The rest: dev when sha256("20261209:split:<contest>") < 0.30, else test; adding a contest never moves
another one.

**Excluded:** contests ended after 2025-12-31; 2024-02-althea-liquid-infrastructure, 2024-10-ramses-exchange, any name
containing "usx"; every contest HOLDOUT.json names and its protocol neighbours (Tare, Revert/v4lend, Morpho
Midnight/vault-v2, Royco, Metric, dreUSD, K2, Jupiter, XRP, Olas/Autonolas, Brix, Megapot); rows whose text is not the
submission (see "Source data problems").

## What each item gives the judge
Platform, contest year, the title, and the **first paragraph of the body, cut to 400 characters** (the library stored
rejected texts at 400 characters, so every item is cut to the same budget), links shortened to `<link File.sol#L10>`
because the link names the contest repository. Not given: contest name, README, known-issues list, code, test, the
claimed severity (known only for some items), the verdict, the judge's words, payout, finder or duplicate counts.
Leak check (in the builder and in the tests): an input has only the five fields; no key field; no outcome or label word
(`invalid`, `duplicate`, `escalat*`, `judge`, `sponsor`, `QA`, `found by`, `Severity: High`, `H-01`, `[M-2]`, ...); no
contest slug, source URL or finding id; and no outcome word that the item's own recorded judge comment uses. Items that
hit any of these were left out before sampling (counts in BUILD-REPORT.json), so the check passes on the frozen files.

## What the exam measures
For each judge (Opus, Fable) and for the panel (put forward = at least one judge VALID at Medium or above, as PROBABLE
at first ruling in VALIDITY-GATE v4 Rule 5):
- **false-reject rate** on truly valid findings (the number that matters most), 95% Wilson interval;
- false-accept rate on rejected findings, 95% interval;
- agreement on valid / not valid; severity agreement (High vs Medium) on valid findings the judge accepted;
- the grounds our judges gave when they rejected a valid finding (known-issue, severity, eligibility ...);
- each broken down by the real judge's reason class, platform, stratum, split and year.
`compare` pairs two arms item by item (exact McNemar on discordant items, 95% interval of the difference by resampling
contests) and prints PASS / WORSE / INCONCLUSIVE under the rule in PREREG.md.

## What it does NOT measure (read before believing a number)
1. **Memory.** These are public contests from 2021-2025, before the models' cutoff. A model may remember the finding or its
   judging, so **absolute scores are inflated**. The exam is for **comparing two judge prompts on the same items with the
   same models**: memory helps both arms alike. Contest names and repository links are withheld to reduce recall, not to
   remove it.
2. **The real verdict is noisy.** Real judges disagree with each other, escalations reverse rulings, and duplicates of a
   paid bug are sometimes filed invalid. In the public record 35 of 140 coded Sherlock escalations moved an issue to
   valid or into a valid family (`report-study/judge-coded.json`). The `rejected` label comes from the judging repo's
   invalid / false / low-info folders, which may predate escalations, so some "rejected" items ended valid.
3. **Not the judge's real input.** Our gate judges get a replaying test, a replay log, the README and the code; the exam
   gives 400 characters of text. The exam tests how a prompt treats objections (known issue, admin trust, QA, likelihood),
   not how it reads a test. A prompt that differs mainly in how it uses test evidence may look the same here.
4. **No README, so no known-issues test.** The data holds no contest READMEs or known-issues lists, so the exam cannot
   check whether a judge quotes a known-issue line correctly; it can only see a judge invoking "known issue" (or
   "ineligible") on a real bug with nothing to quote, which is exactly the K2 failure.
5. **Reason classes are thin.** Rejected items carry no recorded reason (judges' comments on invalid issues are on GitHub
   issue pages the study could not read). Only 111 valid items carry a reason class from the real record, and all of them
   are in dev, because the judge-reasons candidate was written from those records. On test, "by reason class" is
   effectively valid-with-no-recorded-challenge vs rejected-reason-not-recorded.
6. **Easy negatives and style.** Many rejected submissions are obviously weak (gas notes, one-line claims). Valid
   Sherlock items are the report the judges selected for the bug family, so they are better written than the average
   submission. Valid bodies are longer (core stratum: median 235 vs 198 characters; titles 73 vs 56). A judge can score
   above chance on style alone; this inflates both arms alike and does not bias a paired comparison much, but a prompt
   that rewards "well written" will look better here than it is.
7. **Old and Sherlock-heavy.** Every false-accept number is Sherlock 2022-2023 (Solidity). Platform rules changed since
   (Sherlock's severity rules, Code4rena's), and the adapter tells the judge to apply the rules of the item's year.
8. **Severity.** Only final severity is known for valid items (claimed severity for 69 of them, from the report study MANIFEST).
   For rejected items the "claimed severity" in the key is the library loader's guess from the first 300 characters.
9. **Small per-night slices decide nothing.** A slice of 40 items has 95% intervals about +-15 points.

## Source data problems found while building (none fixed here; the source files were not edited)
- `findings-v2/findings.jsonl`: the 731 v1 hand-tagged rows carry **our own promise text in `summary`**, not the
  submission's words (e.g. Ajna H-01). Anything that reads `summary` as the submitted text is wrong for those rows. Left out.
- Rejected rows: `contest_end_date` is null for every one; the severity field is a regex guess; for at least 153 eligible
  rows the loader's `first_para` fell back to the file head, so the "summary" starts with the submitter's handle, a label
  line (`medium`, `false`) and markdown headings. Left out (they would also reveal the outcome by format).
- `findings-v2/SUMMARY.md` says rejected submissions come from 60 contests; only 55 repos produced rows (2022-08-sentiment,
  2022-09-harpie, 2023-02-gmx, 2023-04-ajna and 2023-04-gmx loaded 0).
- Accepted Sherlock rows name the contest by its **end** month (`2023-03-derby`), rejected rows and judging repos by the
  **start** month (`2023-01-derby`). The builder joins them through the judging-repo name in `source_url`. Name matching
  against `tuned_on` lists (which use repo names) can therefore miss a contest by a month; the builder matches on the
  protocol name whatever the month.
- 1,890 accepted rows (mostly Code4rena) have a "summary" under 15 words, often just a code link: the Code4rena parser
  takes the first line of the published finding.
- `report-study/` holds no submission texts (they stayed in a session scratch folder), so its 100 invalid and 50
  downgraded Sherlock submissions could not be used as exam items; only their metadata (claimed vs final severity) was used.

## What extra public data would make it a proper exam (not fetched)
- Rejected submissions after April 2023 and from Code4rena: Sherlock judging repos 2023-05 .. 2025 (`invalid/` folders,
  where public) and Code4rena findings repos with their issue labels (`unsatisfactory`, `invalid`, `QA`, `downgraded by
  judge`), which also give real "downgraded to QA" items.
- The judge's comment on each rejected issue (GitHub issue pages and the Sherlock escalation threads), for a real reason
  class on the rejected side.
- Each contest's README and known-issues section (and the bot report for Code4rena), so "known issue" and "trusted role"
  rulings can be checked against what the judge could actually quote.
- The full submitted text instead of 400 characters, and the claimed severity of every submission.

## Command lines for the nightly worker
Prompt files (two arms, same slice; `--skip-done` covers the test split over several nights without repeats):

    python3 hunt-engine/judge-exam/run_exam.py prepare --judge-prompt current   --label current \
        --split test --sample 40 --seed <YYYYMMDD> --skip-done hunt-engine/judge-exam/runs \
        --out hunt-engine/judge-exam/runs/<date>/current
    python3 hunt-engine/judge-exam/run_exam.py prepare --judge-prompt candidate --label candidate \
        --split test --sample 40 --seed <YYYYMMDD> --skip-done hunt-engine/judge-exam/runs \
        --out hunt-engine/judge-exam/runs/<date>/candidate

(`current` and `candidate` resolve through RULES-CURRENT.json; any judge prompt file path also works, e.g. a queued
candidate's.) Use the same `--sample` and `--seed` for both arms so they get the same items; check that both
manifests list the same ids.

Judges: for every `prompts/<id>.md` of each arm, one Opus agent and one Fable agent, model named explicitly, a fresh
agent per arm (never told that another arm exists), **no tools and no files** (the prompt is pasted as the whole task;
`key.jsonl` must never be within a judge's reach), and the reply saved as received to
`runs/<date>/<arm>/answers/opus/<id>.json` and `.../answers/fable/<id>.json`.

Scoring (after all answers of the night are saved):

    python3 hunt-engine/judge-exam/run_exam.py score   --run hunt-engine/judge-exam/runs/<date>/current --json hunt-engine/judge-exam/runs/<date>/current-score.json
    python3 hunt-engine/judge-exam/run_exam.py compare --current hunt-engine/judge-exam/runs/*/current \
        --candidate hunt-engine/judge-exam/runs/*/candidate --json hunt-engine/judge-exam/runs/<date>/compare.json

`compare` over all nights' folders of one candidate pairs everything answered so far; it says `decisive_run: true` only
once the test split is covered (PREREG.md). The night's summary gives the panel false-reject and false-accept rates of
both arms with their intervals, and says "information only" until then.

**Amendments (after the freeze):** `AMENDMENT-*.json` list items withdrawn from the test split because a later practice
run opened their contest's answers or a rule candidate was tuned on it; test scores leave them out. The frozen files are
not edited (first amendment: 12 Dec 2026, four items).

Rebuild check (no writes): `python3 hunt-engine/judge-exam/build_exam.py --check`. The builder refuses to overwrite the
frozen files; a new exam version goes in a new folder.
