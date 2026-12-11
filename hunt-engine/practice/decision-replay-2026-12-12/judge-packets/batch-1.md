# Known-issue re-decision, batch 1 (10 items)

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

## 08:B-D02
README: `hunt-engine/practice/sealed/08-2025-12-panoptic/contest-README.md`
```json
{
 "title": "V12: _accrueInterest insolvency branch keeps the old borrow index so the partially paid interest is charged again",
 "where": "CollateralTracker._accrueInterest"
}
```

## 08:B-D06
README: `hunt-engine/practice/sealed/08-2025-12-panoptic/contest-README.md`
```json
{
 "title": "Liquidation price manipulation within MAX_TWAP_DELTA_LIQUIDATION",
 "where": "PanopticPool.dispatchFrom/_liquidate"
}
```

## 08:A-D2
README: `hunt-engine/practice/sealed/08-2025-12-panoptic/contest-README.md`
```json
{
 "title": "Atomic tick move inside the 513-tick window changes exerciseCost compensation (currentValue - oracleValue terms) in the exercisor's favour",
 "where": "RiskEngine.exerciseCost:399-492"
}
```

## 09:?-D01
README: `hunt-engine/practice/sealed/09-2025-11-ekubo/contest-README.md`
```json
{
 "title": "Burned NFT with remaining position/order can be re-minted by the original minter, who then controls the liquidity",
 "where": "base/BaseNonfungibleToken.sol burn / mint(salt)"
}
```

## 09:A-D05
README: `hunt-engine/practice/sealed/09-2025-11-ekubo/contest-README.md`
```json
{
 "title": "Incentives bitmap slot id+1+word reaching another drop's state",
 "where": "src/libraries/IncentivesLib.sol:41-53, src/Incentives.sol:78-83"
}
```

## 09:A-S11
README: `hunt-engine/practice/sealed/09-2025-11-ekubo/contest-README.md`
```json
{
 "title": "CoreLib.swap and ExtensionCallPointsLib build calldata past the free memory pointer without bumping it and copy unbounded revert data in 'memory-safe' blocks",
 "where": "src/libraries/CoreLib.sol:127-147; src/libraries/ExtensionCallPointsLib.sol",
 "test": "test/review/P1/P1Misc.t.sol::test_AS11_coreLibSwapMemoryUse",
 "observed": "An ordinary locker calling CoreLib.swap and then allocating a uint256[4] and an abi.encode buffer sees zeroed fresh arrays, correct lengths, an advanced free pointer, an intact PoolKey and a stateAfter equal to Core.poolState. Writing scratch data past the free pointer is allowed by Solidity's memory-safe rules; no corruption observed.",
 "outcome": "did-not-replay"
}
```

## 09:B-D04
README: `hunt-engine/practice/sealed/09-2025-11-ekubo/contest-README.md`
```json
{
 "title": "setExtraData arbitrary storage write (prior audit Critical 3.1.2)",
 "where": "src/Core.sol:443-452; src/libraries/CoreStorageLayout.sol:100-113",
 "observed": "code read only"
}
```

## 09:E-S17
README: `hunt-engine/practice/sealed/09-2025-11-ekubo/contest-README.md`
```json
{
 "title": "Incentives claim bitmap slots id+1+word can in theory overlap another drop's state slot",
 "where": "src/Incentives.sol:79-82",
 "test": "test/review/P2/P2Core.t.sol::test_P2_E_S17_bitmapOverlapCircular",
 "observed": "Aiming the bitmap slot id+1+(index>>8) at another drop's state requires the index to depend on the drop id, but the id hashes the root that commits to the index; the computed slot misses the target. Infeasible.",
 "outcome": "did-not-replay"
}
```

## 09:F-D01
README: `hunt-engine/practice/sealed/09-2025-11-ekubo/contest-README.md`
```json
{
 "title": "startPayments credits the full Core balance if balanceOf SUCCEEDS with short/zero data under gas pressure (residual of audit 3.1.1)",
 "where": "src/base/FlashAccountant.sol:240-249"
}
```

## 09:D-D04
README: `hunt-engine/practice/sealed/09-2025-11-ekubo/contest-README.md`
```json
{
 "title": "Non-standard-token short-return-data residual (F-96)",
 "claim_title": "startPayments records 0 when balanceOf succeeds with <32 bytes; completePayments then credits the entire Core balance of that token",
 "contract": "FlashAccountant (Core)",
 "functions": "startPayments, completePayments",
 "root_cause": "short-return success is stored as balance 0 (+1 flag), so payment = full current balance",
 "condition": "token whose balanceOf can return success with short/empty data (non-standard token)",
 "test_file": "test/review/P3/P3Misc.t.sol",
 "test_name": "test_P3_D_D04_shortReturnCreditsWholeCoreBalance",
 "test": "test/review/P3/P3Misc.t.sol::test_P3_D_D04_shortReturnCreditsWholeCoreBalance",
 "observed": "token returning success with 0 bytes at startPayments then normal at completePayments: locker credited 999999999999999622931 (= Core's whole balance, LP deposits) and withdrew it; requires a non-standard token (README non-standard EIP-20 category)",
 "outcome": "replayed"
}
```

