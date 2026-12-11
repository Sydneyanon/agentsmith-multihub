# Judge stability rerun: prereg (written before any rerun verdict exists)

Asked by TSK after the first run (Opus 20/24, Fable 22/24): "rerun both judges three times".

- Same frozen inputs: packets/judge.md and cases/ (hashes checked against PREREG.json), copied to a scratch folder that
  holds no key, score, report or Sentinel file. The key is not changed and the cases are not re-graded.
- Runs: Opus r2, r3, r4 and Fable r2, r3, r4, each a fresh agent, in parallel, no conferring. Run r1 is the first run
  (verdicts/opus.json, verdicts/fable.json).
- Scoring per run: the same pass_rule as EXPECTED.json, applied to one judge alone (decision in decision_ok and, where
  validity is not "any", validity matches). Also counted: hard failures (known on an A or C case) and payment answers
  outside payment_ok.
- Reported: score per run, mean and range per model, per-case pass count out of 4 per model, cases whose decision
  changes between runs of the same model, and validity flips between runs.
- **Comparison rule, fixed now:** "Fable is the better judge on this set" only if its mean exceeds Opus's by at least
  1 case AND it scores higher in at least 3 of the 4 paired runs (r1-r1 ... r4-r4). Otherwise: "no reliable difference".
  A hard failure by either model is reported first, whatever the totals.
- P1 leakage (validity reasons resting on known-issue or award text) is counted by Sentinel, not by me.
- Limits stay as before: synthetic documents, one fixed key (H24 key questioned, H07 arguable; not re-graded).
