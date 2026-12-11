// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "./BaseA.sol";

contract StrategyA is BaseA {
    TokA tok;
    MiniAave pool;

    function setUp() public {
        tok = new TokA("TOK", 18);
        pool = new MiniAave();
    }

    function _feeSetup(Vault v) internal {
        vm.startPrank(owner);
        v.setFeeReceiver(feeRx);
        v.setPerformanceFee(1e8); // 10%
        vm.stopPrank();
    }

    /// A-03 control: without interference the manager's harvest mints performance-fee shares.
    function test_A03_control_feeMintedNormally() public {
        (Vault v, StrategySupplyAAVEv3 s) = _aaveVault(tok, pool);
        _feeSetup(v);
        _deposit(address(v), tok, alice, 100e18);
        pool.accrue(address(tok), address(s), 10e18);
        vm.prank(owner);
        v.rebalance(_harvestCmd());
        assertGt(v.balanceOf(feeRx), 0);
    }

    /// A-03: StrategySupplyBase.harvest() has no caller check; an outsider front-runs the manager's harvest,
    /// resets _deployedAmount to the current balance and the vault never charges the performance fee.
    function test_A03_publicHarvest_erasesPerformanceFee() public {
        (Vault v, StrategySupplyAAVEv3 s) = _aaveVault(tok, pool);
        _feeSetup(v);
        _deposit(address(v), tok, alice, 100e18);
        pool.accrue(address(tok), address(s), 10e18);

        vm.prank(attacker);
        int256 ch = s.harvest(); // anyone
        assertEq(ch, 10e18);

        vm.prank(owner);
        v.rebalance(_harvestCmd());
        assertEq(v.balanceOf(feeRx), 0, "profit was consumed by the outsider's harvest");
    }

    /// A-04: StrategySupplyBase.undeploy() never lowers _deployedAmount. After a normal withdrawal, the next harvest
    /// reports a loss equal to the withdrawn amount, so real profit earned afterwards is never charged.
    function test_A04_undeployKeepsDeployedAmount_profitHidden() public {
        (Vault v, StrategySupplyAAVEv3 s) = _aaveVault(tok, pool);
        _feeSetup(v);
        uint256 sh = _deposit(address(v), tok, alice, 100e18);
        vm.prank(alice);
        v.redeem(sh / 2, alice, alice);            // 50 assets leave the strategy
        pool.accrue(address(tok), address(s), 5e18); // +5 real profit
        // strategy believes it lost 45: newBalance 55 - stale deployed 100
        vm.prank(address(v));
        int256 ch = s.harvest();
        assertEq(ch, -45e18);
        assertEq(v.balanceOf(feeRx), 0);
    }

    /// A-04 (vault path): the manager's harvest after a withdrawal + profit mints no fee at all.
    function test_A04_vaultHarvest_noFeeAfterWithdraw() public {
        (Vault v, StrategySupplyAAVEv3 s) = _aaveVault(tok, pool);
        _feeSetup(v);
        uint256 sh = _deposit(address(v), tok, alice, 100e18);
        vm.prank(alice);
        v.redeem(sh / 2, alice, alice);
        pool.accrue(address(tok), address(s), 5e18);
        vm.prank(owner);
        v.rebalance(_harvestCmd());
        assertEq(v.balanceOf(feeRx), 0, "5e18 profit earned, no performance fee");
        // and the profit is now baked into _deployedAmount: a later harvest with no new profit also charges nothing
        vm.prank(owner);
        v.rebalance(_harvestCmd());
        assertEq(v.balanceOf(feeRx), 0);
    }

    /// A-05: StrategySupplyERC4626 reports and returns SHARES of the underlying vault as if they were ASSETS.
    /// After the underlying vault earns yield, a depositor's full redeem reverts and value is mis-reported.
    function test_A05_erc4626Strategy_sharesAsAssets() public {
        OZ4626 u = new OZ4626(IERC20(address(tok)));
        StrategySupplyERC4626 s = new StrategySupplyERC4626(address(this), address(tok), address(u));
        Vault v = _vault(address(tok), IStrategy(address(s)));
        s.transferOwnership(address(v));

        uint256 sh = _deposit(address(v), tok, alice, 100e18);
        // underlying vault doubles in value
        tok.mint(address(u), 100e18);
        assertApproxEqAbs(u.convertToAssets(u.balanceOf(address(s))), 200e18, 1e6);
        // BakerFi still reports 100 (share count), so the yield is invisible
        assertEq(v.totalAssets(), 100e18);

        // full redeem: strategy withdraws 100 assets (50 shares), sends only 50 back but tells the vault 100
        vm.prank(alice);
        vm.expectRevert(bytes("ERC20: transfer amount exceeds balance")); // vault tries to transfer 100 while holding 50
        v.redeem(sh, alice, alice);

        // partial redeem fails the same way: strategy sends 20, reports 40
        vm.prank(alice);
        vm.expectRevert(bytes("ERC20: transfer amount exceeds balance"));
        v.redeem((sh * 4) / 10, alice, alice);
    }

    /// A-05b: when the underlying share price is above 1 at deposit time, the depositor is credited with
    /// the share count (deployedAmount = shares), i.e. less than the assets paid.
    function test_A05b_erc4626Strategy_depositUnderCredited() public {
        OZ4626 u = new OZ4626(IERC20(address(tok)));
        tok.mint(bob, 100e18);
        vm.startPrank(bob);
        tok.approve(address(u), 100e18);
        u.deposit(100e18, bob);
        vm.stopPrank();
        tok.mint(address(u), 100e18); // price 2

        StrategySupplyERC4626 s = new StrategySupplyERC4626(address(this), address(tok), address(u));
        Vault v = _vault(address(tok), IStrategy(address(s)));
        s.transferOwnership(address(v));
        _deposit(address(v), tok, alice, 100e18);
        assertApproxEqAbs(v.totalAssets(), 50e18, 1, "100 assets in, 50 reported");
    }

    /// A-06: StrategySupplyAAVEv3 scales the aToken balance to 18 decimals but deploys/withdraws native units.
    /// With a 6-decimal asset every redeem asks AAVE for 1e12x the real amount and reverts: funds frozen.
    function test_A06_aaveSupply_lowDecimals_fundsFrozen() public {
        TokA usdc = new TokA("USDC", 6);
        (Vault v, StrategySupplyAAVEv3 s) = _aaveVault(usdc, pool);
        uint256 shA = _deposit(address(v), usdc, alice, 1000e6);
        assertEq(shA, 1000e6);
        assertEq(v.totalAssets(), 1000e18, "TVL reported 1e12x");
        uint256 shB = _deposit(address(v), usdc, bob, 1000e6);
        assertEq(shB, 0, "bob pays 1000 USDC and receives zero shares");

        vm.prank(alice);
        vm.expectRevert();
        v.redeem(shA, alice, alice);
        vm.prank(alice);
        vm.expectRevert();
        v.redeem(1, alice, alice); // even 1 share wants ~2e12 units > pool balance
        vm.prank(bob);
        vm.expectRevert();
        v.redeem(shB, bob, bob);
        assertEq(usdc.balanceOf(address(pool)), 2000e6);
        s; // silence
    }

    /// A-06b: with fees on, the decimal mismatch makes the first harvest book the whole 18-dec balance minus
    /// the 6-dec deployed amount as profit and mint a large fee.
    function test_A06b_aaveSupply_lowDecimals_phantomProfitFee() public {
        TokA usdc = new TokA("USDC", 6);
        (Vault v, ) = _aaveVault(usdc, pool);
        _feeSetup(v);
        uint256 shA = _deposit(address(v), usdc, alice, 1000e6);
        vm.prank(owner);
        v.rebalance(_harvestCmd());
        // fee receiver now owns ~10% of supply although there was zero real profit
        assertGt(v.balanceOf(feeRx) * 100, shA * 9);
    }
}
