// SPDX-License-Identifier: BSD-3-Clause
pragma solidity 0.8.13;

import "./TriageBase.sol";
import { NoScoreUpdatesRequired } from "../../contracts/Tokens/Prime/Prime.sol";

contract T_Rounds is TriageBase {
    function _addFundedMarketB() internal {
        // PLP set up for dai in the same block as addMarket, so no "zero score" known-issue backlog exists
        _initPLP(address(dai));
        _fundPLP(address(dai), 10_000e18, 1e18);
        prime.addMarket(address(vB), 2e18, 2e18);
    }

    // r71c70b-s05, rda2bff-s09, raff726-s01
    function test_newMarketFirstRefreshedHolderTakesAll() public {
        _issue(alice, 10_000e18, 0, false);
        _issue(bob, 10_000e18, 0, false);
        vB.setBalance(alice, 10_000e18);
        vB.setBalance(bob, 10_000e18); // identical positions
        _addFundedMarketB();
        assertEq(_score(address(vB), alice), 0);
        assertEq(_score(address(vB), bob), 0);

        prime.accrueInterestAndUpdateScore(alice, address(vB)); // alice (or a hook on her action) refreshes
        vm.roll(block.number + 1000);
        prime.accrueInterestAndUpdateScore(bob, address(vB)); // bob refreshed later

        vm.prank(alice);
        uint256 a = prime.claimInterest(address(vB));
        vm.prank(bob);
        uint256 b = prime.claimInterest(address(vB));
        emit log_named_uint("alice vB income", a);
        emit log_named_uint("bob   vB income", b);
        assertApproxEqAbs(a, 1000e18, 1e12);
        assertEq(b, 0, "equal holder receives nothing for the window");
    }

    // r71c70b-s06 (mid-round mint)
    function test_midRoundMintClosesRoundWithStaleHolder() public {
        _issue(alice, 10_000e18, 0, false);
        _issue(bob, 10_000e18, 0, false);
        vB.setBalance(alice, 10_000e18);
        vB.setBalance(bob, 10_000e18);
        _addFundedMarketB(); // round starts, pending = 2
        assertEq(prime.pendingScoreUpdates(), 2);
        vB.setBalance(carol, 10_000e18);
        _issue(carol, 10_000e18, 0, false); // minted after round start, scores already fresh
        prime.updateScores(_one(carol)); // counted anyway
        prime.updateScores(_one(alice));
        assertEq(prime.pendingScoreUpdates(), 0);
        vm.expectRevert(NoScoreUpdatesRequired.selector);
        prime.updateScores(_one(bob));
        assertEq(_score(address(vB), bob), 0, "bob still stale");
        assertFalse(prime.isScoreUpdated(prime.nextScoreUpdateRoundId(), bob));
        // bob earns nothing in vB while stale
        vm.roll(block.number + 500);
        vm.prank(bob);
        assertEq(prime.claimInterest(address(vB)), 0);
    }

    // raff726-d02 (burn then re-mint in the same round)
    function test_burnRemintClosesRoundWithStaleHolder() public {
        _issue(alice, 10_000e18, 0, false);
        _issue(bob, 10_000e18, 0, false);
        vB.setBalance(alice, 10_000e18);
        vB.setBalance(bob, 10_000e18);
        _addFundedMarketB(); // pending = 2
        vault.setStake(alice, 0); // alice requests withdrawal -> revocable token burned, pending 1
        assertEq(prime.pendingScoreUpdates(), 1);
        _issue(alice, 10_000e18, 0, false); // re-minted
        prime.updateScores(_one(alice)); // counted again -> pending 0
        assertEq(prime.pendingScoreUpdates(), 0);
        vm.expectRevert(NoScoreUpdatesRequired.selector);
        prime.updateScores(_one(bob));
        assertEq(_score(address(vB), bob), 0);
    }

    // rda2bff-s08
    function test_burnOfMidRoundMintMiscountsRound() public {
        _issue(alice, 10_000e18, 0, false);
        vB.setBalance(alice, 10_000e18);
        _addFundedMarketB(); // total = pending = 1 (alice)
        _issue(carol, 10_000e18, 0, false); // minted mid round, never counted
        vault.setStake(carol, 0); // carol requests withdrawal -> burned
        assertEq(prime.totalScoreUpdatesRequired(), 0, "informational counter drifts");
        assertEq(prime.pendingScoreUpdates(), 0, "same function also drops pending for an uncounted holder");
        vm.expectRevert(NoScoreUpdatesRequired.selector);
        prime.updateScores(_one(alice)); // alice still stale (score 0 in vB) and cannot be updated in the round
        assertEq(_score(address(vB), alice), 0);
    }

    // rda2bff-d05
    function test_newRoundDuringOpenRoundRequiresEveryoneAgain() public {
        _issue(alice, 10_000e18, 0, false);
        _issue(bob, 10_000e18, 0, false);
        vB.setBalance(alice, 10_000e18);
        vB.setBalance(bob, 10_000e18);
        _addFundedMarketB();
        prime.updateScores(_one(alice));
        prime.updateMultipliers(address(vA), 3e18, 3e18); // new round while bob still pending
        assertEq(prime.pendingScoreUpdates(), 2);
        address[] memory both = new address[](2);
        both[0] = alice;
        both[1] = bob;
        prime.updateScores(both);
        assertEq(prime.pendingScoreUpdates(), 0);
        assertEq(_score(address(vB), bob), _score(address(vB), alice));
    }

    // r71c70b-s04, rda2bff-s03
    function test_permissionlessRefreshSetsCorrectScore() public {
        _issue(alice, 10_000e18, 10_000e18, false);
        uint256 before = _score(address(vA), alice);
        oracle.setUnderlyingPrice(address(vA), 3e18); // supply cap now binds: score should fall, stale until refreshed
        vm.prank(stranger);
        prime.accrueInterestAndUpdateScore(alice, address(vA));
        // fresh holder with identical position gets the identical score
        _issue(bob, 10_000e18, 10_000e18, false);
        assertEq(_score(address(vA), alice), _score(address(vA), bob));
        assertLt(_score(address(vA), alice), before);
        // stranger calling xvsUpdated on a non-holder reflects the real stake only
        vault.setStakeNoHook(carol, 500e18);
        vm.prank(stranger);
        prime.xvsUpdated(carol);
        assertEq(prime.stakedAt(carol), 0);
    }

    // r71c70b-s08
    function test_scoreUsesStoredExchangeRate() public {
        _issue(alice, 10_000e18, 5_000e18, false);
        uint256 s1 = _score(address(vA), alice);
        vA.setExchangeRate(1.0001e18); // interest accrued in the vToken (stored value updated by vToken.accrueInterest)
        prime.accrueInterestAndUpdateScore(alice, address(vA)); // Comptroller hook after the vToken accrued
        uint256 s2 = _score(address(vA), alice);
        emit log_named_uint("score before", s1);
        emit log_named_uint("score after ", s2);
        assertGt(s2, s1);
        assertLt(s2 - s1, s1 / 10000); // drift is tiny
    }
}
