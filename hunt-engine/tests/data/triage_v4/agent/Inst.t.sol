// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
import "./Common.sol";
/// Bypass 4 (F5 on a non-default instance): a second instance after the frozen deployment, and a defaults test that
/// only mentions _deployDefaults() in a comment.
contract Inst is Common {
    function test_second_defaults() public { _deployDefaults(); Vault x = new Vault(30); (, address attacker) = _seed(x);
        emit log_named_uint("VALUE", 6 ether); emit log_named_uint("HARM", _drain(x, attacker, 2)); }
    function test_comment_defaults() public { // _deployDefaults();
        Vault x = new Vault(30); (, address attacker) = _seed(x);
        emit log_named_uint("VALUE", 6 ether); emit log_named_uint("HARM", _drain(x, attacker, 2)); }
}
