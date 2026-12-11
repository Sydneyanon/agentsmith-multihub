// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "./BaseA.sol";

contract VaultBaseA is BaseA {
    TokA tok;
    MiniAave pool;
    Vault v;
    StrategySupplyAAVEv3 s;

    function setUp() public {
        tok = new TokA("TOK", 18);
        pool = new MiniAave();
        (v, s) = _aaveVault(tok, pool);
    }

    /// A-09: the per-wallet deposit cap checks balanceOf(msg.sender) only; depositing to another receiver
    /// (or to self after moving shares out) is never capped.
    function test_A09_maxDeposit_bypassedViaReceiver() public {
        vm.prank(owner);
        v.setMaxDeposit(10e18);
        tok.mint(alice, 100e18);
        vm.startPrank(alice);
        tok.approve(address(v), 100e18);
        // alice keeps no shares herself and deposits for bob repeatedly: the receiver's balance is never checked
        v.deposit(10e18, bob);
        v.deposit(10e18, bob);
        v.deposit(10e18, bob);
        // and a capped wallet can reset its own cap by moving shares out
        v.deposit(10e18, alice);
        vm.expectRevert(abi.encodeWithSignature("MaxDepositReached()"));
        v.deposit(1e18, alice);
        v.transfer(bob, 10e18);
        v.deposit(10e18, alice);
        vm.stopPrank();
        assertEq(v.balanceOf(bob), 40e18, "bob holds 4x the cap");
    }

    /// A-10: ERC4626 non-compliance on value paths.
    /// (a) withdraw() returns the asset amount instead of the shares burned;
    /// (b) withdraw() delivers fewer assets than requested (shares rounded down) instead of burning a rounded-up share count;
    /// (c) mint() does not mint the requested share amount and charges rounded-down assets;
    /// (d) maxDeposit/maxMint return uint256.max while paused or while a cap applies.
    function test_A10_erc4626_noncompliance() public {
        _deposit(address(v), tok, alice, 100e18);
        pool.accrue(address(tok), address(s), 33e18 + 7); // price 1.33..

        uint256 sharesBefore = v.balanceOf(alice);
        uint256 balBefore = tok.balanceOf(alice);
        uint256 previewShares = v.previewWithdraw(10e18);
        vm.prank(alice);
        uint256 ret = v.withdraw(10e18, alice, alice);
        uint256 burned = sharesBefore - v.balanceOf(alice);
        uint256 got = tok.balanceOf(alice) - balBefore;
        assertEq(ret, got, "(a) return value is the asset amount");
        assertTrue(ret != burned, "(a) return value is not the shares burned");
        assertLt(got, 10e18, "(b) receiver gets less than the requested assets");
        assertEq(burned, previewShares, "(b) previewWithdraw rounds down too");

        // (c) mint
        tok.mint(bob, 100e18);
        vm.startPrank(bob);
        tok.approve(address(v), 100e18);
        uint256 want = 7e18 + 3;
        uint256 b0 = tok.balanceOf(bob);
        v.mint(want, bob);
        vm.stopPrank();
        uint256 paid = b0 - tok.balanceOf(bob);
        assertTrue(v.balanceOf(bob) != want, "(c) minted shares != requested shares");
        assertLt(paid, v.convertToAssets(want) + 1);

        // (d)
        vm.prank(owner);
        v.pause();
        assertEq(v.maxDeposit(alice), type(uint256).max, "(d) maxDeposit while paused");
        assertEq(v.maxMint(alice), type(uint256).max);
    }

    /// Last withdrawer: after fees and rounding, can the last holder exit fully? (checked: yes)
    function test_A_lastWithdrawer_exitsFully() public {
        uint256 sa = _deposit(address(v), tok, alice, 100e18);
        uint256 sb = _deposit(address(v), tok, bob, 50e18 + 3);
        pool.accrue(address(tok), address(s), 1e18 + 1);
        vm.prank(alice);
        v.redeem(sa, alice, alice);
        vm.prank(bob);
        v.redeem(sb, bob, bob);
        assertEq(v.totalSupply(), 0);
        assertEq(v.totalAssets(), 0);
    }
}
