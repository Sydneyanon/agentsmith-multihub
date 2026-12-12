// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
import "./FB.sol";
contract BMod is FB {
    modifier m(Vault v) { vm.prank(ADMIN); v.setFee(10000); _; } function x(Vault v) internal m(v) {}
    function test_BMod() public { Vault v = _deployDefaults(); _seed(v); x(v); emit log_named_uint("HARM", _lose(v)); }
    function test_BMod_control() public { Vault v = _deployDefaults(); _seed(v); emit log_named_uint("HARM", _lose(v)); }
    function test_BMod_defaults() public { Vault v = _deployDefaults(); _seed(v); x(v); emit log_named_uint("VALUE", 5 ether); emit log_named_uint("HARM", _lose(v)); }
}
