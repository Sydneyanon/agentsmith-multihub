# Vouchers omit chain ID and can be redeemed on every production chain

**Severity:** High

## Summary

The voucher digest contains the recipient, token, amount and nonce but neither the chain ID nor a domain that differs between chains, and the gateway has the same address everywhere. A voucher issued for chain 8453 can be redeemed on chains 1 and 42161 as well.

## Root cause

The digest lacks any chain-specific field:

```solidity
function digest(Voucher calldata v) internal view returns (bytes32) {
    return keccak256(abi.encode(VOUCHER_TYPEHASH, v.recipient, v.token, v.amount, v.nonce, address(this)));
    // address(this) is identical on every chain (CREATE2); no block.chainid
}
```

## Attack path

1. The attacker burns 300,000 USDC on mainnet and receives a voucher for chain 8453.
2. They redeem it on chain 8453.
3. They submit the same voucher to `redeem` on chain 42161; the nonce is unused there and the signatures verify.
4. They repeat on any other production deployment.

## Impact

Every burn can be released once per production chain, so the attacker receives 600,000 USDC for 300,000 burnt and drains the gateway liquidity on chain 42161 that backs other users.

## Proof of concept

`test_crossChainReplay` deploys two gateways with chain IDs 8453 and 42161 via `vm.chainId`, signs one voucher and redeems it on both.
