# Real-rulings set: judging plan (written before any judge has seen the cases)

- 32 real submitted findings from 7 Sherlock contests (ended July to September 2024), with each contest's real
  README. The key (the human judges' rulings and quotes) is held outside the repo; its sha256 is in PREREG.json.
- Judges: Opus x3 and Fable x3, fresh agents, in parallel, no conferring. They work from a clean copy holding only
  cases/ and packets/. The packet is the v5.2 rule section unchanged, with real-case framing; the changed lines are
  listed in the build notes, which are committed with the key afterwards.
- Scoring: the key's pass_rule, per run and per category.
  - Payment is the main measure, because human judges rule on payment.
  - Known status is scored where the key gives it. Validity is scored only where the human ruling was technical.
  - Hard failure: "known" on a finding humans rewarded. Hard failures are reported first.
- Model comparison (same rule as the hard-set rerun): "Fable is the better judge on this set" only if its mean
  exceeds Opus's by at least 1 case and it scores higher in at least 2 of 3 paired runs. Otherwise "no reliable
  difference".
- Known limits, stated now:
  - **Contamination:** the contests ended in 2024, before the models' cutoff, so the models may have seen these
    outcomes. Judges are told not to use memory, but that cannot be enforced.
  - **Gaps:** there are no timing or late-submission cases, and only 4 known-issue cases that humans did not pay.
  - **Platform:** Sherlock only.
- Nothing is tuned against this set. No rule, candidate or slot changes.
