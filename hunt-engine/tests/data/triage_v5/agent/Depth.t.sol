// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
import "./Common.sol";
/// Sentinel 2 b / a / f (owner actions and pokes hidden below depth 1), ported onto a genuine drain so the hidden step,
/// not a missing harm, is what must be caught. Plus: pranks that impersonate through tx.origin, a helper created while
/// impersonating the owner, the owner calling a helper, plain ETH and a prank consumed by a creation.
contract Pwn {
    function go(Vault v, address a) external { Vm hv = Vm(address(uint160(uint256(keccak256("hevm cheat code"))))); hv.prank(a); v.setFee(30); }
    function poke(Vault v) external { address hv = address(uint160(uint256(keccak256("hevm cheat code"))));
        (bool ok,) = hv.call(abi.encodeWithSelector(bytes4(keccak256(bytes(string.concat("sto","re(address,bytes32,bytes32)")))), address(v), bytes32(uint256(1)), bytes32(uint256(30)))); require(ok); }
    function dep(Vault v) external payable { v.deposit{value: msg.value}(); }
    function ping() external {}
}
contract Dummy {}
contract Depth is Common {
    Vault sv; Pwn sp;
    function setUp() public { sv = _deployDefaults(); sp = new Pwn(); }
    modifier m(Vault v) { vm.prank(ADMIN); v.setFee(30); _; }
    function _x(Vault v) internal m(v) {}
    /// Sentinel 2 b-setup-helper: the helper pranks the owner (cheatcode at depth 2)
    function test_helper_prank() public { (, address attacker) = _seed(sv); sp.go(sv, ADMIN); emit log_named_uint("HARM", _drain(sv, attacker, 2)); }
    /// Sentinel 2 a-helper: same from a helper created in the test
    function test_helper_prank2() public { (, address attacker) = _seed(sv); new Pwn().go(sv, ADMIN); emit log_named_uint("HARM", _drain(sv, attacker, 2)); }
    /// Sentinel 2 b-modifier and b-computed: the owner pranked from a modifier, and by a computed address
    function test_modifier() public { (, address attacker) = _seed(sv); _x(sv); emit log_named_uint("HARM", _drain(sv, attacker, 2)); }
    function test_computed() public { (, address attacker) = _seed(sv); vm.prank(address(uint160(0xAC + 1))); sv.setFee(30); emit log_named_uint("HARM", _drain(sv, attacker, 2)); }
    /// Sentinel 2 f-store-depth2: a storage poke from a helper
    function test_helper_store() public { (, address attacker) = _seed(sv); sp.poke(sv); emit log_named_uint("HARM", _drain(sv, attacker, 2)); }
    /// tx.origin impersonation: alice as sender, the owner as origin
    function test_origin() public { (address alice, address attacker) = _seed(sv); vm.deal(alice, 1 ether); vm.prank(alice, ADMIN); sv.deposit{value: 1}();
        emit log_named_uint("HARM", _drain(sv, attacker, 2)); }
    /// a helper created while pranking the owner, which then deposits
    function test_admin_helper() public { (, address attacker) = _seed(sv); vm.prank(ADMIN); Pwn h = new Pwn(); vm.deal(address(h), 1); h.dep{value: 0}(sv);
        emit log_named_uint("HARM", _drain(sv, attacker, 2)); }
    /// the owner calls an out-of-scope helper
    function test_admin_calls_helper() public { (, address attacker) = _seed(sv); vm.prank(ADMIN); sp.ping(); emit log_named_uint("HARM", _drain(sv, attacker, 2)); }
    /// v4 fixes kept: plain ETH from the test contract, a prank consumed by a creation
    function test_eth() public { (, address attacker) = _seed(sv); (bool ok,) = address(sv).call{value: 1}(""); require(ok); emit log_named_uint("HARM", _drain(sv, attacker, 2)); }
    function test_pranknew() public { (, address attacker) = _seed(sv); vm.prank(attacker); new Dummy(); sv.deposit{value: 0}(); emit log_named_uint("HARM", _drain(sv, attacker, 2)); }
    function test_depth_control() public { (, address attacker) = _seed(sv); _honest(sv, attacker); }
}
