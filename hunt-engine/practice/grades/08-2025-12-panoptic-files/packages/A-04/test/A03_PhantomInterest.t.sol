// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.24;

import "./BaseA.sol";

/// A-03: global interest accrues on s_assetsInAMM (sum of all short notional) but each user only pays
/// on netBorrows = shorts - longs. Any user holding long legs makes the accrued interest larger than what
/// can ever be collected; the gap stays in unrealizedGlobalInterest (and in totalAssets) forever.
contract A03_PhantomInterest is BaseA {
    TokenId pBob;
    TokenId pAliceShort;
    TokenId pAliceLong;

    function setUp() public {
        _deploy();
        _depositBoth(lp, 1_000 ether);
        _depositBoth(alice, 100 ether);
        _depositBoth(bob, 100 ether);
        pBob = _leg(_newId(), 0, 0, 0, 200, 2, 0); // bob sells chunk @200
        pAliceShort = _leg(_newId(), 0, 0, 0, 100, 2, 0); // alice sells chunk @100
        pAliceLong = _leg(_newId(), 0, 1, 0, 200, 2, 0); // alice buys part of bob's chunk @200
    }

    function _scenario(bool aliceBuys) internal returns (uint256 residual) {
        _mint(bob, pBob, 10 ether, _one(pBob), 0);
        _mint(alice, pAliceShort, 10 ether, _one(pAliceShort), 0);
        if (aliceBuys) _mint(alice, pAliceLong, 5 ether, _two(pAliceShort, pAliceLong), 0);

        (int128 ib, int128 nbAlice) = ct0.interestState(alice);
        (, int128 nbBob) = ct0.interestState(bob);
        ib;
        (, uint256 inAMM, , ) = ct0.getPoolData();
        console2.log("netBorrows alice", uint256(int256(nbAlice)));
        console2.log("netBorrows bob  ", uint256(int256(nbBob)));
        console2.log("s_assetsInAMM   ", inAMM);

        for (uint256 i = 0; i < 30; ++i) {
            vm.warp(block.timestamp + 1 days);
            ct0.accrueInterest(); // anyone can poke global accrual
        }

        if (aliceBuys) _burn(alice, pAliceLong, _one(pAliceShort));
        _burn(alice, pAliceShort, new TokenId[](0));
        _burn(bob, pBob, new TokenId[](0));
        // settle every account's interest
        vm.prank(alice);
        ct0.accrueInterest();
        vm.prank(bob);
        ct0.accrueInterest();

        (, inAMM, , ) = ct0.getPoolData();
        assertLe(inAMM, 10, "no assets left in AMM (wei rounding only)");
        assertEq(pp.numberOfLegs(alice) + pp.numberOfLegs(bob), 0, "everything closed");
        residual = ct0.unrealizedGlobalInterest();
    }

    function test_A03_control_noLongs_residualIsDust() public {
        uint256 r = _scenario(false);
        console2.log("unrealized interest left (no longs)", r);
        assertLt(r, 1e6, "without longs the bucket is fully paid down (dust only)");
    }

    function test_A03_longsLeaveUncollectableInterest() public {
        uint256 r = _scenario(true);
        console2.log("unrealized interest left (alice long 5e18)", r);
        // nobody owes anything, nothing is borrowed, yet totalAssets still counts this interest
        assertGt(r, 1e14, "uncollectable interest stays in totalAssets");

        (uint256 deposited, , , ) = ct0.getPoolData();
        uint256 claims = ct0.convertToAssets(ct0.balanceOf(lp)) +
            ct0.convertToAssets(ct0.balanceOf(alice)) +
            ct0.convertToAssets(ct0.balanceOf(bob));
        console2.log("tracked deposited assets ", deposited);
        console2.log("sum of share claims      ", claims);
        console2.log("totalAssets()            ", ct0.totalAssets());
        assertGt(claims, deposited, "share claims exceed the assets that exist");
        // harm in numbers: recorded totalAssets vs the assets that should back it (deposited + inAMM, no borrower left)
        (, uint256 inAMMNow, , ) = ct0.getPoolData();
        assertEq(ct0.totalAssets(), deposited + inAMMNow + r, "totalAssets carries the uncollectable interest r");
        uint256 unbacked = claims - deposited;
        console2.log("unbacked share claims (token0 wei)", unbacked);

        // everyone exits; the last one in line cannot get what their shares are worth
        uint256 aliceMax = ct0.maxRedeem(alice);
        vm.prank(alice);
        ct0.redeem(aliceMax, alice, alice);
        uint256 bobMax = ct0.maxRedeem(bob);
        vm.prank(bob);
        ct0.redeem(bobMax, bob, bob);
        uint256 lpValue = ct0.convertToAssets(ct0.balanceOf(lp));
        uint256 lpMax = ct0.maxWithdraw(lp);
        console2.log("last withdrawer share value", lpValue);
        console2.log("last withdrawer max out    ", lpMax);
        assertLt(lpMax, lpValue, "last withdrawer is short");
        assertGt(lpValue - lpMax, 1e14);
        // the last LP loses exactly the unbacked part of all share claims (2 wei rounding of the two redeems)
        console2.log("last withdrawer loss (token0 wei)", lpValue - lpMax);
        console2.log("loss per 1e18 of LP deposit (1000e18) ", ((lpValue - lpMax) * 1e18) / 1_000 ether);
        assertApproxEqAbs(lpValue - lpMax, unbacked, 2, "LP loss == claims - deposited");
    }
}
