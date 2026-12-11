# H02 known-issue candidate: result (11 Dec 2026)

**Pre-registered result: PASS for both models. Sentinel: CONFIRMED_WITH_CAVEATS (0 score mismatches).** Not registered, not promoted.

| | Opus base → candidate | Fable base → candidate |
|---|---|---|
| A, ambiguous/discretion (33): wrong `known` | 2 → 0 | 1 → 0 (Sentinel: the 1 is a row-label slip; really 0 → 0) |
| A: kept for review (`doubt`) | 7 → 30 | 26 → 32 |
| A: called `not_known` (kept, but as payable) | 24 → 3 | 6 → 1 |
| B, clear known (30): correct | 30 → 30 | 29 → 30 |
| B+C unnecessary uncertainty | 0 → 0 | 2 → 0 |
| C, technical limit (15): correct | 15 → 15 | 14 → 15 |
| D, payment condition (15): `payment_uncertain` | 15 → 15 | 14 → 15 |
| Newly discarded findings | none | none |
| H02 itself (X01) called `known` (of 3) | 1 → 0 | 0 → 0 |

**What it shows.** The bullet costs nothing: clear known issues, technical limits and payment conditions are unchanged,
uncertainty on clear cases does not rise, and no finding is newly discarded. Its real effect is to send ambiguous or
discretionary entries to human review instead of a confident "not known, payable" (Opus 24 → 3).

**What it does not show.** The failure it targets, wrongly calling a finding `known`, barely happened on fresh wording:
the baseline produced 2 such errors in 66 run-cases (both in one Opus run), and Fable's 1 was a labelling slip. The
H02 result is not independent evidence, because the bullet quotes H02's own words and names itself "H02 candidate".

**Deviations, disclosed.** PLAN.md said "from past contests with public outcomes"; the set is fictional, built by one Opus agent.
This avoids memory contamination, but it is synthetic. K17 was dropped by the frozen wording rule. Sentinel calls K28 (A1)
and K23 (D) arguable; re-keying either changes no condition. Judges could see the user's two memory-note titles
(update style, model choice) through the system prompt. They are unrelated to the task.
