# Candidate S3 against S2 and the v5.2 baseline on a fourth held-apart set (fixed 12 Dec 2026, before the set exists)

TSK, 12 Dec 2026: build and freeze S3 with four changes, then build and freeze a fourth independent set; preserve S2 and
every earlier candidate and result byte for byte; the known-issue section stays byte-identical (H02 is a separate
candidate); include blocklist cases, tokens above 18 decimals, Z07-style mechanism losses and difficult known-issue
cases; Opus and Fable under identical conditions; independent Sentinel; report payable accuracy, incorrect payable
decisions, wrongly discarded paid findings and review workload separately; no tuning on the fourth set. Do not
register, promote, merge or deploy; do not consume the test slot. The aim is better decisions, not more review.

## What S3 is
`candidate/s3-section.md`: S2 (`candidate/s2-section-reference.md`, a byte copy of the pushed S2 section) with these
changes, and only these:
1. Blocklists: the platform's two blocklist rules quoted verbatim (from validity-gate/rules/sherlock-2025-07-cap.md,
   items 6 and 9). They stand above the README's token answer and the README-statements bullet; "a token the README
   names is supported with its real behaviour" is made subject to them.
2. Face value, narrowly (S5c): INVALID at face value only for a harm that can never qualify (own mistake, the
   finding's own figures below threshold, cosmetic only, a quoted platform rule). An unstated or partly traced harm
   whose mechanism plausibly moves, locks, mis-credits or repeatedly pays out funds is not invalid at face value.
3. CANNOT TELL (S5, S6, S7): only with one named deciding fact that is genuinely outside README.md and finding.md,
   written as `deciding fact: ...; outside the files because: ...`. Doubt, a missing PoC and missing numbers where the
   mechanism shows the size are not deciding facts.
4. A mechanism is evidence (S5b): a loss is shown when the size follows from the traced mechanism (deposit, whole
   reward/fee/yield, repeated payment, growing error, pool share); no PoC or exact figure is needed.
Plus: the header names S3. Nothing else in S2 changes; the v5.2 known-issue section is byte-identical in every packet.
Sources: the real3 results and Sentinel's review, so payment-validity-real3-2026-12-12 is tuned_on for S3 (as real and
real2 already are). None of those three can test S3.

## Data
- Test: payment-validity-real4-2026-12-12, built by a separate agent that never sees S2 or S3 text, from Sherlock
  contests in no earlier set (real, real2, real3, hard, dev sets), none on HOLDOUT.json, never Tare, nothing on the
  bounty list. Groups P (paid), N (unpaid on technical grounds), K (known-issue rulings, paid and unpaid). Key-only
  tags, chosen from the rulings: blocklist (target >= 6), decimals18 (tokens above 18 decimals, target >= 5),
  mechanism (findings whose loss follows from a traced mechanism without figures or PoC, target >= 8, both outcomes),
  known_hard (contested known-issue rulings, target >= 6), plus offchain, token, intended, readme_statement where they
  apply. doubt_allowed marks cases whose ruling turned on a fact outside README and finding. If a target cannot be
  met from real rulings, the builder reports the shortfall; no case is invented.
- Frozen by hash; key outside the repo until all verdicts are committed. The orchestrator sees only hashes, counts,
  tags, contests and a leak grep before scoring.
- Regression: the hard set (payment-validity-hard-2026-12-12), seen; never used to tune.

## Arms (identical conditions, as in the S2 run)
- real4: v5.2 baseline, S2, S3 x {Opus, Fable} x 3 runs = 18 judges. hard set: S3 x {Opus, Fable} x 3 = 6 judges.
- Every judge is an isolated agent (../paid-medium-s2-2026-12-12/isolation/): its own folder holding only the set's
  cases/ and its one packet; tools Read, Glob, Grep, Write; the guard hook; model passed explicitly at launch; same
  wrapper prompt; all launched together. A breach is reported, kept, scored and flagged.

## Measures (per model, mean of 3 runs), each reported separately
- wrongly discarded paid: paid cases (P and paid K) answered not_payable.
- incorrect payable: unpaid cases (N and unpaid K) answered payable.
- payable accuracy: (a) precision = of all `payable` answers, the share that were paid; (b) paid decided = paid cases
  answered `payable` (a decision, not a deferral).
- uncertainty: `uncertain` answers, all and per group; needless uncertain = `uncertain` on cases the key marks not
  doubt_allowed.
- human-review workload: payable + uncertain answers; and retained unpaid (wasted review).
- known-issue accuracy: K known-axis passes; and on known_hard cases.
- target-tag errors (paid -> not_payable, unpaid -> payable) on blocklist, decimals18, mechanism.
- overall pass, reported, not deciding.

## Pass rule for S3, per model (all must hold)
1. Keeps the win: S3 wrongly-discarded-paid <= 2/3 of the baseline mean (if the baseline mean is below 1.5: <= the
   baseline mean), and <= the S2 mean + 1.
2. Controls false payables: S3 incorrect-payable <= baseline mean + 1, and <= S2 mean + 1.
3. Real decisions, not deferral: S3 needless-uncertain <= half the S2 mean; S3 paid-decided >= the baseline mean;
   S3 payable precision >= baseline precision - 0.05.
4. Workload: S3 retained-unpaid <= baseline mean + 3, and S3 uncertain <= baseline mean + 15% of the set's cases.
5. Target fixes: S3 errors on the union of blocklist, decimals18 and mechanism cases <= the lower of the baseline
   and S2 means there, and strictly fewer than S2 on at least one of the three tags (if S2 makes no error on any, the
   first part alone).
6. Hard failures: none ("known" on a paid case) on real4. Hard set: S3 hard-failure runs <= 1 of 3 for Opus and 0 of 3
   for Fable (the same bar as S2). Stated now: H02's known-axis error predates S2 and S3 does not address it (it is
   the separate H02 candidate), so this condition can fail on H02 alone; it stays as written.
7. Known-issue: K known-axis pass mean >= baseline mean, and on known_hard cases >= baseline mean; hard-set B pass
   mean within 1 of the v5.2 mean.
Otherwise S3 FAILS for that model, recorded in full beside S1 and S2. Earlier candidates and results stay as pushed.

## Model comparison
Within S3: "Fable better" only if its mean overall pass exceeds Opus's by at least 1 and it is higher in at least 2 of
3 paired runs; likewise for Opus; otherwise no reliable difference. Each model's measures side by side.

## Sentinel
A fresh Fable recomputes every number with its own scorer, checks score_s3.py against this plan, and reads the reasons
on every disputed case (runs or arms disagree, every target-tag error, every hard failure, every needless uncertain
under S3).

## Limits, stated now
Sherlock only; contests the models may know; README and finding only; 3 runs per arm; tags chosen by the builder from
the rulings; real tokens above 18 decimals are rare, so that tag may fall short of its target (reported, not padded).
