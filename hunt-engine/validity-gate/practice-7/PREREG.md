# Validity gate, practice 7 (Code4rena 2026-04-monetrix): pre-registration

Written and committed BEFORE any claim of this run exists and before any judged result is opened.

## Claims gated
Every claim of the run (first pass A, chain C, chain D), sure tier and judge's-call tier. Untested items ("leads, not
claims") are not gated and never count as claims.

## Reviewers
Two blind gate judges, one Opus (`model: opus`) and one Fable (`model: fable`), passed explicitly. Each sees only: the
claim JSON, its test file(s), the replay log, the code (src/, lib/, the test helpers), the contest README and the judging
rules (`../rules/code4rena-2026-04-monetrix.md`, pasted in full into the prompt). No internet, no repo outside the kit,
no grade, no labels. Each lists every file it opened; the orchestrator checks the list. Each applies all five checks of
`VALIDITY-GATE.md` to every claim and returns VALID / INVALID / CANNOT TELL for check 5.

## Decisions (fixed now; computed by compare.py after the seal)
- **Gate v1 (as pre-registered in VALIDITY-GATE.md, same code path as practice 6):** survives iff the Opus judge's checks
  1, 2, 3 are PASS, the claim is the kept claim of its root cause under the Opus judge's check 4, and BOTH judges say VALID.
- **Gate v2 (as proposed in VALIDITY-GATE.md):** survives iff the Opus judge's check 3 is PASS and EITHER judge says VALID.
  Also reported, not the decision: v2 plus the check-4 merge (merging removes a claim, never a bug).
- **Opus judge alone / Fable judge alone:** survives iff that judge says VALID.
- Sets reported: all claims; sure tier; gate v1 survivors; gate v2 survivors; Opus alone; Fable alone.

## Grading
A claim matches a judged High/Medium only on the same root cause (by hand, recorded in the grade file with a one-line
reason). Payout by Code4rena's formula as written in the rules file (High 10 / Medium 3 points x 0.9^(n-1), split
equally between the n finders, pool shared by points; we are added as one more finder on each matched issue; the 30%
selected-report bonus is ignored). HM pool: $19,200 (README).

## v2 promotion condition on this run (from VALIDITY-GATE.md)
v2 survivors: precision by claim >= 0.75, AND payout kept >= 80% of the payout of all matched claims, AND no judged High
lost. A run where no claim matches is reported as "condition not testable on payout" with precision still reported.
