// SPDX-License-Identifier: MIT
pragma solidity 0.8.13;

import "./BaseC.sol";

/// claim C-06: VoterV3 votes persist across epochs at the weight recorded when cast (Thena's
/// per-epoch weights were removed). A lock whose voting power has fully decayed (expired) keeps its
/// full gauge weight and bribe balance for every later epoch; only its owner can poke/reset it.
/// Its stale weight keeps pulling emissions to its gauge and captures new bribes in full.
contract C06_ExpiredLockKeepsVoting is BaseC {
    function test_C06_expiredLockStillEarnsEmissionsAndBribes() public {
        _deployCore(2);
        uint256 t0 = block.timestamp;
        uint256 dur = 10 * WEEK;
        uint256 aId = _lock(alice, 1_000_000e18, dur, false);   // expires after 10 epochs
        uint256 bId = _lock(bob, 1_000_000e18, 4 * 365 days, false);

        vm.warp(t0 + NOVOTE + 1);
        _vote1(alice, aId, pools[0]);
        _vote1(bob, bId, pools[1]);
        uint256 wA = voter.weights(pools[0]);

        // 12 epochs later: alice's lock is expired, she never touched her vote
        uint256 tNow = t0 + 12 * WEEK;
        vm.warp(tNow + NOVOTE + 1);
        assertEq(ve.balanceOfNFT(aId), 0, "no voting power left");
        assertEq(voter.weights(pools[0]), wA, "gauge weight unchanged");
        assertEq(voter.usedWeights(aId), wA);

        // nobody else can clean the stale vote
        vm.prank(bob);
        vm.expectRevert(bytes("NAO||VE"));
        voter.poke(aId);

        // a briber pays pool A this epoch; the expired lock is the only bribe holder
        Bribe ext = Bribe(gm.external_bribes(gauges[0]));
        tA.mint(attacker, 500e18);
        vm.startPrank(attacker);
        tA.approve(address(ext), type(uint256).max);
        ext.notifyRewardAmount(address(tA), 500e18);
        vm.stopPrank();

        // epoch flip: gauge A (zero live power) still receives emissions
        vm.warp(tNow + WEEK);
        gm.distributeAll();
        uint256 toA = MockGaugeC(gauges[0]).received();
        uint256 toB = MockGaugeC(gauges[1]).received();
        emit log_named_uint("emission to A (expired voter) ", toA);
        emit log_named_uint("emission to B (live 4y voter) ", toB);
        assertGt(toA, 0, "zero-power voter still directs emission");
        assertEq(ext.earned(aId, address(tA)), 500e18, "expired lock captures the whole bribe");
    }
}
