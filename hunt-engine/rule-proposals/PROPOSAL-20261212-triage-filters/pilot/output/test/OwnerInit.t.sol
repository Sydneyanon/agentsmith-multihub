// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;
import "forge-std/Test.sol";
import "./Defaults.sol";

/// A-L05 / A-L06: owner of the bored clone can be taken by anyone via init() (reinitializer(2)).
/// Checks whether that owner controls anything (funds, upgrades) of the default proxy well.
contract OwnerInit is Test, Defaults {
    function test_cloneInitTakeover_noHarm() public {
        (WellUpgradeable well, IERC20[] memory tokens) = _deployDefaults();
        address lp = makeAddr("lp");
        address attacker = makeAddr("attacker");
        address bored = well.getImplementation();
        MockToken(address(tokens[0])).mint(lp, 1000e18);
        MockToken(address(tokens[1])).mint(lp, 1000e18);
        vm.startPrank(lp);
        tokens[0].approve(address(well), type(uint256).max);
        tokens[1].approve(address(well), type(uint256).max);
        uint256[] memory amts = new uint256[](2);
        amts[0] = 1000e18; amts[1] = 1000e18;
        well.addLiquidity(amts, 0, lp, type(uint256).max);
        vm.stopPrank();

        vm.prank(attacker);
        WellUpgradeable(bored).init("x", "y");
        assertEq(WellUpgradeable(bored).owner(), attacker);
        // the proxy's owner is unaffected and the attacker gains no control over pooled funds
        assertTrue(well.owner() != attacker);
        uint256 before = tokens[0].balanceOf(address(well)) + tokens[1].balanceOf(address(well));
        vm.prank(attacker);
        vm.expectRevert();
        well.upgradeTo(attacker);
        uint256 afterBal = tokens[0].balanceOf(address(well)) + tokens[1].balanceOf(address(well));
        emit log_named_uint("HARM", before - afterBal);
        emit log_named_uint("attackerBal", tokens[0].balanceOf(attacker) + tokens[1].balanceOf(attacker));
    }
}
