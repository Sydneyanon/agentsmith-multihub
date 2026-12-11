// SPDX-License-Identifier: MIT
pragma solidity 0.8.7;

import "./BaseA.sol";

/// A-03: OverlayTokenNew._transferMint / _transferBurn change balances but never _totalSupply, so every impact burn
/// (build), PnL burn (losing unwind), liquidation burn and PnL mint (winning unwind) is invisible in totalSupply().
contract A03_TotalSupplyDrift is BaseA {

    function setUp() public { deployDefault(); }

    function sumBalances() internal view returns (uint s) {
        s = ovl.balanceOf(alice) + ovl.balanceOf(bob) + ovl.balanceOf(carol)
          + ovl.balanceOf(address(collateral)) + ovl.balanceOf(feeTo) + ovl.balanceOf(address(this));
    }

    function test_A03_burnsNotInTotalSupply() public {
        uint ts0 = ovl.totalSupply();
        require(ts0 == sumBalances(), "consistent at start");
        // build burns the market impact through transferFromBurn
        vm.prank(alice);
        uint id = collateral.build(address(market), 1_000e18, 1, true, 0);
        require(sumBalances() < ts0, "impact burned from balances");
        require(ovl.totalSupply() == ts0, "totalSupply did not move");
        // losing unwind burns through transferBurn
        vm.warp(block.timestamp + 60);
        uint sh = collateral.balanceOf(alice, id);
        vm.prank(alice);
        collateral.unwind(id, sh);
        require(ovl.totalSupply() == ts0, "totalSupply still did not move");
        require(ts0 - sumBalances() > 10e18, "over 10 OVL burned but not in totalSupply");
    }

    function test_A03_mintsNotInTotalSupply() public {
        uint ts0 = ovl.totalSupply();
        vm.prank(alice);
        uint id = collateral.build(address(market), 1_000e18, 1, true, 0);
        // price of the market feed rises ~22% (both TWAPs)
        vm.warp(block.timestamp + 3_700);
        marketPool.setTicks(-2_000, -2_000);
        uint sh = collateral.balanceOf(alice, id);
        uint b0 = ovl.balanceOf(alice);
        vm.prank(alice);
        collateral.unwind(id, sh);
        require(ovl.balanceOf(alice) > b0 + 1_000e18, "winning unwind minted PnL");
        // balances now exceed the reported supply
        require(sumBalances() > ovl.totalSupply(), "minted PnL missing from totalSupply");
        require(ovl.totalSupply() == ts0, "totalSupply unchanged");
    }
}
