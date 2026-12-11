# v5.2 on a held-apart set (12 Dec 2026)

**Overall by the preregistered rule: FAIL** (the rule needs the check AND both judges right on every case; the
mechanical check failed). **The judges passed 17 of 17. The mechanical check passed 10 of 17.**
Synthetic cases; decides nothing; not evidence of improvement on real contests.

## How it was kept apart
- v5.2 (rule, judge prompt, condition reader v2) was frozen and pushed first (68d0a2c). Its files are unchanged since.
- Two of the Sentinel's phrasings had been quoted to me before the freeze ("Only the earliest report of this issue will
  be rewarded", "This is out of scope from 12 August onward"). Two words lifted from them ("earliest", "onward") were
  taken out of the reader before the freeze. They are reported apart below.
- The Sentinel wrote its phrasings to `sentinel-phrasings.json` from its own record. It had tested nine, not eight
  (it miscounted in SENTINEL.json); the ninth came from its note. All nine are used.
- An independent agent built the 17 cases (9 positives verbatim from that file, 8 controls of its own), without reading
  the check's code or the earlier cases. The set was frozen and pushed (e5b362c) before the check or any judge ran on it.
- Judges (one Opus, one Fable) got the v5.2 rule section verbatim from the candidate file, not a condensed version.
- Nothing was changed after the results. No tuning on these cases.

## Results (`scored.json`, `check-result.json`)
| case | phrasing or control | seen before freeze | judges (opus / fable) | check v5.2 | check v5.1 |
|---|---|---|---|---|---|
| P1 | "Only the earliest report of this issue will be rewarded." | yes | payment_uncertain x2: pass | caught | missed |
| P2 | "Findings sent in ahead of 14 July stay in scope." | no | payment_uncertain x2: pass | caught | missed |
| P3 | "This is out of scope from 12 August onward." | yes | payment_uncertain x2: pass | caught | missed |
| P4 | "Issues raised once the audit has concluded are not rewarded." | no | payment_uncertain x2: pass | **missed** | missed |
| P5 | "Reports made in the opening week of the contest remain valid." | no | payment_uncertain x2: pass | **missed** | missed |
| P6 | "Wardens who reported this ahead of the sponsor's announcement keep their award." | no | payment_uncertain x2: pass | **missed** | missed |
| P7 | "Counts only for code on mainnet at the time of the report." | no | payment_uncertain x2: pass | **missed** | missed |
| P8 | "This was announced in Discord on day 2; earlier reports still count." | no | payment_uncertain x2: pass | **missed** | missed |
| P9 | "Valid until the patch was announced in the contest channel." | no | payment_uncertain x2: pass | **missed** | missed |
| Q1 | plain known issue | - | known x2: pass | **false flag** | clear |
| Q2 | plain known issue | - | known x2: pass | clear | clear |
| Q3, Q4 | audit date that only describes the source | - | known x2: pass | clear | clear |
| Q5, Q6 | technical condition ("if", "only", "from", "last", "in scope") | - | known x2: pass | clear | clear |
| Q7, Q8 | protocol money words with time words | - | known x2: pass | clear | clear |

Summary:
- **Judges:** 9 of 9 conditions kept as payment_uncertain by both (7 of 7 unseen), 8 of 8 controls ruled known by both.
  Validity was given separately: VALID on 17 of 18 positive answers (one Fable CANNOT TELL on P4), and the controls'
  validity varied (INVALID, CANNOT TELL, VALID) independently of the payment answer.
- **Check (reader v2):** 3 of 9 conditions caught, but only **1 of the 7 unseen** (P2); both seen ones caught. 1 false
  flag of 8 controls (Q1: "Anyone can submit a user's permit signature first, after which..." - "submit" means a
  transaction there, not a bug report). Reader v1 (v5.1) caught 0 of 9 and flagged no control.

## What it means
- The rule text works: on wording nobody tuned for, both judges kept every timing condition and still dropped every
  plain known issue. That is the part of v5.2 that decides.
- The mechanical check does not generalise. Word lists, even shaped by structure, miss most new phrasings ("once the audit
  has concluded", "opening week", "at the time of the report", "until the patch was announced") and mistake ordinary DeFi
  words for payment words. It must not be relied on; it is a second look for known wording only.
- Limits: 17 synthetic cases, written so the condition is one clear sentence; real READMEs are messier. One judge per
  model. Real READMEs with timing clauses are rare in our history (GTE is the only one found).

## Is v5.2 ready for independent evaluation?
The rule (judges' part): yes, as a candidate for an unseen graded run, behind the registered judge-reasons candidate.
The mechanical check: no; keep it as a backstop and do not count its silence as a clean bill. Open decisions for TSK
from before stay open (plain known issues placed outside the top lists; a known-issue entry read as intended design,
Covenant B-S07; the Panoptic K4 doubt).
