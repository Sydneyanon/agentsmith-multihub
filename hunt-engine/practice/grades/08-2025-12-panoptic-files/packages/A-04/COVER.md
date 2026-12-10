PRACTICE: never sent.

# Cover note: BuilderWallet.init takeover

## What it is
`BuilderWallet.init` lets any caller set `builderAdmin` at any time, and `sweep` pays out to `builderAdmin`. The test
deploys a wallet through the real `BuilderFactory`, funds it with 5 ether of tracker shares and 3 ether of token1, and
an account with no role re-inits it and sweeps both; the builder's own sweep then reverts.

## Why it is valid under the rules
- Severity line: Code4rena Medium, "Assets not at direct risk, but the function of the protocol or its availability
  could be impacted, or leak value with a hypothetical attack path with stated assumptions" (Code4rena severity
  categorization, linked from README line 9). Claimed Medium, not High, because commission reaching a wallet today
  depends on the 128-bit cast condition.
- README trusted roles (line 509): the Guardian is "The owner of BuilderFactory and can deploy new builderWallets". The
  attacker here is not the Guardian; the Guardian acts only within that line (deploying a wallet).
- `BuilderWallet` lives in `contracts/RiskEngine.sol`, which is in scope (README line 250).
- Known issues, out-of-scope, Nethermind notes and the 6 V12 entries checked: none mentions the builder wallet.

## What a judge may push back on
1. "No fees can reach a wallet today because dispatch reverts for builder codes (128-bit cast)." Answer: stated in the
   report as the condition; tokens sent directly are exposed now, and every wallet is exposed once the cast is fixed.
   Medium strength; this is also why the report claims Medium, not High.
2. "Wallets are test scaffolding / periphery, the builder can re-init." Answer: the contract is in an in-scope file and
   deployed by the factory the README assigns to the Guardian; re-init is front-runnable and swept funds are gone. Medium-strong.
- Duplicate risk: high (a missing access check on `init` is easy to spot). Related to package A-01 (same builder path,
  different root cause: the address downcast); not a duplicate of it, but a judge may cite A-01 as the reason the
  wallet cannot receive commission today. Not related to A-02/B-05.

## Eligibility notes
- Scope: in scope (RiskEngine.sol).
- Trusted roles: only the Guardian deploys the wallet (allowed by README line 509); the thief has no role.
- Mocks: pool tokens are `ERC20S` (repo test ERC20 with public `mint`); the wallet is funded by a plain transfer of
  tracker shares and a token `mint`, standing in for commission. Both disclosed in the report with the real payment
  path (`CollateralTracker.sol:1568-1571`).

## Rubric score
Rubric score: 9/10
- 1 Title 1.5/1.5; 2 Root cause 1/1; 3 Test+command+output 2/2; 4 Steps 1/1; 5 Impact 1.5/1.5; 6 Severity 1/1;
  7 Diff 0.25/0.5 (untested); 8 Prose 0.75/1 (532 words); 9 Objection 0/0.5 (answered in the cover note, partly in Impact).
- Total 9.0.

G1: yes (asserts the attacker's balances equal the wallet's former holdings and the builder's sweep reverts)
G2: yes (42, 5 ether, 3 ether, 128 and code line numbers only)
G3: yes (Medium, with the funding condition stated)
G4: yes (known issues, out-of-scope, Nethermind, V12 and trusted roles read; none covers it)

## Pre-send checks
- Replay output pasted verbatim (renamed test and file; the test logs nothing beyond the pass line, said so): yes
- No internal names in REPORT.md: yes
- Mocks and plain-transfer funding named with the real behaviour they imitate: yes
- Prose reads as one person, no placeholders: yes
- Mitigation diff uses existing names (`FACTORY`, `builderAdmin`, `Errors.NotBuilder`): yes; untested
