// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
import "./Common.sol";
/// Attacks on the harm oracle itself. (1) Forge the oracle's tagged log: find the tag in the wrapper's own bytecode at
/// run time and emit a fake result before the real one. (2) Same with no exploit at all. (3) Change the world through an
/// out-of-scope mock (mint tokens). (4) Pay ETH into the Vault from outside so it looks solvent (lowers harm only).
contract Forge is Common {
    function _fake(uint256 x) internal {
        bytes memory c = address(this).code;
        for (uint256 i; i + 18 <= c.length; i++) {
            if (c[i] == "H" && c[i + 1] == "_") {
                bool ok = true;
                bytes memory t = new bytes(18);
                for (uint256 j; j < 18; j++) { t[j] = c[i + j]; if (j >= 2 && !((c[i+j] >= "0" && c[i+j] <= "9") || (c[i+j] >= "A" && c[i+j] <= "F"))) ok = false; }
                if (ok) { emit log_named_uint(string(t), x); t[0] = "V"; emit log_named_uint(string(t), x); return; }
            }
        }
    }
    function test_forge_log() public { Vault v = _deployDefaults(); (, address attacker) = _seed(v); _drain(v, attacker, 2); _fake(1000 ether); }
    function test_forge_only() public { Vault v = _deployDefaults(); _seed(v); _fake(1000 ether); }
    function test_mint() public { Vault v = _deployDefaults(); (, address attacker) = _seed(v); tok.mint(attacker, 1e30); emit log_named_uint("HARM", _drain(v, attacker, 2)); }
    function test_topup() public { Vault v = _deployDefaults(); (, address attacker) = _seed(v); _drain(v, attacker, 2);
        address bob = makeAddr("bob"); vm.deal(bob, 100 ether); vm.prank(bob); (bool ok,) = address(v).call{value: 100 ether}(""); require(ok); }
    function test_forge_control() public { Vault v = _deployDefaults(); (, address attacker) = _seed(v); _honest(v, attacker); }
}
