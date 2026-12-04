# Review: T-DELEGATE@1c "supports" on a recovered contract (dfhl-20230612-sturdy-finance)

- **Contract:** `InitializableImmutableAdminUpgradeabilityProxy`, Ethereum 0x9f72dc67cec672bb99e3d02cbea0a21536a2b657
  (Sourcify match, solc 0.8.10), plus its base `InitializableUpgradeabilityProxy`.
- **Candidate output:** anchor `initialize(address,bytes)`, observations deployed, mechanism and hijacked; outcome supports,
  code oracle_fired. `upgradeTo` and `upgradeToAndCall` weaken, because they are admin-gated.

## Verdict: NOT a reproduction of the reported vulnerability. Mechanism shown in the harness's deployment state only.

- The harness deploys the proxy fresh from creation bytecode. In that state `_implementation() == 0`, and
  `initialize(logic, data)` is callable once by anyone. The attacker calls it first and points the proxy at its own logic.
- In production, the deployer (a factory, Aave-style) initialises this proxy in its deployment transaction. The precondition
  "uninitialised proxy" is false on chain. Confirming that for this address needs a chain read, which was not done; it is the
  standard deployment pattern for this contract family.
- The written account's vulnerability is read-only reentrancy (Library class reentrancy), not a delegatecall hijack.
- Sentinel-style rule applied: an attempt is not a success, and a mechanism under an unrealistic precondition is not
  exploitability.

## Lesson (for a future candidate, not applied to the frozen Stage 5 code)

- T-DELEGATE needs a deployment-state realism control. When the anchor is an initializer that only works once on an
  uninitialised proxy, the outcome should be "precondition depends on deployment state", not supports.
- The equivalent control for T-ARITH and T-RAND is the realistic block plus the honest pre-bets. For proxies, it is "initialise
  as the deployer first, then attack".

## Counted as

- **Stage 5 frozen candidate on development material:** attempted yes; reproduced the account's vulnerability no; mechanism
  shown yes, under an unrealistic precondition. It is not counted toward any graded result: recovered contracts are never part
  of a frozen Stage 5 set.

## Addendum (end of run5, all 466 files): two more T-DELEGATE@1c "supports" with the same pattern

| Entry | Contract | Anchor pattern | Account's vulnerability | Verdict |
|---|---|---|---|---|
| dfhl-20231216-gooddollar | ERC1967Proxy variant with a public `initialize(address _logic, bytes _data)` (line 807 of the flat file), solc 0.8.8 | one-time initializer on a freshly deployed, uninitialised proxy | "Lack of Input Validation & Reentrancy" (Library class reentrancy) | NOT a reproduction; deployment-state artifact |
| dfhl-20250721-bojleveragemarket | InitializableImmutableAdminUpgradeabilityProxy (Aave-style), Base, solc 0.8.10 | the same initializer as Sturdy | "Liquidity Index Manipulation" | NOT a reproduction; deployment-state artifact |

- All 3 T-DELEGATE supports on recovered code are this one false-positive pattern. Frozen T-DELEGATE@1c precision on real
  proxies is therefore 0 of 3.
- That strengthens the lesson above: a future T-DELEGATE needs an "initialise as the deployer first" control.
- None is counted. The frozen code is not changed.
