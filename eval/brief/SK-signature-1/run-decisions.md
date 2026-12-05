# SK-signature-1: decisions fixed before run 1 (Grok 0bd36050 #38)

Written before any F/P/A number exists. The frozen prereg is not edited; these notes go into the run record.

1. **r1, member `.recover(` (fixed in the detector).** A member call counts as verification when:
   - it has two or more arguments, or
   - its receiver is `ECDSA` / `SignatureChecker`, or
   - it has one argument and the contract has `using ECDSA for` / `using SignatureChecker for` (the OZ `digest.recover(sig)` form).

   A one-argument `IRec(t).recover(owner)` without such a `using` no longer counts (test `r1: ...`). A one-argument non-recovery `.recover(x)` in a contract that also uses ECDSA still counts: a known false-alarm shape.
2. **r2, lenient nonce reading (known).** Any call whose name contains "nonce" counts as a consumed nonce. That includes a read-only getter (`nonces(o)` in the digest with no increment) and `revert InvalidNonce()`. So REPLAY misses the real read-but-never-consumed bug. This is recorded, not changed.
3. **r3, DOMAIN needs an `immutable` (known).** A separator held in a plain storage variable set in the constructor (the Uniswap-V2 `bytes32 public DOMAIN_SEPARATOR` shape) is missed. The frozen text says "cached at deployment", so the rule is narrower than the mechanism. This is recorded, not changed.
