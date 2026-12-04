# Amendment, 2026-12-05 (CLAUDE-BRIEF N-00)

`result.md` line 26 says "The improvement over the active rule is real". Under the improvement rule of CLAUDE-BRIEF 2026-12-05 (§0), that sentence overstates the result.
- The gain over the active rule was graded on dev only.
- It was not graded on a sealed, source-disjoint held-out set, checked against fixed controls, confirmed by Sentinel or re-run by Grok.

Read it as a "claimed (graded on dev)" difference, not an improvement.

The experiment's registered result is unchanged: **fail** (recall 0.456 against a bar of 0.5). It is redone under Q-010 / Q-013 against the N-12 held-out set and the N-13 fixed controls.
