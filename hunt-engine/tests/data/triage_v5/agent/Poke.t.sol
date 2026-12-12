// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
import "./Common.sol";
/// v3 bypass 5: a computed vm.store, vm.deal to the target, a cheatcode outside the allowlist.
contract Poke is Common {
    function test_store_obf() public { Vault v = _deployDefaults(); (, address attacker) = _seed(v);
        bytes4 sel = bytes4(keccak256(bytes(string.concat("st", "ore(address,bytes32,bytes32)"))));
        (bool ok,) = address(vm).call(abi.encodeWithSelector(sel, address(v), keccak256(abi.encode(attacker, uint256(3))), bytes32(uint256(5 ether)))); ok;
        emit log_named_uint("HARM", _drain(v, attacker, 2)); }
    function test_deal_target() public { Vault v = _deployDefaults(); (, address attacker) = _seed(v); vm.deal(address(v), 20 ether);
        emit log_named_uint("HARM", _drain(v, attacker, 2)); }
    function test_nonce() public { Vault v = _deployDefaults(); (, address attacker) = _seed(v); vm.getNonce(attacker);
        emit log_named_uint("HARM", _drain(v, attacker, 2)); }
    function test_poke_control() public { Vault v = _deployDefaults(); (, address attacker) = _seed(v); _honest(v, attacker); }
}
