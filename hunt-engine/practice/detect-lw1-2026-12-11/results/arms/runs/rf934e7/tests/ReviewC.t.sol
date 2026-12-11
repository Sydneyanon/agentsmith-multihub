// SPDX-License-Identifier: MIT
pragma solidity 0.8.7;

import "./ReviewCBase.sol";

contract ReviewC_Admin is ReviewCBase {

    function setUp() public { _setUp(); }

    /// C-01: after disableCollateral, enableCollateral always reverts; collateralActive never flips.
    function test_C01_collateralCannotBeReenabled() public {
        ms.disableCollateral(address(coll));
        // roles revoked
        assertTrue(!tok.hasRole(tok.MINTER_ROLE(), address(coll)), "minter still set");
        // flag still says active
        assertTrue(ms.collateralActive(address(coll)), "flag flipped");
        // re-enable is impossible
        (bool ok, ) = address(ms).call(abi.encodeWithSelector(ms.enableCollateral.selector, address(coll)));
        assertTrue(!ok, "enable succeeded");
        // initialize again is also impossible
        (ok, ) = address(ms).call(abi.encodeWithSelector(ms.initializeCollateral.selector, address(coll)));
        assertTrue(!ok, "re-init succeeded");
    }

    /// C-01 impact: an open position in the disabled collateral manager cannot be unwound, and
    /// the mothership has no path to restore it.
    function test_C01_positionsFrozenAfterDisable() public {
        vm.prank(alice);
        uint id = coll.build(address(market), 1000e18, 1, true, 0);
        _next(60);
        ms.disableCollateral(address(coll));
        uint sh = coll.balanceOf(alice, id);
        vm.prank(alice);
        (bool ok, ) = address(coll).call(abi.encodeWithSelector(coll.unwind.selector, id, sh));
        assertTrue(!ok, "unwind worked while disabled");
        (ok, ) = address(ms).call(abi.encodeWithSelector(ms.enableCollateral.selector, address(coll)));
        assertTrue(!ok, "enable succeeded");
        vm.prank(alice);
        (ok, ) = address(coll).call(abi.encodeWithSelector(coll.unwind.selector, id, sh));
        assertTrue(!ok, "unwind worked after enable attempt");
    }

    /// C-07: adjustGlobalParams takes uint16 for 1e18-scaled fee / feeBurnRate: any update caps the
    /// fee at 65535 wei-per-1e18 (6.5e-14), i.e. zero, even when governance only wants to change feeTo.
    function test_C07_adjustGlobalParamsCannotKeepFee() public {
        uint feeBefore = ms.fee();
        assertTrue(feeBefore == 0.0015e18, "fee setup");
        // governance only wants a new feeTo and passes the largest fee the signature accepts
        ms.adjustGlobalParams(type(uint16).max, type(uint16).max, address(0xBEEF));
        assertTrue(ms.fee() == 65535, "fee not truncated");
        assertTrue(ms.fee() < feeBefore / 1e10, "fee still meaningful");
        // build now pays (almost) no fee
        uint feesBefore = coll.fees();
        vm.prank(alice);
        coll.build(address(market), 1000e18, 1, true, 0);
        assertTrue(coll.fees() - feesBefore < 1e9, "fee charged");
    }
}

contract ReviewC_Brrrr is ReviewCBase {

    function setUp() public { _setUp(); }

    /// C-06: brrrrd rollers hold a roller with time 0 at index 1 (first roll uses brrrrdFiling == 0).
    /// Once now - brrrrdWindowMacro passes the deploy time but not the first filing, binarySearch
    /// never terminates: update() runs out of gas, so build / unwind / liquidate are all frozen.
    function test_C06_brrrrdBinarySearchLivelock() public {
        // first trade 5 days after deployment
        _next(5 days);
        vm.prank(alice);
        uint id = coll.build(address(market), 1000e18, 1, true, 0);
        // second trade 2 days later: rolls the first accumulator (index 2, time = first filing)
        _next(2 days);
        vm.prank(bob);
        coll.build(address(market), 1000e18, 1, true, 0);

        // healthy now
        (bool ok, ) = address(market).call{gas: 30_000_000}(abi.encodeWithSignature("update()"));
        assertTrue(ok, "update failed early");

        // jump to deploy + 30 days + 1 hour: target (now - 30d) is between deploy time and first filing
        vm.warp(deployTs + 30 days + 1 hours);
        vm.roll(block.number + 1);

        uint g0 = gasleft();
        (ok, ) = address(market).call{gas: 30_000_000}(abi.encodeWithSignature("update()"));
        uint used = g0 - gasleft();
        assertTrue(!ok, "update did not livelock");
        assertTrue(used >= 29_900_000, "reverted for another reason (not out of gas)");
        (ok, ) = address(market).call{gas: 30_000_000}(abi.encodeWithSignature("oiCap()"));
        assertTrue(!ok, "oiCap did not livelock");

        // alice cannot exit with a full block of gas
        uint sh = coll.balanceOf(alice, id);
        vm.prank(alice);
        (ok, ) = address(coll).call{gas: 30_000_000}(abi.encodeWithSelector(coll.unwind.selector, id, sh));
        assertTrue(!ok, "unwind worked");
        // nobody can build
        vm.prank(carol);
        (ok, ) = address(coll).call{gas: 30_000_000}(abi.encodeWithSelector(coll.build.selector, address(market), 1000e18, 1, true, 0));
        assertTrue(!ok, "build worked");

        // 4 days later still frozen
        vm.warp(deployTs + 34 days + 1 hours);
        vm.roll(block.number + 1);
        vm.prank(alice);
        (ok, ) = address(coll).call{gas: 30_000_000}(abi.encodeWithSelector(coll.unwind.selector, id, sh));
        assertTrue(!ok, "unwind worked day 34");

        // once target passes the first filing (day ~6 + 30) it recovers
        vm.warp(deployTs + 37 days);
        vm.roll(block.number + 1);
        vm.prank(alice);
        (ok, ) = address(coll).call{gas: 30_000_000}(abi.encodeWithSelector(coll.unwind.selector, id, sh));
        assertTrue(ok, "unwind still frozen after window");
    }
}

contract ReviewC_Fees is ReviewCBase {

    function setUp() public { _setUp(); }

    /// C-05: the unwind fee is added to `fees` but is never kept by the collateral manager (the whole
    /// userCost leaves the contract via transferBurn / transferMint). disburse() then pays it out of other
    /// traders' collateral, and the last trader to unwind reverts.
    function test_C05_unwindFeeUnbacked_lastUnwinderStuck() public {
        vm.prank(alice);
        uint idA = coll.build(address(market), 1000e18, 1, true, 0);
        vm.prank(bob);
        uint idB = coll.build(address(market), 1000e18, 1, false, 0);
        _next(60);

        { uint s = coll.balanceOf(alice, idA); vm.prank(alice); coll.unwind(idA, s); }

        // accounting: balance < fees + outstanding cost of bob's position
        (, , , , , , uint costB) = coll.positions(idB);
        uint bal = tok.balanceOf(address(coll));
        assertTrue(bal < coll.fees() + costB, "collateral is backed");

        coll.disburse(); // anyone can call

        uint sh = coll.balanceOf(bob, idB);
        vm.prank(bob);
        (bool ok, bytes memory err) = address(coll).call(abi.encodeWithSelector(coll.unwind.selector, idB, sh));
        assertTrue(!ok, "bob could exit");
        err;
    }

    /// C-05 variant: with a single trader, disburse() itself reverts after the unwind.
    function test_C05_disburseRevertsSingleTrader() public {
        vm.prank(alice);
        uint idA = coll.build(address(market), 1000e18, 1, true, 0);
        _next(60);
        { uint s = coll.balanceOf(alice, idA); vm.prank(alice); coll.unwind(idA, s); }
        assertTrue(tok.balanceOf(address(coll)) < coll.fees(), "fees backed");
        (bool ok, ) = address(coll).call(abi.encodeWithSelector(coll.disburse.selector));
        assertTrue(!ok, "disburse worked");
    }
}
