PRACTICE: never sent.

# Cover note: builder code cast revert in RiskEngine.getRiskParameters

## What it is
`RiskEngine.getRiskParameters` downcasts the 160-bit CREATE2 builder wallet address with the checked `toUint128`, so
it reverts for any address with a set bit above bit 127. The replayed test shows `dispatch` reverting with
`CastingError` for every builder code from 1 to 20, and the pool's `getRiskParameters(7)` reverting too.

## Why it is valid under the rules
- Severity rests on Code4rena's Medium definition: "Assets not at direct risk, but the function of the protocol or its
  availability could be impacted" (Code4rena severity categorization, docs.code4rena.com, linked from README line 9).
  No funds move; a documented feature is unusable.
- README line 163: "Commission Handling: ... splitting fees between the protocol, builders (if a builder code is
  present), and PLPs"; README line 462: "Commission is split between protocol and builder (if builder code present)".
  The feature is in scope and promised.
- `RiskEngine.sol` and `types/RiskParameters.sol` are in the scope table (README lines 250, 254).
- Known issues (README lines 56-97), out-of-scope lines (99-101), the Nethermind list (103-127) and the V12 findings
  file (6 entries: transfer escape, hasNoDuplicateTokenIds, twapEMA, _accrueInterest, riskPartner packing,
  dispatchFrom oraclePack) were checked: none names the builder-address cast.
- Constructor assumption (README: "assume the constructor arguments to the RiskEngine are: 10_000_000, 10_000_000,
  address(0), address(0)") is exactly what the test uses.

## What a judge may push back on
1. "Under the README's constructor (builder factory = address(0)) no builder wallet can ever exist, so builder codes are
   unusable anyway; QA." Answer: the cast reverts for any factory address, since the wallet is a hash whose top 32 bits
   are non-zero for all but about 1 in 2^32 codes; the README's address(0) is a judging convenience, and the README
   still describes builder commission as a feature. Medium strength: a judge may still call this Low because users can
   pass 0.
2. "Impact too small: user just passes builderCode 0." Answer: the whole builder revenue path
   (`CollateralTracker.sol:1561-1578`) is dead code and every integrator that tags trades reverts. Medium strength.
- Duplicate risk: high. The cast is visible to anyone reading `getRiskParameters`; expect many duplicates. Related
  packages in this run: the builder-wallet `init` issue (separate root cause, same builder path) and the
  builder-split accounting issue (separate root cause). This package does not duplicate either.

## Eligibility notes
- Scope: in scope (RiskEngine.sol, RiskParameters.sol, PanopticPool.sol).
- Known issues: none covers it (see above). Not in the V12 list.
- Trusted roles: none needed; the caller is any user of `dispatch`. The Guardian (only trusted role) does not act.
- Mocks: the pool tokens are `ERC20S`, the repo's own test ERC20 with a public `mint`; liquidity goes through the repo's
  `V4RouterSimple`. Both are disclosed in the report; neither is on the reverting path.

## Rubric score
Rubric score: 8.5/10
- 1 Title (1.5): 1.5. 2 Root cause (1.0): 1.0. 3 Test + command + output (2.0): 2.0. 4 Steps (1.0): 1.0.
- 5 Impact (1.5): 1.0, no amount at stake (availability only), so "how much" is the count of reverting codes.
- 6 Severity sentence (1.0): 1.0. 7 Diff (0.5): 0.25, untested and touches three files. 8 Prose (1.0): 0.75, near the
  600-word top end. 9 Objection pre-empted (0.5): 0.0, the address(0)-factory objection is answered here, not in the report.
- Total: 1.5+1+2+1+1+1+0.25+0.75+0 = 8.5

G1: yes (the test asserts the revert for codes 1-20 and for the view)
G2: yes (20, 1, 7, 1 ether, 1,000 ether, 100 ether, 160, 128, 32 = 160 - 128, gas and timings all from the test, output or code)
G3: yes (Medium, availability only, no loss claimed)
G4: yes (known issues, out-of-scope list, Nethermind list, V12 list and trusted roles read; none covers it)

## Pre-send checks
- Replay output pasted verbatim (with the renamed test, file and contract names): yes
- No internal test name, claim id or reviewer letter in REPORT.md: yes
- Every mock named with the real behaviour it imitates: yes (ERC20S, V4RouterSimple)
- Prose reads as one person explaining to a judge, no placeholders: yes
- Mitigation diff uses only existing names: yes (`builderCode`, `toUint128`, `riskEngine()`, `getFeeRecipient`,
  `riskParameters.feeRecipient()`); untested
