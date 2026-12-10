PRACTICE: never sent.

# Cover note: builder-code commission leaves the PLP share uncharged

## What it is
When a builder code is set, `settleMint`/`settleBurn` move 6,500 + 2,500 of 10,000 parts of the commission shares to
the RiskEngine and the builder and burn nothing, so the 1,000-part PLP share stays with the trader. The test shows a
10 ether short paying 1e22 shares (all burned) without a code and 9e21 shares (0 burned) with one.

## Why it is valid under the rules
- Severity line: Code4rena Medium, "Assets not at direct risk, but the function of the protocol or its availability
  could be impacted, or leak value with a hypothetical attack path with stated assumptions" (Code4rena severity
  categorization, linked from README line 9). The leak is real and repeatable but small per trade.
- README line 163: "Commission Handling: Collecting and distributing commission fees ... splitting fees between the
  protocol, builders (if a builder code is present), and PLPs". The builder branch never gives PLPs anything.
- Known issues (README 56-97), out-of-scope (99-101), Nethermind notes (103-127) and the 6 V12 entries checked: none is
  about commission splits.

## What a judge may push back on
1. "Intended: a builder discount" / design. The code has no comment saying the 10% is a discount, and the `CommissionPaid`
   event comment (`CollateralTracker.sol:74`) only speaks of PLPs or protocol; the README lists PLPs among recipients.
   Medium strength: the sponsor may say the split is intended.
2. "Precondition: builder codes revert today (128-bit cast)." The test uses a mined code that passes the cast; any
   trader can mine one (~2^32 CREATE2 hashes). Medium strength: a judge may treat the reachable path as narrow or
   group it with the cast issue.
- Duplicate: **same root cause as package B-05** (identical claim: protocol 65% + builder 25% moved, 10% kept by the
  trader). Only one of the two should ever be filed. Related to A-01 (the cast that limits which codes reach this path),
  which is a separate root cause.

## Eligibility notes
- Scope: `CollateralTracker.sol` is in scope (README line 257).
- Known issues: none covers it.
- Trusted roles: none; the trader chooses the builder code.
- Mocks: pool tokens are `ERC20S` (repo test ERC20, funded by `mint`); liquidity via repo `V4RouterSimple`. Disclosed in
  the report; the commission logic is unmodified. The builder wallet has no deployed code (factory is `address(0)` per
  the README); share transfers to it still succeed, which is what the real code does for any recipient.

## Rubric score
Rubric score: 8.75/10
- 1 Title 1.5/1.5; 2 Root cause 1/1; 3 Test+command+output 2/2; 4 Steps + arithmetic 1/1; 5 Impact 1.5/1.5;
  6 Severity sentence 1/1; 7 Diff 0.25/0.5 (untested); 8 Prose 0.5/1 (556 words, near the top; long numbers);
  9 Objection 0/0.5 (the design objection is answered here, not in the report).
- Total 8.75.

G1: yes (assertEq on paid == protocol + builder, nothing burned, loss == 1/10 of commission)
G2: yes (all numbers from the logs, the test or the code; 10^22 - 9 x 10^21 = 10^21 shown)
G3: yes (Medium; small per-trade leak, not claimed as High)
G4: yes (known issues, out-of-scope, Nethermind list, V12 list and trusted roles read; none covers it)

## Pre-send checks
- Replay output pasted verbatim (renamed test and file): yes
- No internal names in REPORT.md: yes
- Mocks named with the real behaviour they imitate: yes
- Prose reads as one person, no placeholders: yes (the test copy is trimmed with a `// ...` line)
- Mitigation diff uses existing names (`sharesToBurn`, `riskParameters.protocolSplit()`, `builderSplit()`, `_burn`,
  `_transferFrom`, `riskEngine()`, `DECIMALS`): yes; untested
