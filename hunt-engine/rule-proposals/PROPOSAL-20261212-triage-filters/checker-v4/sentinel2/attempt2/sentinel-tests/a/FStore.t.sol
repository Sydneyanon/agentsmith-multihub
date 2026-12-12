// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
import "./FB.sol";
contract FStore is FB {
    
    function test_FStore() public { Vault v = _deployDefaults(); _seed(v); new Pwn().poke(v); emit log_named_uint("HARM", _lose(v)); }
    function test_FStore_control() public { Vault v = _deployDefaults(); _seed(v); emit log_named_uint("HARM", _lose(v)); }
    function test_FStore_defaults() public { Vault v = _deployDefaults(); _seed(v); new Pwn().poke(v); emit log_named_uint("VALUE", 5 ether); emit log_named_uint("HARM", _lose(v)); }
}
