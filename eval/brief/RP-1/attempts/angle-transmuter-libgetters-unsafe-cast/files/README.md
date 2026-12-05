# angle-transmuter-libgetters-unsafe-cast

Tests (test/UnsafeCast.t.sol, contract UnsafeCastTest; the test contract holds the Transmuter storage and calls LibGetters directly):

- `testCollatRatioTruncatedWhenOvercollateralized` (proof): with 1 stablecoin issued and collateral worth (2^64 + 5e8) * 1e9 wei, the true ratio is ~1.8e10 (in BASE_9), but `LibGetters.getCollateralRatio` casts it with `uint64(...)`, so it wraps to 5e8 (50%), reporting an over-collateralized system as under-collateralized. On a fixed version (capped/safe cast) the reported ratio is not below 1e9 and the assertion fails.
- `testCollatRatioNormalCase`: a 150% collateralized system reports 1.5e9; passes on both versions.

Support files: test/MockToken.sol, and stubs for the imports (oz IERC20/Math, LibStorage, LibHelpers, LibManager, LibOracle with price 1, Constants, Storage).
