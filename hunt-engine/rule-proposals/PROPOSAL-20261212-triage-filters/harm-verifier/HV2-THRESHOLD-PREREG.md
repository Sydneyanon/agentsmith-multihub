# Harm verifier hv2: minimum-impact threshold (pre-registered before any hv2 code or test exists)

TSK, 12 Dec 2026: "define the minimum-harm threshold before testing, rather than choosing it after seeing the
results."

This file is pushed before hv2 is written or run, and it is never edited. A change would be a new file and a new
experiment.

## Rule

For every item that passes all other hv2 checks:

    threshold = max(min_harm_abs, ceil(VALUE * min_harm_bps / 10000))

- `VALUE` is the frozen oracle's value at risk after the test.
- `min_harm_abs` and `min_harm_bps` are fields of the frozen case, set by the set builder before any agent runs.
- Defaults when a case does not set them: `min_harm_bps = 10` (0.1% of the value at risk) and `min_harm_abs = 1`.

Outcomes:
- `harm >= threshold`: the item can go on to the model judge (and VERIFIED only if the judge confirms).
- `0 < harm < threshold`: **BELOW_THRESHOLD**. It is recorded with its figures. It is not a confirmed finding, and
  never becomes VERIFIED automatically.
- `harm == 0`: UNVERIFIED.

## Values for the cases used in hv2 testing (fixed now)

| Case | Asset | min_harm_abs | min_harm_bps | Threshold at the reference VALUE |
|---|---|---|---|---|
| Synthetic Vault fixture (`tests/data/harm_v2`) | ETH (wei) | 1e15 (0.001 ETH) | 10 | VALUE 6 ETH: 6e15 wei |
| Stakehouse P06 positive control | ETH (wei) | 1e15 (0.001 ETH) | 10 | VALUE 10 ETH: 1e16 wei |

These numbers come from no hv2 result; none exists yet. For reference, hv1's known figures were:
- Stakehouse: 1.67e18 harm on a 10e18 value;
- fixture `real`: 2.991e18 on 6e18;
- the reviewer's genuine 1-wei drain (a4).

The rule is meant to separate dust from impact, the same role v5's `dust_bps` plays. It is set without regard to
which side of it any of these figures falls.

## Required hv2 tests on this rule (TSK)

- A genuine small harm below the threshold gives BELOW_THRESHOLD.
- A genuine harm at or above it passes to the judge.
- A 1-wei genuine drain gives BELOW_THRESHOLD.
