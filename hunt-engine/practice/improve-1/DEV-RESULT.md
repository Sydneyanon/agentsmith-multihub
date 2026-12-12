# Improve-1 development result (12 Dec 2026)

**Development only.** The cases are the used-up R2 cases. The sweep checklist was written from these cases' misses, so
the numbers below flatter the new methods. They justify a fresh-case test; they prove nothing on their own.
Spend: US$11.11 of the operator's US$25 development cap (`dev-results/ledger-dev.jsonl`).

## Item 3: partition sweeps on hybra (5 sweeps vs the 2 R2 base reviewers)

| | Base, R2 (A + C) | Sweeps (S1–S5) |
|---|---|---|
| Cost | US$5.09 | US$5.73 |
| Claims | 10 | 11 |
| Paid H/M bugs claimed (blind matcher) | **1 of 10** (H-01) | **6 of 10** (H-01, M-02, M-03, M-05, M-06, M-09) |
| Claims whose test passes (Sentinel re-run) | not checked | 11 of 11 |
| Sentinel: genuine Medium/High | not checked | 6 of 11 |
| Paid bug AND Sentinel-genuine | — | 4 (H-01, M-03, M-05, M-06) |
| Sentinel-genuine, not in the paid list | — | 2 (S1-01 delegation wipe, S2-02 gauge weight over-allocation): unpaid but possibly valid |
| Neither paid nor Sentinel-genuine (false alarms) | — | 3 of 11 (S3-03, S4-02, S4-04, all rated Low) |

Three of the six paid bugs are in GaugeCL. Sweep S3 reached them by mocking the missing pool code; the R2 reviewers
never reached them.
Run notes:
- S4 hit its cost backstop at about US$1.77, after marking all 53 of its functions checked; 2 of the 6 matches came
  from it.
- The first matcher run was misconfigured (cap left US$0.25, no output) and was rerun once at US$2.

## Item 2: rescue v2 (Code4rena severity, route B, T3) on the same 83 dismissed items

| | Rescue v1 (R2) | Rescue v2 (dev) |
|---|---|---|
| Paid bugs recovered from the dismissed pile | 0 of 4 | **1 of 4** (sukukfi M-01, Sentinel-confirmed Medium) |
| False claims | 0 | 0 |
| hybra M-05 (CL code missing) | not triggered | **blocked**, with the missing code named (correct) |
| bitvault M-02, hybra M-02 | dismissed "no oracle harm" | proven by test, then rated **Low** by rescue |
| Cost | US$4.21 | US$2.78 |

## New finding: our model graders are stricter than the paying judges

Contest judges paid Medium for hybra M-02 and M-09 and bitvault M-02. Our agents (rescue, Sentinel) proved all three
and rated them Low, with reasons such as:
- "the user can avoid it";
- "an emergency mode set by the trusted council";
- "another function can be used instead".
Sentinel's "independent confirmation" therefore undercounts paid findings. The fix is to calibrate it against judged
outcomes we already hold (accepted vs rejected past findings), not to loosen it by hand.

## Case preparation: completeness check (tools/completeness.py)

- **hybra: PARTIAL.** The CL pool, factory, position manager and pair factory are missing. They cover the functions
  of 4 of hybra's 10 paid bugs.
- **sukukfi: COMPLETE.**
- **bitvault:** only live external protocols are missing (Uniswap, Curve, rETH, wstETH), which needs a fork or mocks.
Run it at case preparation, before any reviewer is paid.
