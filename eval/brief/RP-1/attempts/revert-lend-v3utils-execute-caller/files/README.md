# V3Utils.execute() missing caller validation

Tests (test/V3UtilsExecuteCaller.t.sol):

- `test_attackerStealsPositionFeesViaExecute` (PROOF): An address that is not the
  owner of a Uniswap v3 position (and has no approval) calls `V3Utils.execute()`
  with `WITHDRAW_AND_COLLECT_AND_SWAP` and `recipient = attacker`. Because
  `execute()` never checks the caller, it collects the victim's uncollected fees
  and transfers them to the attacker. Asserts the attacker ends up holding the
  victim's token0 and token1 fees.
- `test_ownerCanWithdrawOwnFees`: Sanity check that the legitimate position owner
  can withdraw their own fees via `execute()`. Passes on both the vulnerable and a
  caller-validated version.
