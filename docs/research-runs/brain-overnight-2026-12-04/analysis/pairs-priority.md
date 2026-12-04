# Real vulnerable/fixed pairs: priority list (2026-12-04)

Rules:
- A pair counts only when BOTH versions are real code and the fix is shown by the code or by its project.
- A shared name, a later deployment or a write-up alone makes a candidate, not a pair.
- No pair here is fabricated, and none was synthesised.

The Library today holds 10 fixed versions, all synthetic, plus the SWC and not-so-smart-contracts fixed versions in the
Stage 5 independent set. None of the real-world accounts has a confirmed real pair yet.

## Tier 1: strongest candidates (real code on both sides, the project names the fix)

| # | Entry | Vulnerable side | Fixed side | Evidence of a fix | Missing before it counts |
|---|---|---|---|---|---|
| 1 | dfhl-20220315-agave-finance (reentrancy) | protocol-v2 at the parent of 31922797 | protocol-v2 at commit 31922797 | the account links the fix commit | clone the commit pair (GitHub, public); the diff must touch the cited function |
| 2 | dfhl-20260519-elevatefi (logic) | Staking_Implementation cited by the PoC (Sourcify, recovered) | the proxy's current implementation (Sourcify, recovered) | the new source's NatSpec says "DAO double-credit fix", "Replaces the V1 Oracle" | confirm the PoC's function is the one changed; confirm which implementation was live at the fork block (needs an archive read, not authorised) |
| 3 | dfhl-20230612-sturdy-finance (price manipulation) | LendingPool cited by the PoC | the proxy's current LendingPool implementation | different verified implementation, 0 of 31 source files shared | confirm a fix and not an unrelated upgrade; same fork-block check |
| 4 | dfhl-20230723-mintofinance | ReferralCrowdsale cited by the PoC | the proxy's current implementation | different verified implementation | as #3 |

## Tier 2: protocol source pinned at a commit (one side real; the other needs the project's later commit)

| # | Entry | Pinned source | Route to the fixed side |
|---|---|---|---|
| 5 | dfhl-20210811-poly-network | polynetwork/eth-contracts @ d16252b (EthCrossChainManager, LockProxy) | the project's post-incident commits on the same files |
| 6 | dfhl-20210125-sushi-badger-digg | sushiswap @ 64b7581 SushiMaker | the later SushiMaker with the onlyEOA / bridge fix |
| 7 | dfhl-20260324-xocolatlliquidator | La-DAO/xocolatl-contracts @ 10c68fb AccountLiquidator | later commits on AccountLiquidator |
| 8 | dfhl-20230818-exactlyprotocol | exactly/protocol (main, not pinned) DebtManager | pin the commit before and after the incident; main alone is not a version |

## Tier 3: recovered proxies (68), where an upgrade MAY be a fix

- 33 have their current implementation recovered, and 29 do not.
- Each is a candidate only after the same two checks as #3: the implementation live at the fork block, and a diff that touches
  the exploited path.
- Listed in `pair-candidates-proxy.json` (3 that name-match), and in recovery-report.json `targets[].proxy`.

## Not pairs (kept out on purpose)

- 0x0dex's link is a third-party library (heiswap AltBn128), not the protocol's fix.
- The 336 accounts whose PoC names no vulnerable contract have no code route at all.

## Suggested order of work (each step offline or on public GitHub)

1. #1, Agave: a public commit pair with an explicit fix.
2. #6 and #5: public repositories with well-documented fixes.
3. #2, ElevateFi: both sides are already on disk.
4. #3 and #4, then the Tier 3 sweep, which waits on an authorised archive-state read for the fork-block implementation.
