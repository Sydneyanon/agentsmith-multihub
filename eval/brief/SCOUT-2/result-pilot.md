# SCOUT-2 PILOT A: result (lybra only; recorded on TSK's word, 6 Dec 2026)

TSK asked for the pilot to be scored after lybra, because usage credits are low. Teller was not run. Graded by the frozen
`grade2.py` as `prereg-pilot.md` states. Full output: `result-pilot.json`.

**Verdict: PILOT-FAIL.** P1 passes clearly, but the pre-registered noise guard fails narrowly.

| | Lens sweeps (union of 4) | Top-5 scout (CTRL) |
|---|---|---|
| Known H/M locations found (of 25) | **21** | 3 |
| High-severity locations found (of 7) | 6 | 0 |
| Only this arm found it | 18 | 0 |

- **P1:** exact one-sided McNemar, b = 0, c = 18, p = 3.8e-6. Passes.
- **Noise guard:** 32.5 unmatched union places per 1,000 in-scope lines, against a ceiling of 30. Fails.
  - Lybra has 3,044 in-scope lines, giving 129 union places. About 99 of them match no known H/M location.
  - "Unmatched" is not the same as false: an unmatched place may be a real Low/QA issue or one the contest never reported. That
    was not checked, and the rule stands as written.
- **Lenses did not stop the overlap:**
  - mean Jaccard between lens coverage 0.74;
  - unique coverage per lens: PERMS 1, MONEY 0, MATHS 0;
  - 78 of the 129 union places came from more than one lens.
  - Each lens alone found 16-19 of the 25 locations, against 3 for the top-5 scout.
- **Tokens:** 789,044 (four sweeps 652,756, CTRL 136,288), with no attempt over 200k.

**Deviations from `prereg-pilot.md`, stated before reading this result:**
- Checkers were not run, to save credits, so the checker secondaries are empty.
- Teller was not run, so the result rests on one project, and the sign test across projects is uninformative.

**Reading.** Sweeping whole files finds far more of the known bugs than a top 5 (21 of 25 against 3 of 25 here). The cost is a
long list: about 99 places with no known bug behind them, against a ceiling of about 92. The lenses mostly converge on the same
places, so a single unlensed sweep may cost less for the same coverage. That needs the PLAIN arm, which this pilot did not run.
One project, public 2023 code, with possible training recall: an early signal, not proof.
