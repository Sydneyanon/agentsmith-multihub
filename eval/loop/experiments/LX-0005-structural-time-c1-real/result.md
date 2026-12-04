# LX-0005 result: FAIL, as declared before grading

Graded once on 2026-12-04 at 19:09 UTC with the grader frozen at registration commit 8cb6798. The candidate `structural-time/c1` is byte-identical to its LX-0001 registration. Raw output: `result.json`. Material: 501 unseen label files, 496 evaluable.

| Check (prereg §6) | Value | Result |
|---|---|---|
| Positive functions (DApps) | 27 (18) | sufficient |
| C1 recall ≥ 0.5 | 0 of 27 | ✗ |
| C2 precision above the text null | 0 of 1 flag (text null: 24 of 671, recall 0.89) | ✗ |
| C3 random null p < 0.05 | p = 1 | ✗ |
| C4 harmless controls flagged ≤ 2 | 8 of 15 (known before grading) | ✗ |
| C5 recall above the active analyzer | 0 = 0 | ✗ |

**Verdict: fail.** The LX-0001 pass stands as a record of what it measured: injected `==`/`%` snippets. This experiment shows the following:

- **Real audited contracts:** the rule finds none of the time-manipulation issues auditors reported on unseen real contracts. Those issues are deadline and period comparisons, which the rule deliberately leaves alone.
- **Harmless code:** the rule flags 8 of 15 harmless `==`/`%` uses: same-block guards, bookkeeping buckets, and values just set.
- **Text search:** a plain text search for the timestamp finds 24 of the 27 real cases, at a precision of 0.036.

## Consequences

- LX-0001 stays unpromoted. Its improvement record now also carries this failure.
- A lesson is stored in loop memory: `structural-time/c1` failed on real code. The planner stops running it in shadow. Re-using it needs a new experiment that names new evidence.
- Weakness W6 ("benchmarks that cannot tell a rule from a text search") is addressed for this class: the controls and the text null did discriminate.

## Sentinel

See `sentinel-review.md` (combined with LX-0006).
