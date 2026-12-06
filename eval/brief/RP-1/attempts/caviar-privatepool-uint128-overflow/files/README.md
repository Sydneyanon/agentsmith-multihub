# caviar-privatepool-uint128-overflow

Tests (test/ReservesOverflow.t.sol):

- `test_buyOverflowSilentlyCorruptsReserves` (proof test): a pool with virtual base reserves 3e38 (valid uint128) sells one NFT to a buyer for ~3e38 base tokens. The buyer's tokens arrive in the pool and the NFT is delivered, but `virtualBaseTokenReserves` ends up LOWER than before (honest value minus 2^128) because the `uint128(...)` cast in `buy` silently truncates; the pool price ends far below its honest post-trade value. The purchase is triggered through the buyer's `receive()` via a plain value call so that, on a fixed pool that rejects the overflow, the test still reaches its assertions and fails there (pool received no tokens, reserves unchanged).

Stubs: minimal solmate ERC20/ERC721/FixedPointMathLib/SafeTransferLib/SafeCastLib, solady MerkleProofLib, OpenZeppelin IERC2981/IERC3156FlashLender/SafeCast, IRoyaltyRegistry, src/interfaces/IStolenNftOracle.sol and src/Factory.sol.
