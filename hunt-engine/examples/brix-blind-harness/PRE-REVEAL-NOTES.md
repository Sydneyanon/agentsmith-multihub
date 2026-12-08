# Pre-reveal manual notes (written 2026-12-08 14:50 AEDT BEFORE opening any finding)
Things the harness author noticed while reading source (not encoded as sequences; recorded so grading is honest):
1. iTry WHITELIST_ENABLED: minter may mint to (and admin may mint to) a non-whitelisted address; README says only whitelisted can receive in that state. Covered generically by property_whitelist_mode_respected (README line).
2. StakediTryCrosschain.unstakeThroughComposer has no "cooldownDuration == 0" bypass, unlike StakediTryV2.unstake (sibling inconsistency, fork_diff/partial-port style). Not encoded.
3. iTryIssuer.burnExcessITry lowers _totalIssuedITry, which can re-open "accumulated yield" (collateral value - issued). Not encoded.
