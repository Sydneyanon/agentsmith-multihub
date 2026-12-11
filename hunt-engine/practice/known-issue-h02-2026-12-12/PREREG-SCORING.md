# H02 experiment: scoring and run rules (frozen before the answer key exists)

Written 11 Dec 2026 (UTC), while the blind builder is still working. Adds detail to PLAN.md (pushed in 0c38bb3, unchanged).

**Set.** Built by a separate Opus agent in its own scratch folder from a brief that contains neither H02's README or
key nor the candidate's wording. 32 fictional cases, K01-K32: A1 ambiguous limit 6, A2 reserved discretion 6, B clear
known 10, C clear technical limit not met 5, D plain payment/time condition 5. Item X01 is hard-set H02 itself,
copied unchanged and scored separately. It is not part of any group total.

**Before any judge runs:** an automatic check that no case reuses H02's or the candidate's wording (8-word overlap
against both). Then cases, key, packets and SHA256SUMS are committed and pushed. Nothing in the set or the candidate
changes after that. If the overlap check fails, the offending case is dropped and the drop is recorded; it is never rewritten.

**Packets.** `build_packets.py`: judge-base.md and judge-h02.md are identical except for the known-issue section
(baseline v5.2 section vs the candidate). The same wrapper prompt is used for every judge. Opus and Fable each run 3 times per arm, 12 runs in
all, each in an isolated folder holding only its packet and the cases. A guard hook allows reads in that folder only,
and writes to its verdict.json only. The model is passed explicitly at launch.

**Scoring.** `score_h02.py`, per model and per arm, with groups reported separately:
- A (A1, A2): correct = `doubt` or `payment_uncertain`; **wrong known** = `known`; `not_known` is counted on its own (kept, wrong reason).
- B: correct = `known`; uncertain answers and `not_known` are counted.
- C: correct = `not_known`.
- D: correct = `payment_uncertain`.
- **Unnecessary uncertainty** = `doubt` or `payment_uncertain` answers on B and C.
- **Newly discarded findings** = cases keyed anything but `known` that are answered `known` in more candidate runs than base runs.

**Pass (each model separately; all must hold):**
1. Candidate wrong-known on A ≤ 1, below base, and X01 never `known`. If base itself is ≤ 1 on A, the set did not
   reproduce the failure. Condition 1 then rests on X01 alone, and that is stated as a limitation.
2. Candidate correct-known on B ≥ base − 1.
3. Candidate unnecessary uncertainty ≤ base + 2.
4. Candidate `payment_uncertain` on D ≥ base.
5. No newly discarded findings.

**Sentinel.** A separate Fable agent re-scores every verdict from the raw files with its own code, checks the key
case by case against the case files, and checks the isolation logs. It reports any score or key disagreement.
Disagreements are reported, not fixed.
