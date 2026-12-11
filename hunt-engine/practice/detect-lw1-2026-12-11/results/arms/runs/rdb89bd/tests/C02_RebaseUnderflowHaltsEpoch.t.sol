// SPDX-License-Identifier: MIT
pragma solidity 0.8.13;

import "./BaseC.sol";

/// claim C-02: MinterUpgradeable.calculate_rebase subtracts smNFTBalance from a supply that no longer
/// contains it (smNFT BLACK is burned). circulatingBlack = totalSupply - veBalance - 2*smNFT (in effect).
/// Once enough locks become smNFT, update_period underflows and every GaugeManager.distribute* call
/// (which calls update_period first) reverts: emissions and gauge distribution stop for everybody.
contract C02_RebaseUnderflowHaltsEpoch is BaseC {
    function test_C02_smNFTConversionBricksUpdatePeriod() public {
        _deployCore(1);
        uint256 t0 = block.timestamp;

        uint256 aId = _lock(alice, 150_000_000e18, 4 * 365 days, false); // ordinary 4y lock
        _lock(bob, 150_000_000e18, 4 * 365 days, true);                   // smNFT lock (burned)

        // epoch flip works today
        vm.warp(t0 + WEEK);
        gm.distributeAll();
        assertEq(minter.active_period(), t0 + WEEK);

        // Alice upgrades her normal lock to smNFT: a documented user action
        vm.warp(t0 + WEEK + 100);
        vm.prank(alice);
        ve.increase_unlock_time(aId, 4 * 365 days, true);

        // BLACK outside the escrow is still large (real circulating supply > 0) ...
        uint256 outside = black.totalSupply() - black.balanceOf(address(ve));
        emit log_named_uint("BLACK outside VotingEscrow", outside);
        emit log_named_uint("smNFTBalance             ", ve.smNFTBalance());
        assertGt(outside, 100_000_000e18);

        // ... but the next epoch flip reverts (arithmetic underflow in calculate_rebase)
        vm.warp(t0 + 2 * WEEK);
        vm.expectRevert(stdError.arithmeticError);
        minter.update_period();
        vm.expectRevert(stdError.arithmeticError);
        gm.distributeAll();

        // and it stays bricked in later epochs
        vm.warp(t0 + 10 * WEEK);
        vm.expectRevert(stdError.arithmeticError);
        gm.distributeAll();
    }
}
