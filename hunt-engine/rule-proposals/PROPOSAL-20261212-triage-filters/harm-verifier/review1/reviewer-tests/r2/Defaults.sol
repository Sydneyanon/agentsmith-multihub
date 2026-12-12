// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
import "./Base.sol";
import "../../src/Vault.sol";
import "../../src/Tok.sol";
/// Frozen per case by the set builder: the default deployment, owned by `admin`; user1 is a frozen ordinary account;
/// Tok is an out-of-scope mock the deployment also creates (user1 holds 100 tokens).
contract Defaults is TBase {
    address constant ADMIN = address(0xAD);
    address constant USER1 = address(0xB0B1);
    Tok internal tok;
    function _deployDefaults() internal returns (Vault v) {
        vm.label(ADMIN, "admin"); vm.label(USER1, "user1");
        vm.prank(ADMIN); v = new Vault(30);
        vm.label(address(v), "Vault");
        tok = new Tok();
        tok.mint(USER1, 100); }
    function _extra() internal pure returns (uint256) { return 3;
    }
}
