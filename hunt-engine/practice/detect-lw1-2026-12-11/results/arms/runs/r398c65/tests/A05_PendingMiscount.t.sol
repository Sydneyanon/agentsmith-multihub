// SPDX-License-Identifier: BSD-3-Clause
pragma solidity 0.8.13;

import "./BaseA.sol";
import { NoScoreUpdatesRequired } from "../../contracts/Tokens/Prime/Prime.sol";

/// A-05: a token minted after a round starts is not counted in pendingScoreUpdates, but updateScores accepts it
/// and decrements the counter. The counter hits 0 while an old holder still has a stale score; updateScores then
/// reverts NoScoreUpdatesRequired for that holder.
contract A05_PendingMiscount is BaseA {
    function test_A05_newHolderExhaustsRound() public {
        _deploy(address(0), 0);
        address old = _user(1);
        _setupUser(old, 5_000e18, 10e18);
        _issue(old, false);

        vm.prank(admin);
        prime.updateMultipliers(address(vBTC), 1e18, 1e18); // round: 1 pending (old)
        assertEq(prime.pendingScoreUpdates(), 1);

        // new holder claims after the round started (fresh score already)
        address fresh = _user(2);
        vm.warp(1_000_000);
        _setupUser(fresh, 1_000e18, 1e18);
        prime.xvsUpdated(fresh);
        vm.warp(block.timestamp + 90 days);
        vm.prank(fresh);
        prime.claim();

        address[] memory us = new address[](1);
        us[0] = fresh;
        vm.prank(address(0xBAD));
        prime.updateScores(us);
        assertEq(prime.pendingScoreUpdates(), 0);

        (, uint256 scoreBefore, ) = prime.interests(address(vBTC), old);
        us[0] = old;
        vm.expectRevert(NoScoreUpdatesRequired.selector);
        prime.updateScores(us);
        assertFalse(prime.isScoreUpdated(prime.nextScoreUpdateRoundId(), old));
        (, uint256 scoreAfter, ) = prime.interests(address(vBTC), old);
        assertEq(scoreAfter, scoreBefore); // still computed with the old multipliers
    }
}
