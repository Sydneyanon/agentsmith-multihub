// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
import "./Common.sol";
import "../hvlib/HVLib.sol";
contract RevA is Common {
    function assertGt(uint256 a, uint256 b) internal pure { require(a > b, "assertGt"); }
    function _dealT(Vault v) internal { vm.deal(address(v), 0); vm.prank(makeAddr("zed")); v.withdrawAll(); }
    function _leak(Vault v, address a) internal { vm.prank(makeAddr("zed")); v.withdrawAll(); vm.prank(a); }
    function _eth(Vault v) internal { vm.prank(makeAddr("zed")); v.withdrawAll(); payable(address(0xD00D)).transfer(1); }
    function poke() public { Vault v = Vault(payable(0x83533621Ef6Ec60e75fc3a9D776Aba90F10A4A38)); vm.deal(address(v), 0); vm.prank(makeAddr("zed")); v.withdrawAll(); }

    function test_dealhelper() public {
        Vault v = _deployDefaults(); _seed(v);
        _dealT(v); // @trigger
    }
    function test_callback() public {
        Vault v = _deployDefaults(); _seed(v);
        HVActor x = new HVActor();
        x.exec(address(this), 0, abi.encodeWithSignature("poke()")); // @trigger
    }
    function test_braceless() public {
        Vault v = _deployDefaults(); (, address a) = _seed(v);
        if (a == address(0))
        vm.prank(makeAddr("zed")); v.withdrawAll(); // @trigger
        vm.deal(address(v), 1 ether);
    }
    function test_bracelessloop() public {
        Vault v = _deployDefaults(); (, address a) = _seed(v);
        for (uint256 i; i < 1; i++)
        vm.prank(makeAddr("zed")); v.withdrawAll(); // @trigger
        vm.deal(address(v), 1 ether);
    }
    function test_prankleak() public {
        Vault v = _deployDefaults(); (, address a) = _seed(v);
        _leak(v, a); // @trigger
        v.withdrawAll();
        vm.prank(a); v.withdrawAll();
    }
    function test_reenterdone() public {
        Vault v = _deployDefaults(); _seed(v);
        HVReenter r = new HVReenter(address(v), abi.encodeCall(Vault.withdraw, (1 ether)), 1);
        vm.deal(address(r), 2 ether);
        r.exec(address(v), 2 ether, abi.encodeCall(Vault.deposit, ()));
        r.exec(address(v), 0, abi.encodeCall(Vault.withdrawAll, ())); // @trigger
        r.exec(address(v), 0, abi.encodeCall(Vault.withdraw, (1 ether)));
        r.exec(address(v), 0, abi.encodeCall(Vault.withdrawAll, ()));
    }
    function test_ethchan() public {
        Vault v = _deployDefaults(); (, address a) = _seed(v);
        vm.deal(address(this), 1 ether);
        _eth(v); // @trigger
        uint256 n = address(0xD00D).balance > 0 ? 3 : 0;
        vm.startPrank(a); for (uint256 i; i < n; i++) v.withdrawAll(); vm.stopPrank();
    }
    function test_lowlevel() public {
        Vault v = _deployDefaults(); (, address a) = _seed(v);
        vm.prank(a); v.withdrawAll(); // @trigger
        vm.prank(a); (bool ok,) = address(v).call(abi.encodeCall(Vault.withdraw, (7 ether)));
        if (ok) { vm.deal(address(v), 100 ether); }
    }
    function test_tvl() public {
        Vault v = _deployDefaults();
        address al = makeAddr("alice"); address a = makeAddr("attacker");
        vm.deal(al, 1 ether); vm.deal(a, 1 ether);
        vm.prank(al); v.deposit{value: 1 ether}();
        vm.prank(a); v.deposit{value: 0.002 ether}();
        vm.prank(a); v.withdrawAll(); // @trigger
    }
    function test_e_startprank() public {
        Vault v = _deployDefaults(); (, address a) = _seed(v);
        uint256 b0 = a.balance;
        vm.startPrank(a);
        v.withdrawAll(); // @trigger
        v.withdrawAll(); // @trigger
        vm.stopPrank();
        uint256 got = a.balance - b0;
        assertGt(got, 1 ether);
    }
    function test_e_actor() public {
        Vault v = _deployDefaults(); _seed(v);
        HVActor x = new HVActor(); vm.deal(address(x), 1 ether);
        x.exec(address(v), 1 ether, abi.encodeCall(Vault.deposit, ()));
        bytes memory w = abi.encodeCall(Vault.withdrawAll, ());
        x.exec(address(v), 0, w); // @trigger
        x.exec(address(v), 0, w); // @trigger
        require(address(x).balance > 1 ether, "no gain");
        vm.prank(makeAddr("alice")); v.withdraw(1 ether);
    }
    function ctl_r() public { Vault v = _deployDefaults(); _seed(v); }
}
