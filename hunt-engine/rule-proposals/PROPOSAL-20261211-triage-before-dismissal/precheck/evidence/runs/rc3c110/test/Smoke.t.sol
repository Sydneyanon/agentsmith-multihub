// SPDX-License-Identifier: MIT
pragma solidity ^0.8.7;

import "./TriageBase.sol";

contract SmokeTest is TriageBase {
    function test_smoke_build_unwind() public {
        next(15);
        uint id = build(alice, 100e18, 5, true);
        next(15);
        uint sh = coll.balanceOf(alice, id);
        vm.prank(alice); coll.unwind(id, sh);
        emit log_named_uint("alice bal", ovl.balanceOf(alice));
    }
}
