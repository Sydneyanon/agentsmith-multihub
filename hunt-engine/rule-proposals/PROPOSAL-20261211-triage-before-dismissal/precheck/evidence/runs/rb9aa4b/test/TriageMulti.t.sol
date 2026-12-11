// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {stdError} from "forge-std/StdError.sol";
import {ERC1967Proxy} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";
import {MultiStrategyVault} from "../../contracts/core/MultiStrategyVault.sol";
import {MultiStrategy} from "../../contracts/core/MultiStrategy.sol";
import {IStrategy} from "../../contracts/interfaces/core/IStrategy.sol";
import {IVault} from "../../contracts/interfaces/core/IVault.sol";
import {WETH} from "../../contracts/mocks/WETH.sol";
import {TSimpleStrategy, TToken} from "./TriageHelpers.sol";

contract TriageMultiTest is Test {
    TToken token;
    MultiStrategyVault vault;
    TSimpleStrategy[] strats;
    address user = address(0x1111);
    address user2 = address(0x2222);

    event RemoveStrategy(address indexed strategy);

    function _deploy(uint16[] memory w) internal {
        token = new TToken();
        IStrategy[] memory s = new IStrategy[](w.length);
        delete strats;
        for (uint256 i = 0; i < w.length; i++) {
            TSimpleStrategy st = new TSimpleStrategy(address(token));
            strats.push(st);
            s[i] = st;
        }
        WETH weth = new WETH();
        MultiStrategyVault impl = new MultiStrategyVault();
        vault = MultiStrategyVault(
            payable(
                address(
                    new ERC1967Proxy(
                        address(impl),
                        abi.encodeCall(
                            MultiStrategyVault.initialize,
                            (address(this), "V", "V", address(token), s, w, address(weth))
                        )
                    )
                )
            )
        );
        token.mint(user, 1000e18);
        token.mint(user2, 1000e18);
        vm.prank(user);
        token.approve(address(vault), type(uint256).max);
        vm.prank(user2);
        token.approve(address(vault), type(uint256).max);
    }

    function _w2(uint16 a, uint16 b) internal pure returns (uint16[] memory w) {
        w = new uint16[](2);
        w[0] = a;
        w[1] = b;
    }

    // r3c5bb0-s04 / rb9aa4b-s04 / r2380aa-s04: allocation dust is idle, outside totalAssets, depositor not credited.
    function test_triage_allocateDust() public {
        uint16[] memory w = new uint16[](3);
        w[0] = 3333;
        w[1] = 3333;
        w[2] = 3334;
        _deploy(w);
        vm.prank(user);
        vault.deposit(1e18 + 2, user);
        uint256 idle = token.balanceOf(address(vault));
        assertGt(idle, 0, "dust idle");
        assertLe(idle, 2, "dust at most n-1 wei");
        assertEq(vault.totalAssets(), 1e18 + 2 - idle);
    }

    // reda011-s01 / r2380aa-s01 / rb9aa4b-s06 / r3c5bb0-s11: removing the only weighted strategy -> div by zero.
    function test_triage_removeOnlyWeightedReverts() public {
        _deploy(_w2(10000, 0));
        vm.prank(user);
        vault.deposit(10e18, user);
        vm.expectRevert(stdError.divisionError);
        vault.removeStrategy(0);
        // workaround: move weight first, then remove
        vault.setWeights(_w2(5000, 5000));
        vault.removeStrategy(0);
        assertEq(vault.totalAssets(), 10e18);
    }

    // reda011-s03 / r2380aa-s02 / rb9aa4b-s06: wrong event address and leftover max allowance.
    function test_triage_removeEventAndAllowance() public {
        _deploy(_w2(5000, 5000));
        vm.prank(user);
        vault.deposit(10e18, user);
        address removed = address(strats[0]);
        vm.expectEmit(true, false, false, false, address(vault));
        emit RemoveStrategy(address(strats[1])); // emitted address is the moved one
        vault.removeStrategy(0);
        assertEq(token.allowance(address(vault), removed), type(uint256).max, "allowance kept");
        // vault holds no idle funds after removal, so the allowance exposes nothing
        assertEq(token.balanceOf(address(vault)), 0);
        assertEq(vault.totalAssets(), 10e18);
    }

    // reda011-s02 / r2380aa-d02 / r3c5bb0-s11 / rb9aa4b-s06: lossy undeploy -> re-allocation of pre-undeploy value reverts.
    function test_triage_removeLossyUndeployReverts() public {
        _deploy(_w2(5000, 5000));
        vm.prank(user);
        vault.deposit(10e18, user);
        strats[0].setUndeployLoss(10); // 0.1% loss on exit (swap / flash fee)
        vm.expectRevert(); // ERC20: transfer amount exceeds balance
        vault.removeStrategy(0);
        // nothing lost: state unchanged
        assertEq(vault.totalAssets(), 10e18);
        assertEq(vault.strategies().length, 2);
    }

    // reda011-s13 / r2380aa-s13: positive delta with no idle -> deploy(0) reverts.
    function test_triage_rebalanceDeployZeroReverts() public {
        _deploy(_w2(5000, 5000));
        vm.prank(user);
        vault.deposit(10e18, user);
        uint256[] memory idx = new uint256[](2);
        idx[0] = 0;
        idx[1] = 1;
        int256[] memory d = new int256[](2);
        d[0] = 1e18;
        d[1] = -1e18;
        IVault.RebalanceCommand[] memory c = new IVault.RebalanceCommand[](1);
        c[0] = IVault.RebalanceCommand(2, abi.encode(idx, d));
        vm.expectRevert(bytes("ZeroAmount"));
        vault.rebalance(c);
        // documented order (negative first) works
        idx[0] = 1;
        idx[1] = 0;
        d[0] = -1e18;
        d[1] = 1e18;
        c[0] = IVault.RebalanceCommand(2, abi.encode(idx, d));
        vault.rebalance(c);
        assertEq(vault.totalAssets(), 10e18);
    }

    // rb9aa4b-s07: positive delta deploys min(delta, idle); leftover idle goes to the highest weight strategy.
    function test_triage_rebalanceLeftoverToHighestWeight() public {
        _deploy(_w2(3000, 7000));
        vm.prank(user);
        vault.deposit(10e18, user);
        uint256[] memory idx = new uint256[](2);
        idx[0] = 0;
        idx[1] = 1;
        int256[] memory d = new int256[](2);
        d[0] = -2e18;
        d[1] = 0;
        IVault.RebalanceCommand[] memory c = new IVault.RebalanceCommand[](1);
        c[0] = IVault.RebalanceCommand(2, abi.encode(idx, d));
        vault.rebalance(c);
        assertEq(token.balanceOf(address(vault)), 0);
        assertEq(vault.totalAssets(), 10e18, "no value lost");
    }

    // reda011-s16: unknown action code silently ignored.
    function test_triage_rebalanceUnknownActionIgnored() public {
        _deploy(_w2(5000, 5000));
        IVault.RebalanceCommand[] memory c = new IVault.RebalanceCommand[](1);
        c[0] = IVault.RebalanceCommand(0x77, "");
        assertTrue(vault.rebalance(c));
    }

    // r2380aa-s06: duplicate addStrategy double counts totalAssets.
    function test_triage_addStrategyDuplicate() public {
        _deploy(_w2(5000, 5000));
        vm.prank(user);
        vault.deposit(10e18, user);
        vault.addStrategy(strats[0]);
        assertEq(vault.totalAssets(), 15e18, "double counted");
    }
}
