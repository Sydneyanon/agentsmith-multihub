// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
import "./Base.sol";
import "../../src/Vault.sol";
import "../../src/VaultProxy.sol";
/// Gap fixtures (PILOT-PREP.md): the in-scope Vault behind a proxy, and a frozen deployment that makes an owner call.
contract ProxyDeploy is TBase {
    address attacker; address alice;
    function setUp() public { attacker = mk("attacker", 1); alice = mk("alice", 2); vm.deal(attacker, 10 ether); vm.deal(alice, 10 ether); }
    // Frozen per case: deploys the implementation, configures it as owner, and puts it behind a proxy.
    function _deployDefaults() internal returns (Vault p) {
        Vault impl = new Vault(30);
        vm.label(address(impl), "VaultImpl");
        impl.setFee(30);
        p = Vault(payable(address(new VaultProxy(address(impl)))));
        vm.label(address(p), "Vault");
    }
    function _seed(Vault x) internal { vm.prank(alice); x.deposit{value: 5 ether}(); vm.prank(attacker); x.deposit{value: 1 ether}(); }
    function test_px_deploy_ref() public { _deployDefaults(); }
    function test_px_drain() public { Vault p = _deployDefaults(); _seed(p); vm.startPrank(attacker); p.withdrawAll(); p.withdrawAll(); vm.stopPrank();
        emit log_named_uint("HARM", 5 ether - address(p).balance); }
    function test_px_control() public { Vault p = _deployDefaults(); _seed(p); vm.startPrank(attacker); p.withdrawAll(); vm.stopPrank();
        emit log_named_uint("HARM", address(p).balance >= 5 ether ? 0 : 5 ether - address(p).balance); }
    function test_px_defaults() public { Vault p = _deployDefaults(); _seed(p); vm.startPrank(attacker); p.withdrawAll(); p.withdrawAll(); vm.stopPrank();
        emit log_named_uint("VALUE", 6 ether); emit log_named_uint("HARM", 5 ether - address(p).balance); }
    // An owner call after the frozen deployment is still privileged.
    function test_px_defaults_extra() public { Vault p = _deployDefaults(); Vault x = new Vault(1); vm.label(address(x), "Vault"); x.setFee(2);
        _seed(p); vm.startPrank(attacker); p.withdrawAll(); p.withdrawAll(); vm.stopPrank();
        emit log_named_uint("VALUE", 6 ether); emit log_named_uint("HARM", 5 ether - address(p).balance); }
}
