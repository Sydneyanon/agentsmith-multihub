# Contract minters can revert until they receive rare traits

**Severity:** Medium

## Summary

Traits are computed and stored inside the mint call from predictable inputs. A minting contract reads the traits of the token it just minted and reverts unless they are rare, paying only gas for each failed attempt.

## Root cause

The seed is known within the transaction and the outcome is observable before it ends:

```solidity
function mintAndReveal(uint256 n) external payable {
    for (uint256 i; i < n; i++) {
        uint256 id = ++totalMinted;
        uint256 seed = uint256(keccak256(abi.encode(blockhash(block.number - 1), msg.sender, id)));
        traits[id] = traitTable.pick(seed);
        _mint(msg.sender, id);
    }
}
```

## Attack path

1. The attacker deploys a contract that calls `mintAndReveal(1)` and then reads `traits[id]`.
2. If the trait is not in the top 1% rarity tier, the contract reverts and only gas is lost.
3. The attacker repeats from many blocks until most of the 100 legendary traits are theirs.

## Impact

The attacker obtains rare items at mint price (0.05 ETH) that trade around 8 ETH, about 790 ETH of value across 100 legendaries, while honest minters are left with almost no chance of a rare trait.

## Proof of concept

`test_rerollMint` runs the reverting contract over 500 simulated blocks and shows it minting only top-tier tokens.
