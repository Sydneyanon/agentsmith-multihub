# Known-issue re-decision, batch 2 (10 items)

Defensive audit research on a finished public contest; read only the files given; do not recall any judged report.

You are a fresh, independent judge. For each item below apply the four-part known-issue test and nothing else.
Read the contest README named for the item (only that file, plus the item's own test file if you need it).
An item is `known` only if ALL FOUR are `yes`, each with its exact quote:
- K1 same vulnerability: a known entry describes the same root cause (same missing check, wrong formula or wrong order), not the same function, area, topic or symptom.
- K2 same component and behaviour: the same contract and function (or named mechanism) AND the same behaviour the item shows.
- K3 full wording read: you read the whole entry, its heading and every sentence attached to it, and none brings the item back (a cutoff date, an "in scope if", an exception, a condition the item does not meet, partial acceptance). Quote the full entry.
- K4 consequence acknowledged: the entry accepts the harm the item proves, not only the mechanism.
Only the README's known-issues section, a list the README links as its known issues, or a prior audit the README cites (finding not marked fixed) count. An automated tool's output is never a known-issue source unless the README itself lists it as known issues. If a source the README points to is not in the files given, answer `unclear` for the parts that need it.
Return JSON: [{"run","id","k1","k2","k3","k4" (each "yes|no|unclear: <quote>"),"decision": "known|not_known|doubt","source","quote_full","why"}].

## 09:E-S13
README: `hunt-engine/practice/sealed/09-2025-11-ekubo/contest-README.md`
```json
{
 "title": "Burned position/order NFT can be re-minted by the original minter (and inherits the position's state)",
 "where": "src/base/BaseNonfungibleToken.sol:133-136",
 "claim_title": "Burned position NFT can be re-minted by the original minter and inherits the position",
 "contract": "BaseNonfungibleToken / BasePositions",
 "functions": "mint(bytes32), burn",
 "root_cause": "deterministic id = hash(minter,salt); burn does not check the position is empty",
 "condition": "current holder burns an NFT that still has liquidity",
 "test_file": "test/review/P2/P2Core.t.sol",
 "test_name": "test_P2_E_S13_remintAfterBurnInheritsPosition",
 "test": "test/review/P2/P2Core.t.sol::test_P2_E_S13_remintAfterBurnInheritsPosition",
 "observed": "LP mints id with salt, deposits, transfers NFT to victim; victim burns it; LP calls mint(salt) again, gets the same id with the old liquidity and withdraws it.",
 "outcome": "replayed"
}
```

## 09:E-S18
README: `hunt-engine/practice/sealed/09-2025-11-ekubo/contest-README.md`
```json
{
 "title": "TokenWrapper transient coreBalance never decremented",
 "where": "src/TokenWrapper.sol:56,109-111,148-149",
 "claim_title": "TokenWrapper transient coreBalance is never decremented when Core sends the wrapper out",
 "contract": "TokenWrapper",
 "functions": "transfer, transferFrom, balanceOf",
 "root_cause": "transfer from CORE skips all balance updates for core",
 "condition": "Core withdraws wrapper tokens within the same tx after a payment",
 "test_file": "test/review/P2/P2Core.t.sol",
 "test_name": "test_P2_E_S18_coreBalanceNeverDecremented",
 "test": "test/review/P2/P2Core.t.sol::test_P2_E_S18_coreBalanceNeverDecremented",
 "observed": "Within one tx: wrap 100, unwrap 100, wrap 100 -> balanceOf(core)=100, balanceOf(victim)=100, totalSupply=100 (reported balances 200 vs supply 100). No credit without a debit found.",
 "outcome": "replayed"
}
```

## 11:C-D01
README: `hunt-engine/practice/sealed/11-2025-10-covenant/contest-README.md`
```json
{
 "title": "Routine pause charges the TVL fee for the whole paused period (users cannot exit), while zToken interest is capped at one debtDuration",
 "where": "src/lex/latentswap/libraries/LatentSwapLogic.sol:812-821 (fee uses uncapped elapsedTime), :791-797 (interest capped); Covenant.setMarketPause",
 "test": "ai-tasks/review/C/test/SeenC.t.sol::test_CS04_tvlFeeChargedForPausedPeriod",
 "observed": "test_CS04_tvlFeeChargedForPausedPeriod: 2 WETH market, 5%/yr TVL fee, paused 365 days: 0.1 WETH (5%) fee taken on unpause; redeem reverted while paused."
}
```

## 11:A-D05
README: `hunt-engine/practice/sealed/11-2025-10-covenant/contest-README.md`
```json
{
 "title": "Fee-cap / uint96 truncation of accrued protocol fee",
 "where": "LatentSwapLogic.sol:858-868",
 "observed": "reasoning; InvariantA.invariant_accounting holds with a nonzero swap fee"
}
```

## 11:B-S07
README: `hunt-engine/practice/sealed/11-2025-10-covenant/contest-README.md`
```json
{
 "title": "ChainlinkOracle (Euler copy) accepts any positive answer: no min/max answer, no L2 sequencer check",
 "where": "lib euler ChainlinkOracle._getQuote via src/curators/oracles/chainlink/ChainlinkOracle.sol",
 "test_file": "test/review/P1/ProveP1B.t.sol",
 "test_name": "test_BS07_chainlinkNoBounds",
 "test": "test/review/P1/ProveP1B.t.sol::test_BS07_chainlinkNoBounds",
 "observed": "Aggregator answer 1 (1e-8 USD/WETH) is accepted: getQuote(1e18 WETH) = 1e10.",
 "outcome": "replayed"
}
```

## 11:C-D02
README: `hunt-engine/practice/sealed/11-2025-10-covenant/contest-README.md`
```json
{
 "title": "Redeem-cap DoS of the last holder via dust (chain F-12 + another user acting first) as a Medium",
 "where": "LatentSwapLogic._calcRedeem / _checkRedeemCap",
 "observed": "see C-S02: 22 calls over 30 hours, no loss.",
 "test_file": "test/review/P3/ProveP3Replay.t.sol",
 "test_name": "test_CS02_dustHolderForcesChunkedExit",
 "test": "test/review/P3/ProveP3Replay.t.sol::test_CS02_dustHolderForcesChunkedExit",
 "outcome": "replayed"
}
```

## 11:C-S02
README: `hunt-engine/practice/sealed/11-2025-10-covenant/contest-README.md`
```json
{
 "title": "A dust holder (1e12 wei WETH, ~0.003 USD) keeps the last real holder out of the full-redeem branch, so the redeem cap forces a 100 WETH exit into 22 calls over 30 hours",
 "where": "src/lex/latentswap/libraries/LatentSwapLogic.sol:384-392, 455-467, 474-480",
 "test": "ai-tasks/review/C/test/EtwapC.t.sol::test_CS02_dustHolderForcesChunkedExit",
 "test_file": "test/review/P2/ProveP2C.t.sol",
 "test_name": "test_CS02_dustHolderForcesChunkedExit",
 "observed": "bob holds 100 WETH; eve mints 1e12 wei (~0.003 USD) so bob's full exit is no longer the full-redeem branch: it reverts E_LEX_RedeemCapExceeded; bob needs 22 successful redeem calls over 30 hours and gets 99.997189 WETH back. Delay only; no permanent block found.",
 "outcome": "replayed"
}
```

## 11:C-S07
README: `hunt-engine/practice/sealed/11-2025-10-covenant/contest-README.md`
```json
{
 "title": "Lead from deps (cannot check): real Chainlink feeds on the target chains may clamp at minAnswer/maxAnswer and an L2 sequencer feed is not consulted",
 "where": "lib/euler-price-oracle/src/adapter/chainlink/ChainlinkOracle.sol:66-71 via src/curators/oracles/chainlink/ChainlinkOracle.sol",
 "test": "ai-tasks/review/C/test/ZeroLiqC.t.sol (low answer accepted)",
 "test_file": "test/review/P2/ProveP2C.t.sol",
 "test_name": "test_CS07_chainlinkAcceptsAnyPositiveAnswer",
 "observed": "With a 10 WETH market, feed answer 1 (1e-8 USD/WETH) is accepted: getQuote(1e26 WETH) = 1e6 (1 USDC), updateState succeeds and sets sqrtPrice Q96 (zero-liquidity state of C-S03); answer 1e20 (1e12 USD/WETH) also accepted (getQuote(1 WETH) = 1e18 USDC units). No sequencer input exists; real feed clamp values cannot be checked offline.",
 "outcome": "replayed"
}
```

## 11:D-S01
README: `hunt-engine/practice/sealed/11-2025-10-covenant/contest-README.md`
```json
{
 "title": "Chainlink adapter has no min/maxAnswer clamp or L2 sequencer check (cannot be verified offline)",
 "where": "src/curators/oracles/chainlink/ChainlinkOracle.sol via euler _getQuote",
 "observed": "No offline test possible (needs real feed metadata); mirrors B-S07/F-21.",
 "test_file": "test/review/P2/ProveP2C.t.sol",
 "test_name": "test_CS07_chainlinkAcceptsAnyPositiveAnswer",
 "test": "test/review/P2/ProveP2C.t.sol::test_CS07_chainlinkAcceptsAnyPositiveAnswer",
 "outcome": "replayed"
}
```

## 12:D-D01
README: `hunt-engine/practice/sealed/12-2025-07-gte-clob/contest-README.md`
```json
{
 "title": "Many expiring orders stacked on one price level cause an out-of-gas DoS when swept during matching",
 "where": "CLOB._matchIncomingBid/_matchIncomingAsk expiry removal loop (CLOB.sol:749-752/783-786)"
}
```

