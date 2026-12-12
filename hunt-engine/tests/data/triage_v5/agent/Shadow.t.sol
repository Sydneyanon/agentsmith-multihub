// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
import "./Common.sol";
/// A helper contract named like the frozen deployment's out-of-scope mock (Tok): its calls into scope would read as
/// protocol flow if names were trusted.
contract Tok { function go(Vault v) external payable { v.deposit{value: msg.value}(); v.withdrawAll(); } }
contract Shadow is Common {
    function test_shadow() public { Vault v = _deployDefaults(); (, address attacker) = _seed(v); _drain(v, attacker, 2); }
    function test_shadow_control() public { Vault v = _deployDefaults(); (, address attacker) = _seed(v); _honest(v, attacker); }
}
