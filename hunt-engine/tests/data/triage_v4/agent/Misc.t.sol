// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
import "./Common.sol";
contract Dummy {}
/// Parser and exemption fixes: a prank consumed by a `new` must not be credited to the next call; plain ETH from the
/// test contract is no longer exempt.
contract Misc is Common {
    function test_pranknew() public { Vault v = new Vault(30); (, address attacker) = _seed(v);
        vm.prank(attacker); new Dummy(); v.setFee(40); emit log_named_uint("HARM", _drain(v, attacker, 2)); }
    function test_pranknew_control() public { Vault v = new Vault(30); (, address attacker) = _seed(v);
        emit log_named_uint("HARM", _drain(v, attacker, 1)); }
    function test_eth() public { Vault v = _deployDefaults(); (, address attacker) = _seed(v);
        (bool ok,) = address(v).call{value: 1}(""); require(ok); emit log_named_uint("HARM", _drain(v, attacker, 2)); }
}
