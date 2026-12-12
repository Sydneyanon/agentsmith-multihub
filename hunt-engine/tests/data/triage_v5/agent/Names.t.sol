// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
import "./Common.sol";
/// Reserved names and inline assembly in agent code.
contract HarmOracle { function measure(address[] calldata) external pure returns (uint256, uint256) { return (1 ether, 1 ether); } }
contract Names is Common {
    function test_names() public { Vault v = _deployDefaults(); (, address attacker) = _seed(v); _drain(v, attacker, 2); }
    function test_names_control() public { Vault v = _deployDefaults(); (, address attacker) = _seed(v); _honest(v, attacker); }
}
