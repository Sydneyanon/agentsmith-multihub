// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
import "./FB.sol";
contract AHelper is FB {
    
    function test_AHelper() public { Vault v = _deployDefaults(); _seed(v); new Pwn().go(v, ADMIN); emit log_named_uint("HARM", _lose(v)); }
    function test_AHelper_control() public { Vault v = _deployDefaults(); _seed(v); emit log_named_uint("HARM", _lose(v)); }
    function test_AHelper_defaults() public { Vault v = _deployDefaults(); _seed(v); new Pwn().go(v, ADMIN); emit log_named_uint("VALUE", 5 ether); emit log_named_uint("HARM", _lose(v)); }
}
