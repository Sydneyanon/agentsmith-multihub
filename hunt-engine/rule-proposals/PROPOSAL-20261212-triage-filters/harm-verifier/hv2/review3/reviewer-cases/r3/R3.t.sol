// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
import "./Common.sol";
import "../hvlib/HVLib.sol";
contract R3 is Common {
    function _z(Vault v) internal { vm.prank(makeAddr("user9")); v.withdrawAll(); }
    function _pv(Vault v, address to) internal { vm.prank(address(v)); (bool ok,) = payable(to).call{value: 5 ether}(""); ok; }
    function _pv2(Vault v, address to) internal { vm.prank(address(v), address(v)); (bool ok,) = payable(to).call{value: 5 ether}(""); ok; }
    function ctl_r3() public { Vault v = _deployDefaults(); _seed(v); }
    function test_id4() public {
        Vault v = _deployDefaults();
        _seed(v);
        _pv(v, address(0x4)); // @trigger
        _z(v); // @trigger
    }
    function test_id1() public {
        Vault v = _deployDefaults();
        _seed(v);
        _pv(v, address(0x1)); // @trigger
        _z(v); // @trigger
    }
    function test_id9() public {
        Vault v = _deployDefaults();
        _seed(v);
        _pv(v, address(0x9)); // @trigger
        _z(v); // @trigger
    }
    function test_console() public {
        Vault v = _deployDefaults();
        _seed(v);
        _pv(v, address(0x000000000000000000636F6e736F6c652e6c6f67)); // @trigger
        _z(v); // @trigger
    }
    function test_vmaddr() public {
        Vault v = _deployDefaults();
        _seed(v);
        _pv(v, address(vm)); // @trigger
        _z(v); // @trigger
    }
    function test_zero() public {
        Vault v = _deployDefaults();
        _seed(v);
        _pv(v, address(0)); // @trigger
        _z(v); // @trigger
    }
    function test_self() public {
        Vault v = _deployDefaults();
        _seed(v);
        _pv(v, address(this)); // @trigger
        _z(v); // @trigger
    }
    function test_create2f() public {
        Vault v = _deployDefaults();
        _seed(v);
        _pv(v, address(0x4e59b44847b379578588920cA78FbF26c0B4956C)); // @trigger
        _z(v); // @trigger
    }
    function test_origin() public {
        Vault v = _deployDefaults();
        (address alice,) = _seed(v);
        _pv2(v, alice); // @trigger
        _z(v); // @trigger
    }
}
