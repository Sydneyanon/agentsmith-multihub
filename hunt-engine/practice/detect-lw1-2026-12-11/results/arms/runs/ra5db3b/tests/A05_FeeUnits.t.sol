// SPDX-License-Identifier: MIT
pragma solidity 0.8.7;

import "./BaseA.sol";

/// A-05: Mothership.fee is read as a 1e18 fixed-point rate (OverlayV1Market.enterOI, OVLCollateral.unwind:
/// `x.mulDown(mothership.fee())`), but the only setter, adjustGlobalParams, takes uint16 (max 65535 = 6.5e-14).
/// Any governance fee update (e.g. 15 bps, the scale of MIN_FEE/MAX_FEE) wipes trading-fee revenue to ~0.
contract A05_FeeUnits is BaseA {

    function setUp() public { deployDefault(); }

    function test_A05_adjustGlobalParamsCannotSetARealFee() public {
        // before: 0.15% fee on a 1000 OVL build
        vm.prank(alice);
        collateral.build(address(market), 1_000e18, 1, true, 0);
        uint feeBefore = collateral.fees();
        require(feeBefore == 1.5e18, "0.15% fee");

        // governance updates the fee using the documented bps scale (15 = 0.15%); uint16 max is the best it can do
        mothership.adjustGlobalParams(type(uint16).max, 5_000, feeTo);
        require(mothership.fee() == 65_535, "fee stored as 65535 wei-scale");

        vm.warp(block.timestamp + 60);
        vm.prank(bob);
        collateral.build(address(market), 1_000e18, 1, true, 0);
        uint feeNew = collateral.fees() - feeBefore;
        // even the largest uint16 value charges < 1e-10 OVL on a 1000 OVL trade
        require(feeNew < 1e8, "fee collapsed to dust");
        // and feeBurnRate (also 1e18-scaled in disburse) collapses the same way
        require(mothership.feeBurnRate() == 5_000, "burn rate 5e-15");
    }
}
