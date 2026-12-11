# Bundling behind a zero-royalty token skips royalties on enforced-royalty collections

**Severity:** Medium

## Summary

`buyBundle` uses the royalty of the first token for the whole bundle. A seller places a token from a 0% collection first and an expensive token from an enforced-royalty collection second, and the creator of the expensive token is paid nothing.

## Root cause

Only `tokens[0]` is used to look up the royalty:

```solidity
function buyBundle(Bundle calldata b, bytes calldata sig) external {
    _verify(b, sig);
    (address receiver, uint256 royalty) =
        IERC2981(b.tokens[0].collection).royaltyInfo(b.tokens[0].id, b.price);
    _pay(receiver, royalty);
    _pay(b.seller, b.price - royalty - _fee(b.price));
    _transferAll(b.tokens, b.seller, msg.sender);
}
```

## Attack path

1. The seller owns a token from an enforced-royalty collection (7.5%) worth 40 WETH and a token from a 0% collection worth 0.01 WETH.
2. They sign a bundle listing for 40 WETH with the 0% token first.
3. A buyer calls `buyBundle`; `royaltyInfo` on the 0% collection returns 0 and no royalty is paid.

## Impact

The enforced-royalty creator loses 3 WETH on this sale. Since the bypass works for any enforced collection, the marketplace's royalty enforcement is ineffective; at Atelier's projected 2,000 WETH monthly volume in enforced collections, creators would lose up to 150 WETH a month.

## Proof of concept

`test_bundleRoyaltyBypass` lists the bundle above, buys it, and asserts the enforced collection's royalty receiver balance is unchanged while the seller received 39 WETH after the protocol fee.
