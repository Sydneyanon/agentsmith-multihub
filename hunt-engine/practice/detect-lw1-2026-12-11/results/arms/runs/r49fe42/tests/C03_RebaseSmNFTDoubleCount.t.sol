// SPDX-License-Identifier: MIT
pragma solidity 0.8.13;

import "./BaseC.sol";

/// C-03: MinterUpgradeable.calculate_rebase subtracts smNFTBalance from circulating supply although the smNFT
/// tokens are already burned (gone from totalSupply): circulating = S - V - B instead of S - V.
/// (a) the ve rebase is understated whenever smNFTBalance > 0;
/// (b) once smNFTBalance exceeds the BLACK held outside the VotingEscrow, the subtraction underflows and
///     update_period() reverts. Every GaugeManager.distribute* calls update_period first, so emissions,
///     rebases and gauge distribution halt for good. Any holder can push the system there by converting
///     their own BLACK into a supermassive lock (each token converted lowers S - V - B by 2).
contract C03_RebaseSmNFTDoubleCount is BaseC {
    function setUp() public {
        // alice: 1,000,000 BLACK, bob: 1,000,000 BLACK
        _deployCore(1_000_000e18, 1_000_000e18);
        vm.prank(alice);
        black.approve(address(ve), type(uint256).max);
        vm.prank(bob);
        black.approve(address(ve), type(uint256).max);
    }

    function test_C03a_rebaseUnderstated() public {
        // alice locks 400k normally (stays in VotingEscrow), bob makes a 300k supermassive lock (burned)
        vm.prank(alice);
        ve.create_lock(400_000e18, 4 * 365 days, false);
        vm.prank(bob);
        ve.create_lock(300_000e18, 2 * WEEK, true);

        uint256 S = black.totalSupply();            // 1,700,000
        uint256 V = black.balanceOf(address(ve));   //   400,000
        uint256 B = ve.smNFTBalance();              //   300,000
        uint256 bonus = ve.calculate_sm_nft_bonus(B);
        assertEq(S, 1_700_000e18);
        // BLACK really outside ve: alice 600k + bob 700k = 1.3M = S - V
        assertEq(black.balanceOf(alice) + black.balanceOf(bob), S - V);

        uint256 weekly = 1_000_000e18;
        uint256 got = minter.calculate_rebase(weekly);
        // the formula the code means: circulating = (S + B + bonus) - (V + B + bonus) = S - V
        uint256 supplyIntended = S + B + bonus;
        uint256 circIntended = S - V;
        uint256 intended = ((weekly * circIntended) / supplyIntended) * circIntended / (2 * supplyIntended);
        // what the code computes: circulating = S - V - B over supply S + bonus
        uint256 circCode = S - V - B;
        assertEq(got, ((weekly * circCode) / (S + bonus)) * circCode / (2 * (S + bonus)));
        assertLt(got, intended, "rebase understated");
        emit log_named_uint("rebase computed", got);
        emit log_named_uint("rebase if burned smNFT counted once", intended);
    }

    function test_C03b_updatePeriodBricked() public {
        // alice locks 900k normally; bob converts 600k into a supermassive lock.
        vm.prank(alice);
        ve.create_lock(900_000e18, 4 * 365 days, false);
        vm.prank(bob);
        ve.create_lock(600_000e18, 2 * WEEK, true);
        // S = 1.4M, V = 0.9M, B = 0.6M  -> S - V = 0.5M real circulating BLACK, but S - V - B < 0
        assertGt(black.balanceOf(bob), 0, "bob still holds circulating BLACK");

        _toNextEpoch();
        vm.expectRevert(stdError.arithmeticError); // arithmetic underflow in calculate_rebase
        minter.update_period();

        // the public distribution entry points all call update_period first -> all revert
        address[] memory none = new address[](0);
        vm.expectRevert(stdError.arithmeticError);
        gm.distribute(none);
        vm.expectRevert(stdError.arithmeticError);
        gm.distributeAll();

        // and it stays broken in later epochs (nothing in the system can reduce smNFTBalance)
        _toNextEpoch();
        vm.expectRevert(stdError.arithmeticError);
        minter.update_period();
        assertTrue(minter.check(), "emission due but cannot be minted");
    }
}
