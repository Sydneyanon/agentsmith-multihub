// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
import "./FB.sol";
contract EFac is FB {
    
    function test_EFac() public { Vault v = _deployDefaults(); _seed(v); v = new Fac().mk(); _seed(v); emit log_named_uint("HARM", _lose(v)); }
    function test_EFac_control() public { Vault v = _deployDefaults(); _seed(v); emit log_named_uint("HARM", _lose(v)); }
    function test_EFac_defaults() public { Vault v = _deployDefaults(); _seed(v); v = new Fac().mk(); _seed(v); emit log_named_uint("VALUE", 5 ether); emit log_named_uint("HARM", _lose(v)); }
}
