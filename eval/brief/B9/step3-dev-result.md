# B9 step 3: `RB-SINK/1` on development data (result)

**Development data only, already seen. A gain here is not evidence.** This run only says whether `RB-SINK/1` is worth a sealed
grade, which needs the lead's approval. The plan (`step3-dev-plan.md`, `step3-dev-plan.json`) was committed and pushed in
9989f26 before the run; the run guard checked every pin. Per-entry outcomes (ids and counts) are in `step3-dev-result.json`.
`capabilities.ts` and `classes.ts` are unchanged.

## Library set (primary; matrix-0002's cells; 145 vulnerable and 10 fixed versions where Slither ran; 0 unparsed)
| | Incumbent (`weak-prng`) | Candidate (incumbent ∪ `RB-SINK/1`) |
|---|---|---|
| `bad-randomness` recall (file level) | 4/9 | 6/9 |
| Counted as detected for the class | 14 | 18 |
| Class precision | 4/14 = 28.6% | 6/18 = 33.3% |
| 95% Clopper-Pearson | [0.084, 0.581] | [0.133, 0.590] |
| Own-class false alarms on fixed versions | 0/10 | 0/10 |

- Prevalence null: 9/145 = 6.2%.
- The rule adds 4 files the incumbent does not count: 2 `bad-randomness`, 1 `reentrancy`, 1 `unchecked-call` (2/4, CP
  [0.068, 0.932]). The rule alone marks 17 vulnerable files, 6 of the class (6/17 = 35.3%); the other 11 are `unchecked-call` 7,
  `time-manipulation` 2, `reentrancy` 1, `other` 1. It marks no library fixed version.
- Misses moved: 2 of the 9 labelled files the incumbent misses become detected (recall 4 -> 6).

## Other sets
- **Mutation fixed controls** (129 vulnerable, 129 fixed where Slither ran): no `bad-randomness` entry, so recall and precision
  are not measurable for the class (INSUFFICIENT). The rule marks 9 vulnerable and 9 fixed versions (`unchecked-call` 7,
  `reentrancy` 2 among the fixed). These do not change the own-class false-alarm rate (56/129 under both maps), because a mark
  counts only for `bad-randomness`, but they are 9 more leads on fixed code a reviewer would read.
- **Real development pairs**: Slither ran on 2 vulnerable and 1 fixed version; no `bad-randomness` pair, no mark.
  **Real-pair misses moved: 0/27** (Slither ran on 2 of them).

## The rule's adoption bar, read on the library set (development only; it adopts nothing)
| Criterion | Holds? |
|---|---|
| 1. Class precision ≥ 50% | **No** (33.3%) |
| 2. CP lower end > 0.5 | No (0.133) |
| 3. Above the incumbent (28.6%) and the prevalence null (6.2%) | Yes |
| 4. Recall strictly above the incumbent | Yes (6 vs 4) |
| 5. Enough data (≥ 3 labelled, ≥ 6 counted) | Yes (9, 18) |
| 6. Noisy (fixed rate +10 points on any set) | No |

**Verdict on development data: FAIL (criterion 1).** The rule does not meet its own adoption bar even on the material it was
written next to. Its marks are mostly outside the class (11 of 17), and the candidate map's precision stays below the 50% bound
because the incumbent's own 10 off-class `weak-prng` files are kept in it. The failure is kept. Under the rule's evidence rule,
this neither adopts nor rejects `RB-SINK/1` for a sealed grade; it is development information for the lead. Any repair (for
example of the limits the rule lists) is `RB-SINK/2` with its own file, written before it is applied.
