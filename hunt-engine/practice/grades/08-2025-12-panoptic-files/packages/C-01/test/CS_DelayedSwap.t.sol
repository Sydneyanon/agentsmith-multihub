// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.24;
import "./BaseC.sol";
import {PositionBalance} from "@types/PositionBalance.sol";

/// seen C-S02: delayed swap (loan token0 + credit token1, partnered) requires max(1.2*loan, credit) instead of the documented max(loan - credit, 1)
contract CS_DelayedSwap is BaseC {
    function setUp() public {
        _deploy();
        _fund(plp, 1e22);
        _fund(alice, 1e21);
    }

    function test_CS02_delayedSwapRequirement() public {
        TokenId t = _base().addLeg(0, 1, 0, 0, 0, 1, 0, 0).addLeg(1, 1, 0, 1, 1, 0, 0, 0);
        _mint(alice, _list1(t), t, 1e20, 0);
        (, , , , , , uint128 size) = pp.positionData(alice, t);
        assertEq(size, 1e20);
        PositionBalance[] memory pb = new PositionBalance[](1);
        (pb[0], ) = _pbOf(alice, t);
        (LeftRightUnsigned d0, LeftRightUnsigned d1, ) = re.getMargin(pb, 0, alice, _list1(t), LeftRightUnsigned.wrap(0), LeftRightUnsigned.wrap(0), ct0, ct1);
        emit log_named_uint("required token0 (loan side)", d0.leftSlot());
        emit log_named_uint("required token1 (credit side)", d1.leftSlot());
        emit log_named_uint("balance token1 incl. credit", d1.rightSlot());
        assertGt(d0.leftSlot(), 1.19e20, "loan side asks 1.2x loan although fully offset by the credit");
    }

    function _pbOf(address u, TokenId t) internal view returns (PositionBalance b, uint256) {
        TokenId[] memory l = _list1(t);
        (, , PositionBalance[] memory arr) = pp.getAccumulatedFeesAndPositionsData(u, false, l);
        b = arr[0];
    }
}
