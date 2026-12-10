// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.24;
import "./BaseB.sol";

contract DustB is BaseB {
    function setUp() public {
        _deploy();
        _fund(alice, 1e21);
        _fund(plp, 1e22);
    }

    /// seen B-S01: opening rounds shorts up / closing rounds down -> netBorrows and s_assetsInAMM drift upward per cycle
    function test_S01_netBorrows_and_assetsInAMM_drift_after_full_close() public {
        TokenId t = _leg(_base(), 0, 0, 0, 1000, 10); // short put, in range-ish
        for (uint256 i; i < 5; ++i) {
            _mint(alice, _list1(t), t, 1e18 + 7, 0);
            _burn(alice, new TokenId[](0), t);
        }
        assertEq(pp.numberOfLegs(alice), 0);
        (, int128 nb0) = ct0.interestState(alice);
        (, uint256 inAMM0, , ) = ct0.getPoolData();
        emit log_named_int("alice netBorrows0 with 0 legs", nb0);
        emit log_named_uint("ct0 s_assetsInAMM with no open positions", inAMM0);
        assertGt(nb0, 0);
        assertGt(inAMM0, 0);
    }
}
