# Megapot BLIND harness (2025-11-megapot, pinned f0a7297)
Written from the in-scope code, README/DOCUMENTATION and the sponsor fixture parameters only (findings sealed).
Deploys Jackpot + LPManager + TicketNFT + GuaranteedMinimumPayoutCalculator + REAL ScaledEntropyProvider over the
Pyth EntropyMock + JackpotBridgeManager with MockDepository as relay target. Actors have keys (EIP-712 signatures).
Properties: solvency (balance vs referral fees + LP value + unclaimed winnings), payouts <= prize pool, claim once,
refund <= paid, bridge owner-only + forwards-all, drawing liveness, LP not overpaid.
Cross-chain: the bridge is a relay (arbitrary call) bridge, not LayerZero, so the LZ mock does not apply here.
