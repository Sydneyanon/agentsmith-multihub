// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "./BaseA.sol";

contract MultiA is BaseA {
    TokA tok;
    MiniAave pool;

    function setUp() public {
        tok = new TokA("TOK", 18);
        pool = new MiniAave();
        pool.list(address(tok));
    }

    function _strat() internal returns (StrategySupplyAAVEv3 s) {
        s = new StrategySupplyAAVEv3(address(this), address(tok), address(pool));
    }

    function _two(uint16 w0, uint16 w1) internal returns (MultiStrategyVault v, StrategySupplyAAVEv3 s0, StrategySupplyAAVEv3 s1) {
        s0 = _strat();
        s1 = _strat();
        IStrategy[] memory s = new IStrategy[](2);
        s[0] = IStrategy(address(s0));
        s[1] = IStrategy(address(s1));
        uint16[] memory w = new uint16[](2);
        w[0] = w0;
        w[1] = w1;
        v = _msvault(address(tok), s, w);
        s0.transferOwnership(address(v));
        s1.transferOwnership(address(v));
    }

    /// A-07: _deallocateAssets calls undeploy(0) on any strategy that holds nothing; StrategySupplyBase.undeploy
    /// reverts on zero, so every withdrawal reverts while one strategy is empty (e.g. right after addStrategy).
    function test_A07_addStrategy_freezesAllWithdrawals() public {
        (MultiStrategyVault v, , ) = _two(5000, 5000);
        uint256 sh = _deposit(address(v), tok, alice, 100e18);
        StrategySupplyAAVEv3 s2 = _strat();
        s2.transferOwnership(address(v));
        vm.prank(owner);
        v.addStrategy(IStrategy(address(s2))); // routine manager action, weight 0, holds 0

        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSignature("ZeroAmount()"));
        v.redeem(sh, alice, alice);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSignature("ZeroAmount()"));
        v.redeem(sh / 3, alice, alice);
    }

    /// A-07b: a strategy configured with weight 0 at initialisation never receives funds, so the vault's
    /// withdrawals revert from day one.
    function test_A07b_zeroWeightStrategy_freezesWithdrawals() public {
        (MultiStrategyVault v, , ) = _two(10000, 0);
        uint256 sh = _deposit(address(v), tok, alice, 100e18);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSignature("ZeroAmount()"));
        v.redeem(sh, alice, alice);
    }

    /// A-07c: a small withdrawal whose pro-rata slice for a small strategy rounds to zero reverts too.
    function test_A07c_smallWithdrawRoundsToZero_reverts() public {
        (MultiStrategyVault v, , ) = _two(9999, 1);
        _deposit(address(v), tok, alice, 100e18);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSignature("ZeroAmount()"));
        v.redeem(5000, alice, alice); // 5000 wei of assets: slice for strategy 1 = 5000*1e16/1e20 = 0
    }

    /// A-08: addStrategy never approves the new strategy to pull the vault's asset (initialize does, for the
    /// initial ones). Once the manager gives it a weight, every deposit reverts.
    function test_A08_addedStrategyNotApproved_depositsRevert() public {
        (MultiStrategyVault v, , ) = _two(5000, 5000);
        _deposit(address(v), tok, alice, 100e18);
        StrategySupplyAAVEv3 s2 = _strat();
        s2.transferOwnership(address(v));
        vm.startPrank(owner);
        v.addStrategy(IStrategy(address(s2)));
        uint16[] memory w = new uint16[](3);
        w[0] = 4000;
        w[1] = 4000;
        w[2] = 2000;
        v.setWeights(w);
        vm.stopPrank();
        assertEq(tok.allowance(address(v), address(s2)), 0);

        tok.mint(bob, 10e18);
        vm.startPrank(bob);
        tok.approve(address(v), 10e18);
        vm.expectRevert(); // ERC20: insufficient allowance inside s2.deploy
        v.deposit(10e18, bob);
        vm.stopPrank();
    }

    /// seen-low: _allocateAssets rounds each slice down; the remainder stays idle in the vault, is not counted in
    /// totalAssets and the depositor is credited only with the deployed part.
    function test_A_lowAllocateDust() public {
        (MultiStrategyVault v, , ) = _two(3333, 3333);
        uint256 sh = _deposit(address(v), tok, alice, 1e18 + 1);
        assertEq(tok.balanceOf(address(v)), 1, "dust idle in vault");
        assertEq(v.totalAssets(), 1e18);
        assertEq(sh, 1e18);
    }
}
