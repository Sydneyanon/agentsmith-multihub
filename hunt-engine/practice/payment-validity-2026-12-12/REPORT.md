# Payment never decides validity: H-03 re-judged and the rule tested on timing cases (12 Dec 2026)

**Overall result by the preregistered rule: FAIL** (the rule is all-or-nothing; Panoptic B-D06 failed and the
mechanical check missed T2). Corrected after the Sentinel check (`SENTINEL.json`, pass with notes, six overstatements
fixed below).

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
neutral description, the v5 judges also kept it (as doubt), because they could not tell when the finding was made. Only
the reviewer-B packet of 12 Dec carried the old conclusion; the K-D02 packet did not, and those judges supplied the
lateness themselves. With one judge per model, part of the known-to-doubt change may be run-to-run variation. The honest
reading: v5 is unstable on this item; v5.1 removes the date question. The mechanical check reopens H-03 on the sealed
run by both routes it was lost (K-D02, the notes line). It also reopens X-D04, a different mechanism (uint8 wrap) that
the old judges ruled known on the same entry, and only through their verdict files, not X-D04's own drop record.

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
and it is about K4, not payment. It is kept as a failure. The two items judged INVALID on severity (T2, N1) and the
failed replay (N3) stayed INVALID with payment flagged or known. But validity did move on one item: Covenant B-S07 (C14)
was VALID under both v5 judges and INVALID under both v5.1 judges, both citing the README's known-issue entry as the
design. That is the intended-design ground (a technical ground), but it rests on the known-issue text, so it is a place
where the known-issue entry fed validity. Not resolved here.

What v5 got wrong on the timing cases: no timing item was ruled known this time, but all were "doubt" with the date
question unanswered. v5.1 answers it the same way every time: the item stays, and the payment question goes to TSK.

## Mechanical check (`backstop-result.json`)
As preregistered it flagged 6 of 7 cases it should flag and none of the 3 it should not. It is weaker than that
suggests: on 8 fresh condition phrasings the Sentinel wrote ("Only the earliest report of this issue will be rewarded",
"This is out of scope from 12 August onward", and others) it caught none. It is a backstop for wording it knows, not a
guarantee; the candidate text's "judges cannot word their way past it" overstates it (that file is pushed and is not
edited; the next version drops the claim). **It missed T2** ("submitted in
the final 24 hours of the contest window"). The wording was added afterwards (`v1.1`); T2 is now a tuned case and counts
for nothing. On the five sealed practice runs it reopens only GTE H-03's three routes.

## Fixes for the next version (v5.2), not made in the pushed v2 files
- K3 lists "an award, reward or eligibility condition" and tells the judge to read the section intro; every Code4rena
  known-issues intro says "ineligible for awards". Read literally, every known issue would become payment_uncertain.
  The judges did not read it so, but the text must say that an unconditional ineligibility statement is not a condition.
- Drop "judges cannot word their way past it"; widen the check's wording with the Sentinel's 8 phrasings as a fresh,
  held-apart test (never tuned on).
- The judges here got a condensed packet of v5.1, not the candidate prompt file itself; the prompt file is untested.
- Runs 06 (Cap) and 07 (Monetrix) are not scanned by the check (other folder layout, no README); Cap holds one
  known-issue drop the check never sees.

## Limits
Small: 10 synthetic and 5 real items, one judge of each model per arm. The real items are from contests whose answers
are open. Unseen measurement is still the only way the candidate can be adopted (fixed condition, unchanged).
