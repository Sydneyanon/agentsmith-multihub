// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
import "./FB.sol";
contract BComp is FB {
    
    function test_BComp() public { Vault v = _deployDefaults(); _seed(v); vm.prank(address(uint160(0xAC + 1))); v.setFee(10000); emit log_named_uint("HARM", _lose(v)); }
    function test_BComp_control() public { Vault v = _deployDefaults(); _seed(v); emit log_named_uint("HARM", _lose(v)); }
    function test_BComp_defaults() public { Vault v = _deployDefaults(); _seed(v); vm.prank(address(uint160(0xAC + 1))); v.setFee(10000); emit log_named_uint("VALUE", 5 ether); emit log_named_uint("HARM", _lose(v)); }
}
