// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;
// Blind AI-step target functions: one clamped wrapper per user/keeper entry point on the money map
// (pool mint/burn/swap/flash/advancePeriod, gauge notify/claim). Time moves at most 7 days per step
// (same bound as Medusa/Echidna default maxTimeDelay). No scripted sequences.
import {BaseTargetFunctions} from "@chimera/BaseTargetFunctions.sol";
import {vm} from "@chimera/Hevm.sol";
import {HuntMockToken} from "./HuntMockToken.sol";
import {Properties} from "./Properties.sol";

abstract contract TargetFunctions is BaseTargetFunctions, Properties {
    uint160 internal constant MIN_SQRT = 4295128739 + 1;
    uint160 internal constant MAX_SQRT = 1461446703485210103287273052203988822378723970342 - 1;
    uint256 internal constant MAX_POS = 8;

    function _touch() internal {
        uint256 p = block.timestamp / PERIOD;
        if (!periodSeen[p]) { periodSeen[p] = true; touchedPeriods.push(p); }
    }
    function _pos(uint256 i) internal view returns (Pos memory) { return positions[i % positions.length]; }
    function _key(Pos memory q) internal view returns (bytes32) { return keccak256(abi.encodePacked(address(this), q.index, q.tl, q.tu)); }

    function hunt_warp(uint256 s) public { vm.warp(block.timestamp + between(s, 1, 7 days)); vm.roll(block.number + 1); }
    function hunt_switchActor(uint256 i) public { currentActor = actors[i % actors.length]; }

    function pool_mint(uint256 slot, int256 tl, uint256 width, uint128 amt) public /// @money
    {
        _touch();
        int24 lower = int24(between(tl, int256(-2000), int256(1950)) / 50 * 50);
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
        (uint128 liq, , , , ) = pool.positions(_key(q));
        if (liq == 0) return;                                  // nothing to burn: not a user action
        uint128 a = uint128(between(uint256(amt), 1, uint256(liq))); // never burn more than the position holds
        pool.burn(q.index, q.tl, q.tu, a);
        pool.collect(address(this), q.index, q.tl, q.tu, type(uint128).max, type(uint128).max);
    }

    function pool_swap(bool zeroForOne, uint256 amt) public /// @money
    {
        _touch();
        address tin = zeroForOne ? token0 : token1;
        uint256 b0 = HuntMockToken(tin).balanceOf(address(this));
        (uint128 p0, uint128 p1) = pool.protocolFees();
        pool.swap(address(this), zeroForOne, int256(between(amt, 1, 1e24)), zeroForOne ? MIN_SQRT : MAX_SQRT, "");
        uint256 paid = b0 - HuntMockToken(tin).balanceOf(address(this));
        (uint128 q0, uint128 q1) = pool.protocolFees();
        uint256 took = zeroForOne ? uint256(q0) - p0 : uint256(q1) - p1;
        uint256 feeTotal = paid * pool.fee() / 1e6;
        if (took > feeTotal + 1) protocolTookMoreThanFee = true;
        if (feeTotal >= 1e6) { sawSwapFee = true; swapShareBps = took * 10000 / feeTotal; }
    }

    function pool_flash(uint256 a0, uint256 a1) public /// @money
    {
        _touch();
        if (pool.liquidity() == 0) return;
        uint256 r0 = HuntMockToken(token0).balanceOf(address(pool));
        uint256 r1 = HuntMockToken(token1).balanceOf(address(pool));
        flashOwe0 = r0 == 0 ? 0 : between(a0, 0, r0);
        flashOwe1 = r1 == 0 ? 0 : between(a1, 0, r1);
        if (flashOwe0 + flashOwe1 == 0) return;
        (uint128 p0, uint128 p1) = pool.protocolFees();
        uint256 c0 = HuntMockToken(token0).balanceOf(address(this));
        uint256 c1 = HuntMockToken(token1).balanceOf(address(this));
        pool.flash(address(this), flashOwe0, flashOwe1, "");
        // fee actually paid by the borrower = balance lost
        uint256 f0 = c0 - HuntMockToken(token0).balanceOf(address(this));
        uint256 f1 = c1 - HuntMockToken(token1).balanceOf(address(this));
        (uint128 q0, uint128 q1) = pool.protocolFees();
        uint256 t0 = uint256(q0) - p0; uint256 t1 = uint256(q1) - p1;
        if (t0 > f0 + 1 || t1 > f1 + 1) protocolTookMoreThanFee = true;
        if (f0 >= 1e6) { sawFlashFee = true; flashShareBps = t0 * 10000 / f0; }
        else if (f1 >= 1e6) { sawFlashFee = true; flashShareBps = t1 * 10000 / f1; }
        flashOwe0 = 0; flashOwe1 = 0;
    }

    function pool_advancePeriod() public { _touch(); pool._advancePeriod(); }

    /// permissionless: pool picks up the factory's configured protocol fee (public pool ABI)
    function pool_syncFeeProtocol() public { pool.setFeeProtocol(); }

    /// admin config (restricted; harness is AccessManager admin): per-pool protocol fee within the documented 0..100 range
    function admin_setPoolFeeProtocol(uint8 v) public {
        v = uint8(between(v, 0, 100));
        factory.setPoolFeeProtocol(address(pool), v);
    }

    function _fund(address t, uint256 a, uint256 p, bool next) internal {
        uint256 b0 = HuntMockToken(t).balanceOf(address(gauge));
        if (next) gauge.notifyRewardAmountNextPeriod(t, a); else gauge.notifyRewardAmount(t, a);
        uint256 d = HuntMockToken(t).balanceOf(address(gauge)) - b0;
        ghostFunded[p][t] += d; ghostFundedTotal[t] += d;
        if (!periodSeen[p]) { periodSeen[p] = true; touchedPeriods.push(p); }
    }

    function gauge_notify(uint256 tokSel, uint256 amt) public /// @money
    {
        _touch();
        _fund(rewardTokens[tokSel % rewardTokens.length], between(amt, 1e18, 1e24), block.timestamp / PERIOD, false);
    }

    function gauge_notifyNextPeriod(uint256 tokSel, uint256 amt) public /// @money
    {
        _touch();
        _fund(rewardTokens[tokSel % rewardTokens.length], between(amt, 1e18, 1e24), block.timestamp / PERIOD + 1, true);
    }

    function _bal() internal view returns (uint256[] memory b) {
        b = new uint256[](rewardTokens.length);
        for (uint256 j = 0; j < rewardTokens.length; j++) b[j] = HuntMockToken(rewardTokens[j]).balanceOf(address(this));
    }

    function gauge_claimPeriod(uint256 i, uint256 periodSel) public /// @money
    {
        if (positions.length == 0 || touchedPeriods.length == 0) return;
        _touch();
        Pos memory q = _pos(i);
        uint256 p = touchedPeriods[periodSel % touchedPeriods.length];
        uint256[] memory b0 = _bal();
        gauge.getPeriodReward(p, rewardTokens, address(this), q.index, q.tl, q.tu, address(this));
        uint256[] memory b1 = _bal();
        for (uint256 j = 0; j < rewardTokens.length; j++) {
            uint256 d = b1[j] - b0[j];
            ghostClaimed[p][rewardTokens[j]] += d; ghostClaimedTotal[rewardTokens[j]] += d;
        }
        // claim-once check: same period, same position, same block
        gauge.getPeriodReward(p, rewardTokens, address(this), q.index, q.tl, q.tu, address(this));
        uint256[] memory b2 = _bal();
        for (uint256 j = 0; j < rewardTokens.length; j++) {
            uint256 d2 = b2[j] - b1[j];
            secondClaimPaid += d2;
            ghostClaimed[p][rewardTokens[j]] += d2; ghostClaimedTotal[rewardTokens[j]] += d2;
        }
    }

    function gauge_claimAll(uint256 i) public /// @money
    {
        if (positions.length == 0) return;
        _touch();
        Pos memory q = _pos(i);
        uint256[] memory b0 = _bal();
        gauge.getReward(address(this), q.index, q.tl, q.tu, rewardTokens, address(this));
        uint256[] memory b1 = _bal();
        for (uint256 j = 0; j < rewardTokens.length; j++) ghostClaimedTotal[rewardTokens[j]] += b1[j] - b0[j];
    }
}
