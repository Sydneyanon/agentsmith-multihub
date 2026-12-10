// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.24;

import "./BaseA.sol";
import {RiskParameters} from "@types/RiskParameters.sol";

/// Test attempts for seen-low items (not claims).
contract AS_Seen is BaseA {
    function setUp() public {
        _deploy();
        _depositBoth(lp, 1_000 ether);
        _depositBoth(bob, 100 ether);
        _depositBoth(carol, 100 ether);
    }

    /// A-S01: credited shares for a long are added at the open price (rounded up) and removed at the close
    /// price (rounded down). When the share price rose in between, shares stay in s_creditedShares forever
    /// with nobody able to redeem them.
    function test_AS01_orphanCreditedShares() public {
        TokenId pBob = _leg(_newId(), 0, 0, 0, 200, 2, 0);
        TokenId pCarol = _leg(_newId(), 0, 1, 0, 200, 2, 0);
        _mint(bob, pBob, 10 ether, _one(pBob), 0);
        _mint(carol, pCarol, 5 ether, _one(pCarol), 0);
        (, , uint256 creditedOpen, ) = ct0.getPoolData();
        for (uint256 i = 0; i < 60; ++i) {
            vm.warp(block.timestamp + 1 days);
            ct0.accrueInterest();
        }
        _burn(carol, pCarol, new TokenId[](0));
        _burn(bob, pBob, new TokenId[](0));
        (, , uint256 creditedAfter, ) = ct0.getPoolData();
        console2.log("credited shares at open        ", creditedOpen);
        console2.log("credited shares after all close", creditedAfter);
        console2.log("value locked (assets)          ", ct0.convertToAssets(creditedAfter));
        assertGt(creditedAfter, 0);
    }

    /// A-S02: short open rounds notional UP and close rounds DOWN, so s_assetsInAMM keeps a few wei after
    /// every open/close cycle; interest keeps accruing on it with no payer.
    function test_AS02_assetsInAMMDrift() public {
        TokenId p = _leg(_newId(), 0, 0, 0, 200, 2, 0);
        for (uint256 i = 0; i < 5; ++i) {
            _mint(bob, p, uint128(10 ether + i * 7), _one(p), 0);
            _burn(bob, p, new TokenId[](0));
        }
        (, uint256 inAMM, , ) = ct0.getPoolData();
        console2.log("s_assetsInAMM after 5 open/close cycles, no positions:", inAMM);
        assertEq(pp.numberOfLegs(bob), 0);
        assertGt(inAMM, 0);
    }

    /// A-S03: CommissionPaid event reports the protocol amount in the builder field too.
    /// (Behaviour visible in A-02's trace; here only check the split constants that feed the event.)
    function test_AS03_splitConstants() public view {
        (RiskParameters rp, ) = pp.getRiskParameters(0);
        assertEq(rp.protocolSplit(), 6_500);
        assertEq(rp.builderSplit(), 2_500);
        assertEq(rp.premiumFee(), 0);
    }
}
