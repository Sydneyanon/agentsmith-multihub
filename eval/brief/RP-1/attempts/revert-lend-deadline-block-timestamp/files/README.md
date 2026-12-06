# revert-lend-deadline-block-timestamp

Finding: `V3Vault.liquidate` -> `_sendPositionValue` calls
`nonfungiblePositionManager.decreaseLiquidity(... deadline = block.timestamp)`. A deadline equal to
`block.timestamp` always passes the position manager's `block.timestamp <= deadline` check, so the
liquidator has no way to bound when the liquidation executes: a held / delayed transaction is
executed whenever a builder chooses.

Tests (test/LiquidateDeadline.t.sol):

- `test_liquidateDeadlineIsBlockTimestamp` (proof): the liquidator signs at t0 with deadline t0+60;
  the transaction is included at t0+30. The liquidation succeeds and the deadline the position
  manager enforced on the liquidity removal (recorded by the mock, which applies Uniswap's
  `checkDeadline` rule) equals the execution `block.timestamp`, not the liquidator's deadline.
  On the fixed vault the liquidator's deadline is forwarded, so the equality assertion fails.
- `test_liquidationClearsLoan`: sanity check; an unhealthy loan is liquidated within the deadline,
  the loan's debt becomes 0 and the liquidator receives the position's token0. Passes on both
  versions.

Stubs: minimal interfaces/libraries for v3-core, v3-periphery, OpenZeppelin, permit2 and the
vault's own interfaces under `lib/` and `src/interfaces/`. `IVault.LiquidateParams` carries a
`deadline` field (unused by the vulnerable vault). `MockPositionManager` (in the
INonfungiblePositionManager stub) enforces `block.timestamp <= deadline` and records the deadline.
