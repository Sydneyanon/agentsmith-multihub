# Skew opened right before the funding update rewrites funding for the whole interval across markets

**Severity:** High

## Summary

`openPosition` changes open interest before calling `updateFunding`, and the rate for the whole elapsed interval is taken from the skew at that moment. An attacker holding longs opens and closes a very large short in one transaction, so hours of funding that longs owed are booked as funding paid to longs.

## Root cause

The skew is updated first, then the full elapsed interval is priced at the new skew:

```solidity
function openPosition(uint256 marketId, int256 size) external {
    Market storage m = markets[marketId];
    _applyOI(m, size);              // skew changes first
    FundingModule.updateFunding(m); // elapsed interval priced at the new skew
    _openAt(m, msg.sender, size, m.cumulativeFunding);
}

function updateFunding(Market storage m) internal {
    uint256 elapsed = block.timestamp - m.lastFundingTime;
    int256 rate = _rate(int256(m.longOI) - int256(m.shortOI), m.skewScale);
    m.cumulativeFunding += rate * int256(elapsed);
    m.lastFundingTime = block.timestamp;
}
```

## Attack path

1. Seven hours after the last update, the ETH, BTC and SOL markets are all long-skewed, so longs owe shorts funding for those hours. The attacker holds a 5,000,000 USD long in each market.
2. In one `Multicall` transaction the attacker opens a 30,000,000 USD short in each market. Each open flips the skew before `updateFunding` runs, so the seven hours are booked at a rate where shorts pay longs (about 0.08% per hour).
3. In the same transaction the attacker closes the three shorts. No time has elapsed, so they pay no funding, only the 0.01% fee each way.

## Impact

Each 5,000,000 USD long receives about 28,000 USD of funding instead of paying about 20,000 USD, a swing of 48,000 USD per market and 144,000 USD over three markets, against 18,000 USD of fees. Honest shorts, who were the side owed funding, are charged for the seven hours instead, and the attack repeats every funding interval.

## Proof of concept

`test_retroFundingMultiMarket` sets up long skew in three markets, warps 7 hours, runs the multicall above and asserts the attacker's realised funding (+84,000 USD) and the existing shorts' funding charge.
