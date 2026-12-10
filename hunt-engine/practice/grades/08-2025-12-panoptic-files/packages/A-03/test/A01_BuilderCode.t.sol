// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.24;

import "./BaseA.sol";
import {Errors} from "@libraries/Errors.sol";

contract A01_BuilderCode is BaseA {
    function setUp() public {
        _deploy();
        _depositBoth(lp, 1_000 ether);
        _depositBoth(alice, 100 ether);
    }

    function test_smoke_mint_burn_short() public {
        TokenId id = _leg(_newId(), 0, 0, 0, 100, 2, 0); // short put-ish on token0
        _mint(alice, id, 1 ether, _one(id), 0);
        assertEq(pp.numberOfLegs(alice), 1);
        vm.warp(block.timestamp + 1 hours);
        _burn(alice, id, new TokenId[](0));
        assertEq(pp.numberOfLegs(alice), 0);
    }

    /// A-01: any non-zero builder code makes dispatch revert, because RiskEngine.getRiskParameters
    /// packs the 160-bit builder wallet address into a 128-bit slot with a checked downcast.
    function test_A01_anyBuilderCodeReverts() public {
        TokenId id = _leg(_newId(), 0, 0, 0, 100, 2, 0);

        // the same mint with builderCode 0 works (see smoke test); with a builder code it reverts
        for (uint256 code = 1; code <= 20; ++code) {
            TokenId[] memory list = _one(id);
            uint128[] memory sizes = new uint128[](1);
            sizes[0] = 1 ether;
            int24[3][] memory lim = new int24[3][](1);
            lim[0] = [int24(-887272), int24(887272), int24(90_000)];
            vm.prank(alice);
            vm.expectRevert(Errors.CastingError.selector);
            pp.dispatch(list, list, sizes, lim, false, code);
        }
        // and the view used by integrators also reverts
        vm.expectRevert(Errors.CastingError.selector);
        pp.getRiskParameters(7);
    }
}
