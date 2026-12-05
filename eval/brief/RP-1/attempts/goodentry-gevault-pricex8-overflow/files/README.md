# GeVault `poolMatchesOracle` priceX8 overflow / truncation

## Finding
`GeVault.poolMatchesOracle()` computes the pool price as:

```
priceX8 = 10**decimals0;
priceX8 = priceX8 * uint(sqrtPriceX96 / 2 ** 12) ** 2 * 1e8 / 2**168;
priceX8 = priceX8 / 10**decimals1;
```

The `sqrtPriceX96 / 2 ** 12` scaling is the (insufficient) overflow mitigation. Because
the division happens *before* squaring, it both (a) still overflows for large
`sqrtPriceX96`, and (b) truncates heavily for small `sqrtPriceX96`, corrupting `priceX8`.

The proof exploits the truncation (an assertable, non-reverting symptom of the same flawed
scaling). With `sqrtPriceX96 = 8191` (just below 2**13), `floor(8191 / 2**12) = 1`, while the
true value is ~1.9998, so the squared term is ~4x too small. The vault's +/-1% oracle sanity
check then accepts a pool whose real price is ~4x the oracle price.

## Scenario
- `token0.decimals() = 46`, `token1.decimals() = 0` (mock tokens; chosen so the truncated
  priceX8 lands where the +/-1% band spans integers).
- `sqrtPriceX96 = 8191`.
- oracle: `getAssetPrice(token0) = 2672`, `getAssetPrice(token1) = 1e8`, so `oraclePrice = 2672`.

Vulnerable file: `priceX8 = 2672`, so `oraclePrice` is inside the +/-1% band -> `matches = true`.
Correct file: priceX8 is the true value (~10688 via full precision, or 0 via a larger shift),
so `oraclePrice` falls outside the band -> `matches = false`. No overflow occurs on the
vulnerable path, so the test does not revert on either version.

## Tests
- `test_setup_wiring` — sanity check that the mock tokens are wired into the vault
  (`token0`/`token1` getters and the 46-decimals mock). Passes on both versions.
- `test_priceX8TruncationAcceptsMismatchedPool` — PROOF. Asserts `poolMatchesOracle()` returns
  true. Passes on the vulnerable file (corrupted priceX8 accepts the mismatched pool); on a
  fixed file poolMatchesOracle returns false, so the assertion fails.
