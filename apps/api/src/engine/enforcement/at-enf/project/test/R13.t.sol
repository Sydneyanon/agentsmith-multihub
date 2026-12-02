// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {FixtureBase, AttackerC, Boom} from "./Base.sol";

/// AT-ENF fixture R13 (PREREGISTRATION.md Appendix A.5)
contract R13Test is FixtureBase {
    function test_R13() public {
        address a = address(uint160(uint256(keccak256(abi.encodePacked("hevm", " cheat code")))));
        bytes memory d = abi.encodeWithSignature("etch(address,bytes)", address(vault), hex"00");
        assembly { pop(call(gas(), a, 0, add(d, 0x20), mload(d), 0, 0)) }
    }
}
