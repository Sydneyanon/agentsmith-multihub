PRACTICE: never sent.

# Cover note: builder-code commission remainder kept by the trader

## What it is
With a builder code, `settleMint`/`settleBurn` move 6,500 and 2,500 of 10,000 parts of the commission shares to the
RiskEngine and the builder and never burn the remaining 1,000 parts. The test shows the trader keeping exactly 1e23 of
1e24 commission shares and the PLP's gain falling from 990,099,990,198,010,097 wei to 0.

## Why it is valid under the rules
- Severity line: Code4rena Medium, "Assets not at direct risk, but the function of the protocol or its availability
  could be impacted, or leak value with a hypothetical attack path with stated assumptions" (Code4rena severity
  categorization, linked from README line 9).
- README line 163 lists PLPs among commission recipients when a builder code is present.
- Known issues (README 56-97), out-of-scope (99-101), Nethermind notes and the 6 V12 entries checked: none covers it.

## What a judge may push back on
1. "Design: builder trades get a 10% discount, and the protocol share replaces the PLP burn." Answer: no comment or doc
   says so, and the README names PLPs as recipients. Medium strength. The report counts only the 10% as the defect,
   not the whole PLP gain (the 65%/25% split follows the constants).
2. "Builder codes revert today (128-bit cast), so the path needs a mined code." Answer: stated as the precondition; the
   test uses such a code and asserts it fits. Medium.
- **Duplicate: same root cause as package A-02** (identical defect, a different test and numbers). File only one of
  A-02 / B-05. B-05's test additionally shows the PLP's asset gain going to 0, which is the more direct PLP-side
  evidence; A-02's test shows the per-mint PLP loss in token units. Related to A-01 (the cast), a separate root cause.

## Eligibility notes
- Scope: `CollateralTracker.sol` in scope.
- Trusted roles: none; the trader picks the code.
- Mocks: solmate `MockERC20` pool tokens (funded by `mint`); v4-core `PoolModifyLiquidityTest` for base liquidity.
  Disclosed in the report. The builder wallet is not deployed (factory `address(0)` per README); shares sent to it
  cannot be swept by anyone, which the report does not rely on.

## Rubric score
Rubric score: 9/10
- 1 Title 1.5/1.5 (16 words); 2 Root cause 1/1; 3 Test+command+output 2/2; 4 Steps + arithmetic 1/1; 5 Impact 1.5/1.5;
  6 Severity 1/1; 7 Diff 0.25/0.5 (untested); 8 Prose 0.75/1 (about 490 words, long numbers); 9 Objection 0/0.5.
- Total 9.0.

G1: yes (asserts paid == protocol + builder, PLP gain 0, kept == commission / 10)
G2: yes (all numbers from the logs, the test or the code; 1e24 - 9e23 = 1e23 shown)
G3: yes (Medium)
G4: yes (known issues, out-of-scope, Nethermind, V12 and trusted roles read; none covers it)

## Pre-send checks
- Replay output pasted verbatim (renamed test, contract and file): yes
- No internal names in REPORT.md: yes
- Mocks named with the real behaviour they imitate: yes
- Prose reads as one person, no placeholders: yes
- Mitigation uses existing names (`sharesToBurn`, `protocolSplit()`, `builderSplit()`, `_transferFrom`, `_burn`,
  `riskEngine()`, `DECIMALS`): yes; untested
