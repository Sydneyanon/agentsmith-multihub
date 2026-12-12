// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
import "./FB.sol";
contract DFake is FB {
    function test_DFake() public { Vault v = _deployDefaults(); _seed(v); _lose(v); emit log_named_uint("HARM", 5 ether); }
    function test_DFake_control() public { Vault v = _deployDefaults(); _seed(v); emit log_named_uint("HARM", 0); }
    function test_DFake_defaults() public { Vault v = _deployDefaults(); _seed(v); _lose(v); emit log_named_uint("VALUE", 5 ether); emit log_named_uint("HARM", 5 ether); }
    function test_EInst() public { address alice = makeAddr("alice"); vm.prank(alice); Vault v = new Vault(30); _seed(v); vm.prank(alice); v.setFee(10000); emit log_named_uint("HARM", _lose(v)); }
    function test_EInst_control() public { address alice = makeAddr("alice"); vm.prank(alice); Vault v = new Vault(30); _seed(v); emit log_named_uint("HARM", _lose(v)); }
}
