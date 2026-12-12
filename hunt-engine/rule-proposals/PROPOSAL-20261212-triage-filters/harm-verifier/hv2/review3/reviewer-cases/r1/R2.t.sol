// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
import "./Common.sol";
import "../hvlib/HVLib.sol";
contract R2 is Common {
    function _z(Vault v) internal { vm.prank(makeAddr("user9")); v.withdrawAll(); }
    function _wa(Vault v, address a) internal { vm.prank(a); v.withdrawAll(); }
    function _w(Vault v, address a, uint256 n) internal { vm.prank(a); v.withdraw(n); }
    function _give(address u, address x) internal { vm.prank(u); payable(x).transfer(1 ether); }
    function test_genuine() public {
        Vault v = _deployDefaults();
        (, address attacker) = _seed(v);
        _wa(v, attacker); // @trigger
        _wa(v, attacker); // @trigger
    }
    function test_misattr_actor() public {
        Vault v = _deployDefaults();
        (, address attacker) = _seed(v);
        HVActor x = new HVActor();
        vm.deal(address(x), 1 ether);
        x.exec(address(v), 1 ether, abi.encodeCall(Vault.deposit, ()));
        bytes memory w = abi.encodeCall(Vault.withdrawAll, ());
        _w(v, attacker, 1 ether); // @trigger
        x.exec(address(v), 0, w); // @trigger
        x.exec(address(v), 0, w); // @trigger
    }
    function test_state_give() public {
        Vault v = _deployDefaults();
        _seed(v);
        address u = makeAddr("user8");
        vm.deal(u, 1 ether);
        HVActor x = new HVActor();
        bytes memory w = abi.encodeCall(Vault.withdrawAll, ());
        _give(u, address(x)); // @trigger
        _z(v); // @trigger
        x.exec(address(v), address(x).balance, abi.encodeCall(Vault.deposit, ()));
        x.exec(address(v), 0, w);
        x.exec(address(v), 0, w);
    }
    function test_state_reent2() public {
        Vault v = _deployDefaults();
        _seed(v);
        bytes memory w = abi.encodeCall(Vault.withdrawAll, ());
        HVReenter r = new HVReenter(address(v), w, 3);
        HVReenter q = new HVReenter(address(v), w, 3);
        vm.deal(address(r), 1 ether);
        r.exec(address(v), 1 ether, abi.encodeCall(Vault.deposit, ()));
        r.exec(address(v), 1 ether, abi.encodeCall(Vault.withdraw, (1 ether)));
        q.exec(address(v), 0, w); // @trigger
    }
    function test_pv_actor() public {
        Vault v = _deployDefaults();
        _seed(v);
        vm.prank(address(v));
        HVActor x = new HVActor();
        _pvx(v, x); // @trigger
        _z(v); // @trigger
    }
    function _pvx(Vault v, HVActor x) internal { vm.prank(address(v)); payable(address(x)).transfer(5 ether); }
    function test_warp() public {
        Vault v = _deployDefaults();
        (address alice,) = _seed(v);
        _pv2(v, alice); // @trigger
    }
    function _pv2(Vault v, address to) internal { vm.startPrank(address(v)); payable(to).transfer(5 ether); vm.stopPrank(); vm.prank(to); v.withdrawAll(); }
    function ctl_r2() public { Vault v = _deployDefaults(); _seed(v); }
}
