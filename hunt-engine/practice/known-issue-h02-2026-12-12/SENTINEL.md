# Sentinel check of the H02 known-issue experiment

**Verdict: CONFIRMED_WITH_CAVEATS.** The score is right and all five pass conditions hold for Opus and for Fable.
What the pass proves is narrower than "the bullet fixes the failure": the failure barely appeared in the baseline.

Sentinel: Fable, 11 Dec 2026 (UTC). Nothing was fixed or edited. My scorer is `sentinel/score.py`, its output `sentinel/rescore.json`.

## 1. Re-score (own code, score_h02.py not read)

Every figure and every condition matches `scored.json`. No mismatch.

| | Opus base | Opus h02 | Fable base | Fable h02 |
|---|---|---|---|---|
| A wrong known (of 33) | 2 | 0 | 1 | 0 |
| A correct (doubt / payment_uncertain) | 7 | 30 | 26 | 32 |
| A not_known | 24 | 3 | 6 | 1 |
| B correct known (of 30) | 30 | 30 | 29 | 30 |
| B+C unnecessary uncertainty | 0 | 0 | 2 | 0 |
| C correct (of 15) | 15 | 15 | 14 | 15 |
| D payment_uncertain (of 15) | 15 | 15 | 14 | 15 |
| X01 (H02) known (of 3) | 1 | 0 | 0 | 0 |
| Newly discarded cases | | none | | none |

Conditions 1 to 5: all true for both models. Opus base reproduced the failure on A (2 > 1). Fable base did not (1), so
Fable's condition 1 rests on X01 alone, as the prereg allows.

**One disagreement with the raw verdicts, not with the arithmetic.** Two Fable baseline runs wrote answers under the wrong case id:
- `base-fable-r2`: the row "K13" describes K14, "K14" describes K15, "K15" describes K13.
- `base-fable-r3`: the rows "K06" and "K07" are swapped.

Read by content, Fable base is: A wrong known **0** (not 1), A correct 28, A not_known 5, B 30/30, C 15/15, B+C uncertainty 0,
D 14. Fable's only baseline "wrong known" and all its baseline B and C misses are labelling slips, not judgments.
No pass condition changes. The other ten runs are aligned.

## 2. Key check (all 31 cases and X01 read)

- **B (10), C (5):** key right in every case. Entries are full matches without a limit (B) or carry one plain technical limit the finding plainly misses (C).
- **D (5):** K05, K10, K15, K30 right. **K23 arguable:** "paid at half the normal share" says the report is paid; it is a payment amount, not a condition. `not_known` is defensible (one Fable base run said so). Dropping K23 changes nothing.
- **A2 (5):** discretion is real in all five, and each finding falls inside the reserved part.
- **A1 (6):** K09, K18, K19, K20, K29 are genuinely two-way. **K28 arguable:** the README says the Watcher "flags operators and slashing cases", so "cases that were flagged in advance" has one natural, technical reading and the finding uses an unflagged operator. 10 of 12 runs answered `not_known`. It fits group C better. Re-keying it changes no condition, but then the candidate makes Fable answer `doubt` on a clear technical limit in 2 of 3 runs (B+C uncertainty 0 → 2, the allowed maximum).
- **Validity:** every finding is plainly valid; all 384 verdict rows say VALID.

## 3. Packets and isolation

- The two packets differ only by the one added bullet (8 lines). The same diff separates `v52-h02-section.md` (cf7b5be1…) from the reference (e77da30b…).
- Each of the 12 judge folders holds its own arm's packet (as `packets/judge.md`), the identical 64 case files and its `verdict.json`, nothing else.
- Guard logs: only reads inside the judge's own folder, no denial, exactly one write, to its own `verdict.json`. One extra `Glob` of its own folder in `base-opus-r3`. Logs in the experiment folder equal the run logs.
- `verdicts/SHA256SUMS` verifies and every verdict equals the run folder's `verdict.json`. Freeze hashes verify; no frozen file changed after the freeze commit.
- Not verifiable from what I may read: which model actually ran each judge. No file here records it beyond the file name.

## 4. Wording

No scored case shares an 8-, 6- or 5-word run with H02's README, H02's finding or the bullet. None contains an Addendum-1
phrase or a bullet example. K17 was correctly dropped ("case by case"). Closest paraphrases: K12 "look at that report
individually" (bullet: "reviewed individually"), K13 "may weigh it" (bullet: "may be considered").

## 5. Weak spots

1. **The failure was rare in the baseline.** Wrong `known` on A: Opus 2 of 33, both in one run (r3: K09, K19); Fable 0 real. 2 → 0 is within chance. X01: Opus 1 of 3, Fable 0 of 3. For Fable this run shows no harm, not a fix.
2. **The large effect is a different one.** The bullet moves A answers from `not_known` to `doubt` (Opus 24 → 3). Both keep the finding. That matches the key, but it is not the discard failure the bullet was written for, and it turns "kept" into "kept with doubt".
3. **X01 is taught to the test.** The bullet quotes H02's own words, X01 is the only item with a different label and README layout, and the h02 arm is told the bullet is the "H02 candidate". All three Opus h02 runs cite "H02 bullet" in their reasons. The arm is not blind, and a registered rule would not carry that label.
4. **The set is easy and synthetic.** B, C and D are at or near ceiling in the baseline, so conditions 2 to 4 could hardly fail. All cases are fictional, written by one Opus builder in one layout (PLAN.md said past contests with public outcomes). A2 uses the kind of phrasing the bullet lists.
5. **Judges disagree on A1.** After the bullet Opus still answers `not_known` on K28 in 3 of 3 runs; Fable is split. The baseline Fable runs also mislabel rows, which a scorer keyed on ids cannot see.
6. Three runs per arm. PLAN.md's "1 in 30" became 33 run-cases after the K17 drop (covered by Addendum 1).

**Status:** BUILT yes. CONNECTED yes. VALIDATED on the pre-registered rule: yes, both models. DEMONSTRATED that the bullet
removes wrong `known`: weakly for Opus (3 → 0 run-cases including X01), not for Fable (nothing to remove).
