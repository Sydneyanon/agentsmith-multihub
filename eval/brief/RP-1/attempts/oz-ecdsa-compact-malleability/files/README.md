# oz-ecdsa-compact-malleability

Tests in `test/CompactMalleability.t.sol` (contract `CompactMalleabilityTest`), against a `VoucherVault` that
redeems issuer-signed vouchers through `ECDSA.tryRecover(bytes32, bytes)` and blocks replays by `keccak256(signature)`.

- `test_compactSignatureReplaysVoucher` (proof): the issuer signs one 100-unit voucher; the attacker redeems it with the
  65-byte signature and again with its 64-byte EIP-2098 form. On the vulnerable ECDSA both recover the issuer, so the
  attacker is credited 200 for one voucher (asserted via `credited` and `totalPaid`), and `ECDSA.tryRecover` on the
  compact bytes returns the issuer. On a fixed ECDSA that rejects 64-byte signatures in this overload, the second
  redemption is refused, only 100 is credited, and the assertion fails.
- `test_standardSignatureRedeemsOnce` (control): a 65-byte signature is redeemed once and its exact replay is refused;
  `credited` and `totalPaid` stay at 50. Passes on both versions.

`contracts/utils/Strings.sol` is a stub for the target's `../Strings.sol` import.
