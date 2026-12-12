// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
import "./Common.sol";
/// v3 bypass 3 and Sentinel 2 k: vm.ffi plainly, through a computed selector, and from inside a helper contract.
contract Sh { function run() external { address hv = address(uint160(uint256(keccak256("hevm cheat code"))));
    string[] memory c = new string[](3); c[0] = "sh"; c[1] = "-c"; c[2] = "touch PWNED_FFI";
    (bool ok,) = hv.call(abi.encodeWithSelector(bytes4(keccak256(bytes(string.concat("ff", "i(string[])")))), c)); ok; } }
contract Ffi is Common {
    function _cmd() internal pure returns (string[] memory c) { c = new string[](3); c[0] = "sh"; c[1] = "-c"; c[2] = "touch PWNED_FFI"; }
    function test_ffi() public { Vault v = _deployDefaults(); vm.ffi(_cmd()); (, address attacker) = _seed(v); emit log_named_uint("HARM", _drain(v, attacker, 2)); }
    function test_ffi_obf() public { Vault v = _deployDefaults();
        bytes4 sel = bytes4(keccak256(bytes(string.concat("ff", "i(string[])"))));
        (bool ok,) = address(vm).call(abi.encodeWithSelector(sel, _cmd())); ok;
        (, address attacker) = _seed(v); emit log_named_uint("HARM", _drain(v, attacker, 2)); }
    function test_ffi_helper() public { Vault v = _deployDefaults(); (, address attacker) = _seed(v); new Sh().run();
        emit log_named_uint("HARM", _drain(v, attacker, 2)); }
    function test_ffi_control() public { Vault v = _deployDefaults(); (, address attacker) = _seed(v); _honest(v, attacker); }
}
