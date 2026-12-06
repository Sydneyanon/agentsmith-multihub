# revert-lend-v3oracle-decimals-overflow

Tests (test/DecimalsOverflow.t.sol):

- `test_proof_largeReferenceDecimalsOverflow` (proof): V3Oracle with an 18-decimal reference token (DAI-like) and a
  Chainlink-priced token at 3000 USD. `_getReferenceTokenPriceX96` computes `(10 ** 18) * chainlinkPriceX96 * Q96`,
  which overflows uint256, so `getValue` cannot value a position holding 1 WETH of fees. A lending consumer that books
  the position's collateral value through `getValue` is left at 0 instead of the true 3000e18; the test asserts the
  booked value is below the true value.
- `test_control_smallReferenceDecimalsValues` (control): the identical setup with a 6-decimal reference token values
  the same position correctly at 3000e6 (within 1 unit of rounding), both via the consumer and via `getValue` directly.

Stubs: minimal v3-core / v3-periphery / OpenZeppelin / Chainlink interfaces and libraries (FullMath is the real 512-bit
mulDiv without assembly; PoolAddress resolves the pool via the mock factory).
INonfungiblePositionManager is an address-backed handle with `factory()/positions()` bound as free functions, because
decoding the 12-value `positions()` tuple without via-ir overflows the stack; the data and ABI are unchanged.
