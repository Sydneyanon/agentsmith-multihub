# What the from-memory judging rules cost practice runs 06-12 (re-gate, 11 Dec 2026)

Re-judged by an Opus agent from write-ups and READMEs only (no code). Verdicts were written before each grade file was
opened; per-run files: 06..12-*-rejudge.json in this folder.

## Bottom line
- 6 drops would pass under the verbatim rules (run 07 A-C01, C-01, D-01, D-02, D-04; run 10 D-S04). All 6 are false
  alarms: none matches a judged High/Medium.
- No judged bug was lost to the from-memory text. Judged H/M we dropped were lost to "impact not shown", likelihood or
  "conservative" readings, a README out-of-scope sentence, or a write-up missing the judged angle.
- Judged H/M dropped and still dropped: run 08 H-03, M-03, M-09; run 12 H-03, M-04 (partial). About $14.4k in the grade
  files' estimates. Only run 12 M-04 ($4,214) touches a rules difference (the "substantively distinct attack path"
  exception), and our write-up did not contain the judged angle.
- Estimated cost of the wrong text on this sample: about $0. The verbatim text would have added false alarms, mostly in
  run 07 (trusted-role and temporary-DoS lines).

## Correction to commit b0c8804
Its message ties GTE H-03 to the README "fill rounding" entry and the missing C4 text. The grade file says H-03 is the
amend / transient-limit issue (K-D02), dropped on the README's own out-of-scope sentence, which continues:
"submissions created prior to the dissemination of the code walkthrough will be considered in-scope". The rules text
was not the cause; the drop ignored the second half of that sentence.

## Rules-text differences (from-memory section 2 vs validity-gate/rules/platform/code4rena.md)
1. Known issues: verbatim keeps prior-audit items "generally" known but valid with a substantively distinct or
   higher-severity attack path; no bot-finding mention. The exception is about prior audits, not README out-of-scope lines.
2. Dust: verbatim says dust loss (rounding, marginal fee variation) is QA/Low; memory had no rule.
3. Fees/yield/DoS: verbatim treats fee loss like capital loss; matured yield can be High, unmatured capped at Medium;
   no temporary-DoS carve-out ("availability could be impacted" is Medium).
4. Trusted roles: verbatim: reckless admin mistakes invalid, privilege misuse QA, privileged functions used with
   reasonable assumptions up to Medium.
5. Future code: verbatim: may be valid if the root cause is in scope (memory said invalid).
6. Missing from memory: weird tokens out of scope unless listed, unused views QA, library fault vs misuse, user-mistake
   findings QA at best, event-only impacts Low, approve race invalid.
7. Duplicates: memory invented 25/50/75% partial credit; verbatim gives no percentages.
8. Also flagged: the V5-candidate gate prompt tells Code4rena judges "Constrained losses are Medium on Sherlock".

## Per run
| Run | Re-judged | Now pass | Match judged H/M | False alarms | Judged H/M still dropped |
|---|---|---|---|---|---|
| 06 Cap | n/a (Sherlock text was verbatim) | 0 | 0 | 0 | none |
| 07 Monetrix | 38 | 5 | 0 | 4 roots | none |
| 08 Panoptic | 29 | 0 | 0 | 0 | B-03=M-03 ($8), A-S04/B-S12=H-03 ($1,273), C-S02=M-09 ($172) |
| 09 Ekubo | 52 | 0 | 0 | 0 | none lost (same root kept in PROBABLE) |
| 10 Sequence | 13 | 1 | 0 (no judged H/M) | 1 | none |
| 11 Covenant | 33 | 0 | 0 (no judged H/M) | 0 | none |
| 12 GTE | 63 | 0 | 0 | 0 | K-D02=H-03 ($8,711), B-S14=M-04 partial ($4,214) |

## Caveats
Write-ups and README only, no code; "current" arm used as the run's decision; the agent had seen b0c8804's message
before re-judging run 12; run 07 has no sealed README (rules-file excerpt used); payouts are the grade files' estimates;
all contests predate the model cutoff, so the agent's own verdicts carry memory risk too.
