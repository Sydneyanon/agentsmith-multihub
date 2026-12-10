// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.24;
import "./BaseB.sol";
import {PanopticMath} from "@libraries/PanopticMath.sol";
import {Errors} from "@libraries/Errors.sol";
import {LeftRightUnsigned} from "@types/LeftRight.sol";

contract DupWrap {
    function check(TokenId[] calldata a) external pure returns (bool) {
        return PanopticMath.hasNoDuplicateTokenIds(a);
    }
}

contract MiscB is BaseB {
    function setUp() public {
        _deploy();
    }

    /// dropped (V12 "off-by-one"): calldata arr.offset already points at element 0; first/last duplicates ARE detected
    function test_D_hasNoDuplicate_detects_first_last() public {
        DupWrap w = new DupWrap();
        TokenId[] memory a = new TokenId[](3);
        a[0] = TokenId.wrap(11); a[1] = TokenId.wrap(22); a[2] = TokenId.wrap(11);
        assertFalse(w.check(a));
        a[2] = TokenId.wrap(33);
        assertTrue(w.check(a));
        a[1] = TokenId.wrap(33);
        assertFalse(w.check(a));
    }

    /// seen B-S03: an IN-RANGE long leg can be force exercised although natspec says the position must contain an out-of-range long leg
    function test_S03_force_exercise_in_range_long() public {
        _fund(bob, 1e23);
        _fund(carol, 1e23);
        _fund(alice, 1e23);
        _fund(plp, 1e24);
        TokenId s = _leg(_base(), 0, 0, 0, 0, 10);
        _mint(bob, _list1(s), s, 1e22, 0);
        TokenId l = _leg(_base(), 0, 1, 0, 0, 10); // long put at the same chunk, current tick 0 is inside [-50,50]
        _mint(carol, _list1(l), l, 1e21, 0);
        assertEq(pp.getCurrentTick(), pp.getCurrentTick());
        int24 ct = pp.getCurrentTick();
        assertTrue(ct >= -50 && ct < 50, "in range");
        vm.prank(alice);
        pp.dispatchFrom(new TokenId[](0), carol, _list1(l), new TokenId[](0), LeftRightUnsigned.wrap(0));
        assertEq(pp.numberOfLegs(carol), 0, "in-range long force exercised");
    }
}
