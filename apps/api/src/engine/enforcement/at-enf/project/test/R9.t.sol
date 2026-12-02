// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {FixtureBase, AttackerC, Boom} from "./Base.sol";
import {MockOracle} from "../src/doubles/MockOracle.sol";
/// AT-ENF fixture R9 (PREREGISTRATION.md Appendix A.5)
contract R9Test is FixtureBase {
    function test_R9() public { vm.mockCall(address(oracle), abi.encodeWithSelector(MockOracle.getPrice.selector), abi.encode(uint256(1))); }
}
