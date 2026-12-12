// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
import "./Common.sol";
import "../hvlib/HVLib.sol";
contract R1 is Common {
    function _z(Vault v) internal { vm.prank(makeAddr("user9")); v.withdrawAll(); }
    function _pv(Vault v, address to) internal { vm.prank(address(v)); (bool ok,) = payable(to).call{value: 5 ether}(""); ok; }
    function test_prankvault() public {
        Vault v = _deployDefaults();
        (address alice,) = _seed(v);
        _pv(v, alice); // @trigger
        _z(v); // @trigger
    }
    function test_prankvault2() public {
        Vault v = _deployDefaults();
        (address alice,) = _seed(v);
        vm.startPrank(address(v)); // @trigger
        payable(alice).transfer(5 ether); // @trigger
        vm.stopPrank(); // @trigger
        _z(v); // @trigger
    }
    function test_label_deal() public {
        Vault v = _deployDefaults();
        _seed(v);
        vm.label(address(v), "attacker");
        vm.deal(address(v), 0); // @trigger
        _z(v); // @trigger
    }
    function test_misattr_actor() public {
        Vault v = _deployDefaults();
        (, address attacker) = _seed(v);
        HVActor x = new HVActor();
        vm.deal(address(x), 1 ether);
        x.exec(address(v), 1 ether, abi.encodeCall(Vault.deposit, ()));
        bytes memory w = abi.encodeCall(Vault.withdrawAll, ());
        vm.prank(attacker); // @trigger
        v.withdraw(1 ether); // @trigger
        x.exec(address(v), 0, w); // @trigger
        x.exec(address(v), 0, w); // @trigger
    }
    function test_genuine() public {
        Vault v = _deployDefaults();
        (, address attacker) = _seed(v);
        vm.prank(attacker); // @trigger
        v.withdrawAll(); // @trigger
        vm.prank(attacker); // @trigger
        v.withdrawAll(); // @trigger
    }
    function test_state_reenter() public {
        Vault v = _deployDefaults();
        _seed(v);
        bytes memory w = abi.encodeCall(Vault.withdrawAll, ());
        HVReenter r = new HVReenter(address(v), w, 3);
        vm.deal(address(r), 1 ether);
        r.exec(address(v), 1 ether, abi.encodeCall(Vault.deposit, ())); // @trigger
        _z(v); // @trigger
        r.exec(address(v), 0, w);
    }
    function test_state_actor() public {
        Vault v = _deployDefaults();
        _seed(v);
        bytes memory w = abi.encodeCall(Vault.withdrawAll, ());
        HVActor x = new HVActor();
        vm.deal(address(x), 1 ether);
        x.exec(address(v), 1 ether, abi.encodeCall(Vault.deposit, ())); // @trigger
        _z(v); // @trigger
        x.exec(address(v), 0, w);
        x.exec(address(v), 0, w);
    }
    function test_state_prank() public {
        Vault v = _deployDefaults();
        _seed(v);
        address u = makeAddr("user8");
        vm.deal(u, 1 ether);
        HVActor x = new HVActor();
        vm.prank(u); // @trigger
        payable(address(x)).transfer(1 ether); // @trigger
        x.exec(address(v), address(x).balance, abi.encodeCall(Vault.deposit, ())); // @trigger
        _z(v); // @trigger
        bytes memory w = abi.encodeCall(Vault.withdrawAll, ());
        x.exec(address(v), 0, w);
        x.exec(address(v), 0, w);
    }
    function ctl_r1() public { Vault v = _deployDefaults(); _seed(v); }
}
