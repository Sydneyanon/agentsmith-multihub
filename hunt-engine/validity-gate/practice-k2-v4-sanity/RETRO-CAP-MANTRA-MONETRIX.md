# What Version 4 would change on Cap, MANTRA and Monetrix (from committed verdicts only, no new judging)

**Not a test.** v4 was written after all four contests' answers were opened. This only asks: on the verdicts already
committed (`validity-gate/practice-6/verdicts`, `practice-r4/verdicts`, `practice-7/verdicts`), which rulings rested on
known-issue, eligibility or severity-opinion grounds, and where would v4's rules move a claim? Old verdicts have no
`ground`, `floor_applies` or `eligibility_note` fields, so each ruling was classified by reading its rule and reason
(a keyword pass, `retro_v4.py` in this folder; its K2 output is wrong because it reads any V12 mention as an eligibility ground, then every case below checked by hand). On Cap and Mantra only the
Opus judge filled check 1, so "loss asserted" uses Opus's check 1. Labels from each run's `comparison.json`.

## Cap (Sherlock, practice 6): 36 claims, 10 matched
| Ground in the old rulings | Cases | v4 effect |
|---|---|---|
| Eligibility | none | none |
| Known issue | D-08 (Fable, beside II.8) | none (also II.8 temporary DoS; unmatched) |
| Severity, loss asserted in the test | A-C02 (unmatched; < 1 unit per call) | none: dust, floor does not apply |
| | C-03 (unmatched; first-depositor inflation, attacker loses 300 of 1000) | **LEADS -> PROBABLE** (floor) |
| | D-06 (unmatched; up to 41% depositor loss at empty supply) | **LEADS -> PROBABLE** (floor) |
| Trusted role / design with loss asserted | A-C13 (M-04), D-02 | none (floor covers severity only) |

v3: CERTAIN 1 (1 matched), PROBABLE 5 (5 matched), LEADS 30. **v4: CERTAIN 1 (1), PROBABLE 7 (5), LEADS 28.** No judged
bug gained; 2 invalid claims added to PROBABLE (precision 1.00 -> 0.71). M-04, M-08 (A-C06), M-10 stay in LEADS: their
rulings rest on trusted admin pause, design, or no loss in the test, which v4 does not touch.

## MANTRA (Code4rena, Rust practice 4): 33 claims, 17 matched
| Ground | Cases | v4 effect |
|---|---|---|
| Eligibility | C-04 (Opus quotes the README's combined "Automated Findings / Publicly Known Issues" section) | ruling void unless same root; see below |
| Known issue | A-16 (H-03; first-deposit front-run, both judges) | void (front-run of first deposit is not the same root as a 0-liquidity pool brick) but test asserts no loss -> stays LEADS |
| | A-14 (unmatched) | void, no loss asserted -> stays LEADS |
| | C-04 (unmatched; both: "impact and remedy match" the "farm creation can be blocked" known issue) | void (same impact, root not shown); Opus check 1 PASS -> **possibly PROBABLE** if a v4 judge calls the blocked creation a loss; a denial alone does not trigger the floor |
| Severity opinion | A-05 (H-11), C-11 (H-04), A-17 (M-16), and 12 unmatched | none: no loss asserted in the test (floor needs it) |

v3: CERTAIN 9 (8), PROBABLE 6 (5), LEADS 18. **v4: same, or PROBABLE 7 (5) if C-04 moves.** No High regained: H-03,
H-04, H-11 were lost because the tests did not show the loss, and v4 changes no rule about that (only the round can).

## Monetrix (Code4rena, practice 7): 39 claims, 0 matched (the warning case)
| Ground | Cases | v4 effect |
|---|---|---|
| Eligibility | A-C02 (both VALID; most likely a V12 finding; V12 list unreadable) | stays **PROBABLE** under v4 Rule 2 (eligibility note keeps it out of CERTAIN). Without that clause it would have been **CERTAIN, invalid** |
| Known issue | A-C03, A-C10, A-C19 (Operator-compromise bullet) | none: the same rulings also rest on a trusted Operator |
| Severity, loss asserted by both judges | C-03 (late staking yield sandwich) | **LEADS -> PROBABLE** (floor) |
| | D-01 (JIT staking dilution, 567 on 900k) | **LEADS -> PROBABLE** (floor) |
| Severity, no loss asserted | A-C07, A-C13, A-C15, A-C17, D-05 and others | none |

v3: CERTAIN 0, PROBABLE 1 (0 matched), LEADS 38. **v4: CERTAIN 0, PROBABLE 3 (0 matched), LEADS 36.**

## Answer: does v4 let more invalid claims through?
**Yes, into PROBABLE; not into CERTAIN.** Across the three runs v4 adds 4 to 5 unmatched claims to PROBABLE (Cap C-03,
D-06; Monetrix C-03, D-01; maybe Mantra C-04), all through the severity floor, and gains no judged bug on any of them.
CERTAIN is unchanged on all three, but only because of the eligibility clause in Rule 2: without it, Monetrix A-C02
(invalid) would have entered CERTAIN. The floor's gain is on K2 only, the contest it was written from. That is why the
v4 promotion condition adds PROBABLE precision >= 0.5 (here: Cap 0.71, Mantra 0.71-0.83, Monetrix 0.00).
