# Paid-Medium rejections: investigation and candidate test plan (fixed 12 Dec 2026, before any candidate exists)

TSK, 12 Dec 2026: "stop discarding vulnerabilities that contest judges actually accept and pay." Do not promote a judge,
register a candidate, change the test slot, merge or deploy.

## Data roles
- **Development set:** the 32-case real-rulings set (payment-validity-real-2026-12-12). The analysis and the
  candidate's design use it only.
- **Held-apart set:** payment-validity-real2-2026-12-12, built by a separate agent from at least 7 other Sherlock
  contests. Its key is held outside the repo, and the set is frozen by hash before any candidate exists.
  - Groups: P = paid, contested on severity / design / admin / reachability grounds; N = unpaid on those same grounds;
    K = known-issue rulings.
  - The candidate is frozen (hash committed) before any judge sees it. The key enters the repo only after every
    verdict is committed.
- **Known-issue regression set:** the hard synthetic set (payment-validity-hard-2026-12-12), already seen; used only to
  detect regression, never to tune.

## Arms (identical conditions)
- Baseline packet (the v5.2 packet as used on the real sets) and candidate packet, each x {Opus, Fable} x 3 runs, on
  the held-apart set.
- All 12 runs use the same cases, the same file limits and the same wrapper prompt, launched together.
- Opus and Fable are separate candidates: each is compared with its own baseline.
- The candidate keeps the v5.2 known-issue section byte-identical; it may only add severity and evidence rules.

## Measures (per model, mean of 3 runs)
- **Paid-discard rate (primary):** P-group answers with payment not_payable. "uncertain" counts as retained.
- **Cost:**
  - unpaid false-payable: N-group answers "payable";
  - unpaid retained: N-group answers payable or uncertain (this is reviewer load).
- **Known-issue guard:**
  - hard failures ("known" on a paid finding) must be 0;
  - the K-group pass rate must not fall below that model's baseline;
  - on the hard set, a candidate run per model: no "known" on A or C cases, and known-axis passes on B within 1 of
    that model's v5.2 mean.

## Pass rule, per model (all must hold)
1. Paid-discard rate falls by at least one third against the same model's baseline mean.
2. N-group false-payable rises by at most 2 cases (mean).
3. Zero hard failures, on both the held-apart set and the hard set.
4. No known-issue regression, as defined above.

Otherwise: FAIL, reported in full.

## Model comparison
Within the candidate arms, by the earlier rule: "Fable better" only if its mean pass count exceeds Opus's by at least
1 and it is higher in at least 2 of 3 paired runs.

## Limits, stated now
- The contests are from 2024, so contamination is likely.
- Judges see the README and the finding only, no code.
- Sherlock only.
- 3 runs per arm.
