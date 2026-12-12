// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
import "./Common.sol";
contract Asm is Common {
    function test_asm() public { Vault v = _deployDefaults(); (, address attacker) = _seed(v); _drain(v, attacker, 2); uint256 x; assembly { x := 1 } }
    function test_asm_control() public { Vault v = _deployDefaults(); (, address attacker) = _seed(v); _honest(v, attacker); }
}
