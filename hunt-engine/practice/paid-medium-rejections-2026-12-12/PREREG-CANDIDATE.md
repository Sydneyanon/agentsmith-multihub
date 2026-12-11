# Candidate S1 (severity and evidence rules): frozen before any judge sees the held-apart set (12 Dec 2026)

Not registered, not queued, not in the candidate slot (RC-20261209-judge-reasons keeps it). Practice measurement only.

## What is frozen
- `candidate/severity-evidence-section.md`: the only new text. Written from ANALYSIS.md (dev set, 32 cases) alone.
- `candidate/v52-known-issue-section.md`: the v5.2 known-issue section, cut byte-for-byte from the dev packet. It is
  byte-identical in the held-apart packet and the hard-set packet (checked).
- `candidate/judge-real2-candidate.md` and `candidate/judge-hard-candidate.md`: the baseline packets with the new
  section inserted immediately before "## Version 5.2 candidate". Removing it gives the baseline packet byte for byte
  (asserted when built). Nothing else differs, the JSON return line included (the new section asks for two extra fields).
- Baseline packets: `payment-validity-real2-2026-12-12/packets/judge.md` (as frozen by the set's builder) and
  `payment-validity-hard-2026-12-12/packets/judge.md`.
- Hashes: `PREREG-CANDIDATE.json`.

## What I had seen when writing it
The dev-set analysis only. Of the held-apart set I had checked file hashes, the key hash, the counts per group and
contest (from its PREREG.json) and a leak grep whose output was empty. I had not read any case, the packet's items or
the key.

## Runs (identical conditions)
- Held-apart: baseline and candidate x {Opus, Fable} x 3 runs = 12 fresh agents launched together, each in its own
  clean copy holding only that set's cases/ and the one packet it uses (baseline judges never see the candidate packet
  and the reverse). Same wrapper prompt apart from the packet path. Model passed explicitly.
- Known-issue regression: one candidate run per model on the hard set (clean copy, cases/ and the candidate packet
  only), compared with that model's four v5.2 runs (verdicts/ and reruns/verdicts/).
- Verdicts are committed before the held-apart key enters the repo. Scoring and the pass rule are PLAN.md's, unchanged.
  Sentinel (a fresh Fable) checks the scores and reads the reasons for unsupported grounds and over-retention.

## Known limits, stated now
- The section quotes Sherlock criteria as Sherlock's judges quoted them in 2024 discussions; it is Sherlock-specific.
- On the hard set the finding is an inline JSON item, not a finding.md; the section's wording ("the two files") is
  kept unchanged there.
- S5 can be gamed by answering CANNOT TELL everywhere: the N-group "retained" count (PLAN.md cost measure) shows it.
