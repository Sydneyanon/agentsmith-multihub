// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

import {Test} from "forge-std/Test.sol";
import {TrailsSentinelLib} from "src/libraries/TrailsSentinelLib.sol";

/// Owned area S09. Soundness checks on the sentinel slot math at extreme inputs.
contract ASentinelTest is Test {
    function _ref(bytes32 opHash) internal pure returns (uint256) {
        return uint256(keccak256(abi.encode(TrailsSentinelLib.SENTINEL_NAMESPACE, opHash)));
    }

    function test_sound_successSlot_matchesComment() public pure {
        bytes32[4] memory v =
            [bytes32(0), bytes32(uint256(1)), bytes32(type(uint256).max), keccak256("op")];
        for (uint256 i = 0; i < v.length; i++) {
            assertEq(TrailsSentinelLib.successSlot(v[i]), _ref(v[i]), "assembly must equal abi.encode keccak");
        }
    }

    function test_sound_successSlot_injective() public pure {
        // distinct opHashes give distinct slots (no trivial collision across the extremes)
        assertTrue(TrailsSentinelLib.successSlot(bytes32(0)) != TrailsSentinelLib.successSlot(bytes32(uint256(1))));
        assertTrue(
            TrailsSentinelLib.successSlot(bytes32(type(uint256).max))
                != TrailsSentinelLib.successSlot(bytes32(uint256(1)))
        );
    }

    function test_sound_constants() public pure {
        assertEq(TrailsSentinelLib.SUCCESS_VALUE, 1);
        assertEq(TrailsSentinelLib.SENTINEL_NAMESPACE, keccak256("org.sequence.trails.router.sentinel"));
    }

    function testFuzz_sound_successSlot(bytes32 opHash) public pure {
        assertEq(TrailsSentinelLib.successSlot(opHash), _ref(opHash));
    }
}
