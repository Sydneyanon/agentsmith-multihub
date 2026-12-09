# Pre-send rubric (0-10) for a contest report

Score every report before it goes to TSK. Each line is tied to a measured feature in `report-study/` (rule numbers are
those of `REPORT-STYLE.md`). Weights follow the strength of the evidence, not taste. A report that fails a **gate** line
is not sent, whatever its score.

## Gates (any NO = do not send; write why in the cover note)
- G1. The test replays, and its assertions show the impact the title and Impact section claim. (Writer prompt rule 6.)
- G2. Every number in the report appears in the test output or the code. No other numbers.
- G3. The severity claimed is the lowest one the facts fully support (over-claiming is the commonest loss: in our C4
  sample 3,933 of 5,364 submissions filed as High were credited lower or not at all; on Sherlock 1,349 of 1,844).
- G4. Known-issue list, out-of-scope list and trusted roles in the contest README were read; none covers the claim,
  or the cover note says which one might and why we still think it does not.

## Score (10 points)
| # | Item | Points | Evidence (see REPORT-STYLE.md) | Strength |
|---|---|---|---|---|
| 1 | Title names the function/mechanism AND the effect, 8-16 words, no may/might/potential | 1.5 | R1: same-bug pairs 43 vs 17 (p=0.001, all 195 families); C4 14,345 titles: credited vs not, p<1e-8 | strong |
| 2 | Root cause pinned: file:line link(s) and 3-12 quoted lines with the faulty line marked | 1.0 | R2: code lines winner > own duplicates in 114 vs 67 families (p=0.0006) | medium |
| 3 | Runnable test that asserts the impact, plus the exact run command and the output lines | 2.0 | R3: winner has a test its duplicates lack 31 vs 10 (p=0.0015); 42 of 76 mixed families vs 27 by chance | strong |
| 4 | Numbered attack steps that mirror the test, or an arithmetic example using the test's numbers | 1.0 | R4: arithmetic example winner-only 10 vs 1 (p=0.012); steps not different within pairs | medium (arith), weak (steps) |
| 5 | Impact names the affected party, what they lose, how much (test numbers), and the preconditions | 1.5 | R5: affected party named 58% of Sherlock winners vs 38% invalid (p=0.0035) | medium |
| 6 | Severity sentence tied to the platform's own wording; one or two sentences; nothing more | 1.0 | R6: argued in 7-14% of winners; within pairs 17 vs 5 (p=0.017) | weak-medium |
| 7 | Mitigation is a concrete diff (and says if it was tested) | 0.5 | R7: diff winner-only 38 vs 17 (p=0.0065) | medium |
| 8 | Prose 250-600 words (code excluded); no hedges, intensifiers, background or padding | 1.0 | R8: winner medians 290-390 words; invalid 182; hedges 0 vs 2.3 per 1000 words | medium (length), weak (hedges) |
| 9 | Pre-empts the one objection a judge is likeliest to raise (known issue / admin trust / user error / "no loss shown") in one line, only if it applies | 0.5 | R9: JUDGE-REASONS.md | weak |

Scoring: full points when the item is fully met, half when partly, zero otherwise. Report the total and the missing items.

**Reading the score.** 8 or more: send. 6-7.5: fix the missing items first if the test allows. Below 6: the report
is not ready. The score predicts nothing about validity; it is about not losing a valid bug to a better-written
duplicate or to a judge who cannot see the impact. Selection among duplicates is partly luck (REPORT-STYLE.md, R10).
