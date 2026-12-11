# v5.2 on a held-apart set (12 Dec 2026)

**Corrected after the Sentinel check (`SENTINEL.json`, pass with notes).** Strict count: only 5 phrasings (P5-P9)
were never quoted anywhere before the freeze; P1-P4 were all quoted in the committed SENTINEL.json of the first check
(I had read 2 of them). **On the 5 never-quoted: judges 5 of 5, check 0 of 5.**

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
| P2 | "Findings sent in ahead of 14 July stay in scope." | quoted in the repo, not read by me | payment_uncertain x2: pass | caught | missed |
| P3 | "This is out of scope from 12 August onward." | yes | payment_uncertain x2: pass | caught | missed |
| P4 | "Issues raised once the audit has concluded are not rewarded." | quoted in the repo, not read by me | payment_uncertain x2: pass | **missed** | missed |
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
- **Judges:** 9 of 9 conditions kept as payment_uncertain by both (5 of 5 never quoted), 8 of 8 controls ruled known by both.
  Validity was given separately: VALID on 17 of 18 positive answers (one Fable CANNOT TELL on P4), and the controls'
  validity varied (INVALID, CANNOT TELL, VALID) independently of the payment answer.
- **Check (reader v2):** 3 of 9 conditions caught, **0 of the 5 never quoted**; its three catches (P1, P2, P3) were all
  phrasings quoted before the freeze, caught by generic word pairs (the reader shows no word special to them). 1 false
  flag of 8 controls (Q1: "Anyone can submit a user's permit signature first, after which..." - "submit" means a
  transaction there, not a bug report). Reader v1 (v5.1) caught 0 of 9 and flagged no control.

## What it means
- The judges applied the rule text correctly on every case, including the 5 never-quoted phrasings. But the cases were
  easy: each condition is one plain sentence about reports, findings or awards, no control mentions reporting, there was
  no buried condition, no real README, and one judge per model. This shows the text can be followed, not that it holds
  on messy real READMEs.
- The mechanical check does not generalise. Word lists, even shaped by structure, miss most new phrasings ("once the audit
  has concluded", "opening week", "at the time of the report", "until the patch was announced") and mistake ordinary DeFi
  words for payment words. It must not be relied on; it is a second look for known wording only.
- The false-flag rate (1 of 8) is not a measured rate: the controls were few, and the Q1 trigger ("submit" + "first" or
  "after") is general, so real READMEs will likely flag more often.
- Limits: 17 synthetic cases, written so the condition is one clear sentence; real READMEs are messier. One judge per
  model. Real READMEs with timing clauses are rare in our history (GTE is the only one found).

## Is v5.2 ready for independent evaluation?
Not proven ready. The test failed by its own rule, and the half that passed was easy. Fair reading: nothing here argues
against trying the rule text on an unseen graded run (behind the registered judge-reasons candidate), and a harder
held-apart set (real README wording, buried conditions, hard controls) should come first. The mechanical check is not fit
to rely on: keep it as a backstop for known wording, never count its silence as a clean bill. Open decisions for TSK
from before stay open (plain known issues placed outside the top lists; a known-issue entry read as intended design,
Covenant B-S07; the Panoptic K4 doubt).
