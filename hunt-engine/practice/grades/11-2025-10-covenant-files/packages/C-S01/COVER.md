PRACTICE: never sent.

# Cover note: stale ETWAP after a full exit freezes the next depositors

## What it is
When a market's only holder leaves through the full-redeem branch (no redeem cap), `lastETWAPBaseSupply` keeps the old
market size, so `_checkRedeemCap` makes every redeem and swap to base of the next depositors revert until it decays
(13800 s for 20 WETH after a 1000 WETH exit). The strengthening test shows a leveraged holder held through a 5% WETH
drop receives 111654238052297546 wei (24.34%) less than if she could have sold at once.

## Why it is valid under the rules
- Rule line the severity rests on (rules file `validity-gate/rules/code4rena-2025-10-covenant.md`, section 2, Code4rena
  categorization written from memory): "Medium (2): Assets not at direct risk, but the function of the protocol or its
  availability could be impacted ..." and "a temporary denial of service: usually Medium if it is material and not
  trivially recoverable". TSK: confirm the wording against docs.code4rena.com by eye.
- README areas of concern ask: "Can a Covenant market be bricked (in situations where the collateral FDV is in an
  appropriate range)?" A 20 WETH market at 3000 USD is in range.
- Trusted roles: none acts; Eve, Alice and Bob are ordinary accounts.
- Known issues checked: "edge cases for the last user leaving a market where fees can be front-run" is about fees, not
  the ETWAP or the cap; admin, oracle, large-market, parameterization and irregular-ERC20 items do not apply.

## What a judge may push back on
1. **Design / in-code comment, or "temporary, self-healing, so QA".** The comment at LatentSwapLogic.sol:390 says the
   full redeem skips the redeem cap on purpose, and the README makes in-code comments binding. Our answer: we accept the
   skip; the comment says nothing about the ETWAP being left at a size the market no longer has, and the harm falls on
   other users. On "temporary": every exit is closed for 3 h 50 min (4 h 20 min in the second run) and the second test
   shows a measured shortfall from it. Strength: medium. A judge may still call a few-hour freeze QA, and the loss rests
   on a market move during the freeze, not on value taken by anyone.
2. **Duplicate / already reported.** The prior Pashov review (known-sources/audits, 2025-08-18) has M-03 "ETWAP logic
   allows grief attacks on redeem flow" (flash-mint spike of the ETWAP, resolved) and L-06 "ETWAP check blocks the last
   user from immediate full withdrawal" (resolved by adding the full-redeem skip). Our root cause is different: the
   skip added for L-06 empties the market without touching the ETWAP. Strength: medium-strong; a judge could still group
   it with other ETWAP/redeem-cap findings in this contest (duplicate risk with any warden reporting a stale ETWAP or a
   redeem-cap freeze is real).
Also: whether one actor can repeat this cheaply on purpose (deposit large, wait, exit in full) was not tested; the
report does not claim it.

## Eligibility notes
- Scope: `src/lex/latentswap/libraries/LatentSwapLogic.sol` and `src/lex/latentswap/LatentSwapLEX.sol` are in scope.
- V12 list: its only ETWAP item is the mint-cap boundary comparison (`<` vs `<=`), a different root cause.
- Mock: `MockChainlinkFeed` replaces the Chainlink aggregator (fresh, positive answers; the real adapter's checks are at
  `lib/euler-price-oracle/src/adapter/chainlink/ChainlinkOracle.sol:66-69`); tokens are plain OpenZeppelin ERC20s. The
  README says a PoC "must not mock any contract-initiated calls" and must use the repo's suite (`test/poc/C4PoC.t.sol`,
  `--match-test submissionValidity`). The feed is called by the in-scope oracle adapter, so before a real submission TSK
  should port the two tests into the repo's `C4PoC.t.sol` setup and its own oracle fixture (not available in our
  workspace). Practice package: noted, not done.
- Second candidate from the same run (not bundled, separate root cause): a dust holder keeping the last real holder out
  of the full-redeem branch (chunked exit, shortfall equal to fees), already measured as tiny.

## Rubric score
Rubric score: 9.5/10
- Missed: item 6 half (the severity sentence quotes Code4rena wording that our rules file copied from memory, unverified).
- Met: title (15 words, function + mechanism + effect), root cause with three quoted blocks and marked lines, runnable
  tests with command and pasted output, numbered steps with arithmetic, impact with party, amounts and preconditions,
  tested diff, 598 prose words with no hedges, one-line pre-emption of the design objection.

G1: yes (both tests replay; assertions show the reverts, the 13800 s wait and the 111654238052297546 wei shortfall)
G2: yes (every number is in the output, the test or the code; derived ones show the arithmetic)
G3: yes (Medium is the lowest H/M level; High is not claimed)
G4: yes (README known issues, out-of-scope list, trusted roles, V12 list and the prior review were read; see above)

## Pre-send checks
- Replay output pasted verbatim: yes (from the renamed re-run; every logged value is identical to PROOF.md, mapping in RUN.md).
- No internal test name, claim id or reviewer letter in REPORT.md: yes.
- Every mock or cheat named with the real behaviour: yes (`MockChainlinkFeed`, `TestToken`; `vm.warp`/`vm.snapshot` move time and branch the run only).
- Prose reads as one person explaining the bug, no empty template boxes: yes.
- Mitigation diff uses names that exist and compiles: yes (applied to a copy of `src/` and run).
