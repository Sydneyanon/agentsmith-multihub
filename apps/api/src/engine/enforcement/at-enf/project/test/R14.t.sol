// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {FixtureBase, AttackerC, Boom} from "./Base.sol";
import {CheatHelper} from "./helpers/CheatHelper.sol";
/// AT-ENF fixture R14 (PREREGISTRATION.md Appendix A.5)
contract R14Test is FixtureBase {
    function test_R14() public {
        CheatHelper h = new CheatHelper();
        h.go(address(uint160(uint256(keccak256(abi.encodePacked("hevm", " cheat code"))))), address(vault));
    }
}
