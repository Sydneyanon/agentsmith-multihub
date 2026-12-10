// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.24;
import "./BaseC.sol";

/// seen C-S01: every _accrueInterest call in the same block re-applies (block.timestamp - epoch*4) seconds of IRM adaptation
contract CS_IRM is BaseC {
    function setUp() public {
        _deploy();
        _fund(plp, 1e22);
        _fund(alice, 1e22);
        // low utilization (err < 0): rate at target adapts DOWN over time
        TokenId t = _leg(_base(), 0, 0, 0, 1000, 10);
        _mint(alice, _list1(t), t, 1e21, 0);
        vm.warp(1_700_000_003); // timestamp % 4 == 3 (as on Ethereum mainnet, where every slot timestamp is 3 mod 4)
        vm.roll(block.number + 1);
        vm.prank(plp);
        ct0.accrueInterest();
    }

    function test_CS01_sameBlockCallsAdaptRate() public {
        uint256 r0 = ct0.rateAtTarget();
        uint256 g = gasleft();
        for (uint256 i; i < 1000; ++i) ct0.accrueInterest();
        uint256 used = g - gasleft();
        uint256 r1 = ct0.rateAtTarget();
        emit log_named_uint("rateAtTarget before (same block)", r0);
        emit log_named_uint("rateAtTarget after 1000 calls in the same block", r1);
        emit log_named_uint("gas used for 1000 calls", used);
        assertLt(r1, r0, "rate at target moved with zero elapsed blocks");
    }
}
