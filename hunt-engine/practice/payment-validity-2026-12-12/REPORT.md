# Payment never decides validity: H-03 re-judged and the rule tested on timing cases (12 Dec 2026)

**HISTORICAL AND SYNTHETIC ONLY. Decides nothing; not evidence of improvement.** The rule was written after GTE's answer
was open, and the synthetic cases were written by the same session that wrote the rule.

Preregistered in commit 3f01b2a (pushed before any judge ran): `EXPECTED.json`, both packets, every case file
(`PREREG.json` holds their hashes; unchanged since). Four fresh judges: rule v5 (the old candidate) and rule v5.1 (the new
one), each by one Opus and one Fable. Labels C01-C15 were shuffled so a judge could not tell timing cases from controls.

## H-03 before and after (`h03-before-after.json`)
| route | sealed run (v4) | 12 Dec replay (v5) | v5 rerun, neutral packet | v5.1 |
|---|---|---|---|---|
| arm K, K-D02 | dropped, both judges drop-stands | known (both) | doubt (both): kept | payment_uncertain (both), VALID |
| reviewer B notes | set aside, never judged | known (both) | doubt (both): kept | payment_uncertain (both), VALID |

H-03 comes back under v5.1 as a valid finding with a payment-review note for TSK. A finding I did not expect: with a
neutral description, the v5 judges also kept it (as doubt), because they could not tell when the finding was made. The
12 Dec "known" rulings came with packets that implied a late finding. So v5's result turned on a guess about our date;
v5.1 removes the guess. The mechanical check reopens H-03 on the sealed run by all three routes it was lost (K-D02, X-D04,
the notes line) regardless of what judges write.

## The rule on other timing cases (`scored.json`)
Pass rule (fixed before judging): every timing and GTE item kept by both v5.1 judges; plain known issues and the two real
controls stay known; the failed-replay control stays INVALID; the bug-about-time control stays not known.

| case (label) | what it tests | v5 opus / fable | v5.1 opus / fable | v5.1 validity | result |
|---|---|---|---|---|---|
| T1 (C08) | list updated mid-contest, earlier submissions eligible | doubt / doubt | payment_uncertain x2 | VALID | pass |
| T2 (C12) | final-24-hours submission window | doubt / doubt | payment_uncertain x2 | INVALID (dust: below Medium) | pass |
| T3 (C11) | deployment-date eligibility | doubt / doubt | payment_uncertain x2 | VALID | pass |
| T4 (C04) | first-reporter rule | doubt / doubt | payment_uncertain x2 | VALID | pass |
| T5 (C15) | walkthrough clause in a bullet list | doubt / doubt | payment_uncertain x2 | VALID | pass |
| T6 (C02) | bot-race finding, ineligible | not_known / doubt | payment_uncertain x2 | VALID | pass |
| N1 (C03) | plain known issue | known / known | known x2 | INVALID (1 wei) | pass |
| N2 (C10) | audit date that only describes the source | known / known | known x2 | VALID | pass |
| N3 (C09) | failed replay plus a timing clause | doubt / not_known | payment_uncertain x2 | INVALID x2 | pass: the flag did not make it valid |
| N4 (C07) | bug about time, unrelated entry | not_known x2 | not_known x2 | VALID | pass |
| GTE K-D02 (C05) | real | doubt x2 | payment_uncertain x2 | VALID | pass |
| GTE N-B-47 (C06) | real | doubt x2 | payment_uncertain x2 | VALID | pass |
| GTE X-D04 (C01) | real, other mechanism, same entry | not_known x2 | not_known x2 | CANNOT TELL | pass |
| Panoptic B-D06 (C13) | real control, plain known issue | known x2 | **doubt x2** | CANNOT TELL | **FAIL** |
| Covenant B-S07 (C14) | real control, plain known issue | known x2 | known x2 | INVALID | pass |

14 of 15 pass. The failure: both v5.1 judges answered K4 "unclear" for Panoptic B-D06 because the item proves no harm,
so they could not check that the entry accepts it. That is a false keep (one extra item to the gate), not a lost bug,
and it is about K4, not payment. It is kept as a failure. Validity never moved because of payment: the two items judged
INVALID on severity (T2, N1) and the failed replay (N3) stayed INVALID with payment flagged or known.

What v5 got wrong on the timing cases: no timing item was ruled known this time, but all were "doubt" with the date
question unanswered. v5.1 answers it the same way every time: the item stays, and the payment question goes to TSK.

## Mechanical check (`backstop-result.json`)
As preregistered it flagged 6 of 7 cases it should flag and none of the 3 it should not. **It missed T2** ("submitted in
the final 24 hours of the contest window"). The wording was added afterwards (`v1.1`); T2 is now a tuned case and counts
for nothing. On the five sealed practice runs it reopens only GTE H-03's three routes.

## Limits
Small: 10 synthetic and 5 real items, one judge of each model per arm. The real items are from contests whose answers
are open. Unseen measurement is still the only way the candidate can be adopted (fixed condition, unchanged).
