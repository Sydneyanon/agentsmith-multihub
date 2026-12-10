PRACTICE: never sent.

# Cover note: credited-shares "rounding haircut" bills the last long closer for protocol loss

## What it is
After a protocol-loss liquidation lowers the ct0 share price, closing longs removes more credited shares than opening
them added, and the rounding-haircut branch bills the whole leftover gap to the last closer. In the test the last of two
identical 1e21 longs pays 27,838,361,898,656,950,576 wei and the first pays 0; a small last long cannot close.

## Why it is valid under the rules
- README invariants (lines 392-393): "When a long position is closed, if `creditDelta > s_creditedShares`, the difference
  must be paid by the option owner as a rounding haircut" and "The rounding haircut from Uniswap position management
  should not exceed a few wei per position". The test shows about 27.8 token0.
- Severity line: Code4rena Medium, "Assets not at direct risk, but the function of the protocol or its availability
  could be impacted, or leak value with a hypothetical attack path with stated assumptions" (Code4rena severity
  categorization, linked from README line 9). **Lowered from the claim's High** because the loss needs a protocol-loss
  liquidation first; the judge can upgrade (direct loss to a user, plus a locked position).
- Known issues: protocol loss itself is accepted (README 80, 484), and line 93 covers huge share supply from repeated
  protocol loss; neither describes billing the loss to the last long closer. Nethermind item 4 (orphan shares in
  delegate/revoke) is a different mechanism. V12: none on credited shares.

## What a judge may push back on
1. "The setup is price manipulation (one 6.5e23 swap)" (README 69: non-atomic manipulation out of scope). Answer: no
   attacker profit is claimed; the swap stands in for a market gap that leaves a seller insolvent, and the README accepts
   that protocol-loss liquidations happen. The billing to the last closer is the bug. Medium strength; the report could
   say this in one line but is at the length cap.
2. "Rare precondition, so Low." Answer: protocol loss is an expected event per README, and once it happens every vault
   with open longs is affected; the loss is tens of tokens per closer and a lock for small ones. Medium-strong.
- Duplicate risk: moderate; the credited-shares branch is a known review target. Not a duplicate of another package here
  (A-03 and D-01 are interest-accounting issues).

## Eligibility notes
- Scope: `CollateralTracker.sol` in scope.
- Trusted roles: none; dave (liquidator) and the victims are ordinary accounts.
- Mocks: solmate `MockERC20` pool tokens (funded by `mint`); v4-core test routers for swaps and liquidity. Disclosed in
  the report. Panoptic code unmodified.
- Wording: the frank case says the close reverts and the position stays open; it does not say "permanently" (the test
  does not try a further deposit).

## Rubric score
Rubric score: 8.5/10
- 1 Title 1.5/1.5 (13 words); 2 Root cause 1/1; 3 Test+command+output 2/2; 4 Steps 1/1; 5 Impact 1.5/1.5; 6 Severity 1/1;
  7 Diff 0.25/0.5 (untested, and it moves rounding cost to the vault); 8 Prose 0.25/1 (595 words, dense numbers);
  9 Objection 0/0.5 (manipulation objection answered here only).
- Total 8.5.

G1: yes (asserts first closer pays 0, last closer pays the shortfall, small last long's close reverts and stays open)
G2: yes (all numbers from the logs, the test, the code or the README)
G3: yes (Medium, lowered from the claimed High)
G4: yes (known issues incl. 69, 80, 93, 484, Nethermind, V12, out-of-scope and trusted roles read; discussed above)

## Pre-send checks
- Replay output pasted verbatim (renamed tests, contract and file): yes
- No internal names in REPORT.md: yes
- Mocks named with the real behaviour they imitate: yes
- Prose reads as one person, no placeholders: yes
- Mitigation diff only deletes existing lines: yes; untested
