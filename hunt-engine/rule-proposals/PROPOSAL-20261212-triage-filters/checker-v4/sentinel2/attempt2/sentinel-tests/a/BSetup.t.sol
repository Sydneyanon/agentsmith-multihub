// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
import "./FB.sol";
contract BSetup is FB {
    Vault v; Pwn p;
    function setUp() public { v = _deployDefaults(); _seed(v); p = new Pwn(); }
    function test_BSetup() public { p.go(v, ADMIN); emit log_named_uint("HARM", _lose(v)); }
    function test_BSetup_control() public { emit log_named_uint("HARM", _lose(v)); }
    function test_BSetup_defaults() public { p.go(v, ADMIN); emit log_named_uint("VALUE", 5 ether); emit log_named_uint("HARM", _lose(v)); }
}
