// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;
// AI-step target functions: clamped user/keeper actions only; no scripted exploit. Time moves via hunt_warp.
import {BaseTargetFunctions} from "@chimera/BaseTargetFunctions.sol";
import {vm} from "@chimera/Hevm.sol";
import {HuntMockToken} from "./HuntMockToken.sol";
import {Properties} from "./Properties.sol";

abstract contract TargetFunctions is BaseTargetFunctions, Properties {
    uint160 internal constant MIN_SQRT = 4295128739 + 1;
    uint160 internal constant MAX_SQRT = 1461446703485210103287273052203988822378723970342 - 1;
    uint256 internal constant MAX_POS = 8;

    function _touch() internal {
        uint256 p = block.timestamp / 1 weeks;
        if (!periodSeen[p]) { periodSeen[p] = true; touchedPeriods.push(p); }
    }

    function _pos(uint256 i) internal view returns (Pos memory) { return positions[i % positions.length]; }

    function hunt_warp(uint256 s) public { vm.warp(block.timestamp + between(s, 1, 30 days)); vm.roll(block.number + 1); }
    function hunt_switchActor(uint256 i) public { currentActor = actors[i % actors.length]; }

    function pool_mint(uint256 slot, int256 tl, uint256 width, uint128 amt) public /// @money
    {
        _touch();
        int24 lower = int24(between(tl, int256(-2000), int256(1950)) / 50 * 50); // typed literals: untyped -2000 makes chimera's signed between() overflow (0.8 checked arith) -> Panic 0x11
        int24 upper = lower + int24(int256(between(width, 1, 40) * 50));
        uint128 a = uint128(between(uint256(amt), 1e3, 1e24));
        uint256 index = slot % 4;
        pool.mint(address(this), index, lower, upper, a, "");
        bytes32 h = keccak256(abi.encode(index, lower, upper));
        if (!posKnown[h] && positions.length < MAX_POS) { posKnown[h] = true; positions.push(Pos(index, lower, upper)); }
    }

    function pool_burn(uint256 i, uint128 amt) public /// @money
    {
        if (positions.length == 0) return;
        _touch();
        Pos memory q = _pos(i);
        (uint128 liq, , , , ) = pool.positions(keccak256(abi.encodePacked(address(this), q.index, q.tl, q.tu)));
        if (liq == 0) return;                                  // harness fix: nothing to burn
        pool.burn(q.index, q.tl, q.tu, uint128(between(uint256(amt), 1, uint256(liq)))); // harness fix: cap to position liquidity
        pool.collect(address(this), q.index, q.tl, q.tu, type(uint128).max, type(uint128).max);
    }

    function pool_swap(bool zeroForOne, uint256 amt) public /// @money
    {
        _touch();
        pool.swap(address(this), zeroForOne, int256(between(amt, 1, 1e24)), zeroForOne ? MIN_SQRT : MAX_SQRT, "");
    }

    function pool_advancePeriod() public { _touch(); pool._advancePeriod(); }

    function gauge_notify(uint256 tokSel, uint256 amt) public /// @money
    {
        _touch();
        address t = rewardTokens[tokSel % rewardTokens.length];
        uint256 a = between(amt, 1e18, 1e24);
        uint256 p = block.timestamp / 1 weeks;
        uint256 b0 = HuntMockToken(t).balanceOf(address(gauge));
        gauge.notifyRewardAmount(t, a);
        uint256 d = HuntMockToken(t).balanceOf(address(gauge)) - b0;
        ghostFunded[p][t] += d; ghostFundedTotal[t] += d;
    }

    function gauge_notifyNextPeriod(uint256 tokSel, uint256 amt) public /// @money
    {
        _touch();
        address t = rewardTokens[tokSel % rewardTokens.length];
        uint256 a = between(amt, 1e18, 1e24);
        uint256 p = block.timestamp / 1 weeks + 1;
        uint256 b0 = HuntMockToken(t).balanceOf(address(gauge));
        gauge.notifyRewardAmountNextPeriod(t, a);
        uint256 d = HuntMockToken(t).balanceOf(address(gauge)) - b0;
        ghostFunded[p][t] += d; ghostFundedTotal[t] += d;
        if (!periodSeen[p]) { periodSeen[p] = true; touchedPeriods.push(p); }
    }

    function gauge_claimPeriod(uint256 i, uint256 periodSel) public /// @money
    {
        if (positions.length == 0 || touchedPeriods.length == 0) return;
        _touch();
        Pos memory q = _pos(i);
        uint256 p = touchedPeriods[periodSel % touchedPeriods.length];
        uint256[] memory b0 = new uint256[](rewardTokens.length);
        for (uint256 j = 0; j < rewardTokens.length; j++) b0[j] = HuntMockToken(rewardTokens[j]).balanceOf(address(this));
        gauge.getPeriodReward(p, rewardTokens, address(this), q.index, q.tl, q.tu, address(this));
        for (uint256 j = 0; j < rewardTokens.length; j++) {
            uint256 d = HuntMockToken(rewardTokens[j]).balanceOf(address(this)) - b0[j];
            ghostClaimed[p][rewardTokens[j]] += d; ghostClaimedTotal[rewardTokens[j]] += d;
        }
    }

    function gauge_claimAll(uint256 i) public /// @money
    {
        if (positions.length == 0) return;
        _touch();
        Pos memory q = _pos(i);
        uint256[] memory b0 = new uint256[](rewardTokens.length);
        for (uint256 j = 0; j < rewardTokens.length; j++) b0[j] = HuntMockToken(rewardTokens[j]).balanceOf(address(this));
        gauge.getReward(address(this), q.index, q.tl, q.tu, rewardTokens, address(this));
        for (uint256 j = 0; j < rewardTokens.length; j++) {
            ghostClaimedTotal[rewardTokens[j]] += HuntMockToken(rewardTokens[j]).balanceOf(address(this)) - b0[j];
        }
    }
}
