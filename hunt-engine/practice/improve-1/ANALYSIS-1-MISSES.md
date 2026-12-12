# Improve-1, item 1: why AgentSmith missed 13 of 16 paid bugs on the R2 cases (12 Dec 2026)

Data: R2's frozen base-run outputs (6 runs), rescue decisions and the blind matcher (all after OUTPUTS.sha256, so the
key may now be read for these three cases). These cases are now **development cases only**.
Spend: US$0 (operator analysis, no model runs).

## Where each paid bug was lost

| Stage lost | Count | Bugs |
|---|---|---|
| Claimed by a base reviewer (found) | 3 | sukukfi H-01, M-03; hybra H-01 |
| A. Reproduced by rescue, then dismissed on the harm standard | 3 | sukukfi M-01 (vault unregister DoS), bitvault M-02 (whitelist bypass), hybra M-02 (rewards lost on emergency withdraw) |
| B. Dismissed as "cannot check: dependency source missing" | 1 | hybra M-05 (GaugeCL rollover; CLPool absent) |
| C. Code not in our workspace at all | 1 | hybra M-01 (CLFactory / dynamic fee module absent) |
| D. Buggy function never mentioned by any reviewer | 4 | bitvault M-01 (WBTC 8 decimals in liquidation maths); hybra M-06 (GaugeCL claimFees), M-08 (VotingEscrow same-tx checkpoint), M-09 (GaugeCL accepts unverified pools) |
| E. Function mentioned, bug not seen | 4 | sukukfi M-02 (stale redemption liabilities; fulfillRedeem 10 mentions); hybra M-03 (first depositor; deposit 28 mentions), M-04 (dust vote blocks poke), M-07 (claimRewards always reverts) |

How this was checked:
- **D vs E:** the bug's key functions (from the judged report) were counted in all reviewer outputs (claims and
  dismissed notes). D = 0 mentions of every key function.
- **A and B:** these come from rescue's own recorded reasons.
- **C:** the files do not exist in the workspace.

## What it means

1. **Case preparation dropped code (B, C: 2 bugs, and it touches up to 4 of hybra's 10).** Hybra's concentrated-liquidity
   contracts (CLPool, CLFactory) were absent, so GaugeCL, which calls them, could not be tested. Nothing in our setup
   flagged the missing source. Fix: a completeness check at case preparation. Every external contract that in-scope
   code calls must be in the workspace, or the case is marked partial before any reviewer runs.
2. **The harm standard is narrower than the judges' (A: 3 bugs).** Rescue required loss measurable by the frozen value
   oracle. The judges paid Medium for blocked functions, bypassed restrictions and misallocated rewards. Sentinel
   already uses Code4rena's rules; rescue and hv2 do not. → item 2.
3. **Coverage of large code is thin (D: 4 bugs).** Two reviewers per case, each reading the whole codebase, never reach
   some functions. On hybra (5,056 lines, 30 files) and bitvault (8,581 lines, 68 files) whole entry points went
   unmentioned. On sukukfi (1,717 lines) every relevant function was discussed. → item 3.
4. **Depth on covered code (E: 4 bugs).** Three of the four are well-known patterns: first-depositor share inflation,
   griefing DoS through dust, a call that always reverts on an integration path. A per-function checklist of these
   classes should catch some. → part of item 3.
5. **Availability bugs are a blind spot throughout.** At least 5 of the 13 misses are "something stops working" bugs:
   sukukfi M-01, hybra M-04, M-07, M-09, and sukukfi M-02 partly. Our whole stack measures value moved, not
   functions blocked.

## Data quality

- The matcher is one Opus run per case. All counted matches were rated high confidence.
- Mention counts use function names, so a reviewer could have read a function without writing about it. D means
  "nothing written about it", not "never opened".
- Three cases and 16 bugs: directions, not rates.
