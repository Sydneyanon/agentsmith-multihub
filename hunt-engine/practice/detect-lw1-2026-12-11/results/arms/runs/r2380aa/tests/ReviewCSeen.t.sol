// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ReviewCTest} from "./ReviewC.t.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {MultiStrategyVault} from "contracts/core/MultiStrategyVault.sol";
import {MultiStrategy} from "contracts/core/MultiStrategy.sol";
import {IStrategy} from "contracts/interfaces/core/IStrategy.sol";
import {StrategySupplyAAVEv3} from "contracts/core/strategies/StrategySupplyAAVEv3.sol";
import {AaveV3PoolMock} from "contracts/mocks/AAVE3PoolMock.sol";
import {stdError} from "forge-std/StdError.sol";

contract ReviewCSeenTest is ReviewCTest {
    function _twoVault(uint16 w0, uint16 w1)
        internal
        returns (MultiStrategyVault v, StrategySupplyAAVEv3 s1, StrategySupplyAAVEv3 s2)
    {
        (s1, ) = _aaveStrategy(IERC20(address(token)));
        (s2, ) = _aaveStrategy(IERC20(address(token)));
        IStrategy[] memory st = new IStrategy[](2);
        st[0] = IStrategy(address(s1));
        st[1] = IStrategy(address(s2));
        uint16[] memory w = new uint16[](2);
        w[0] = w0;
        w[1] = w1;
        v = _vault(address(token), st, w);
    }

    /// seen: removing the only weighted strategy while it holds assets divides by zero in _allocateAssets.
    function test_S_removeOnlyWeightedStrategy_div0() public {
        (MultiStrategyVault v, , ) = _twoVault(10000, 0);
        _deposit(v, alice, 100e18);
        vm.prank(admin);
        vm.expectRevert(stdError.divisionError);
        v.removeStrategy(0);
    }

    /// seen: RemoveStrategy event names the last strategy, not the removed one.
    event RemoveStrategy(address indexed strategy);

    function test_S_removeStrategyEmitsWrongAddress() public {
        (MultiStrategyVault v, StrategySupplyAAVEv3 s1, StrategySupplyAAVEv3 s2) = _twoVault(5000, 5000);
        s1;
        vm.expectEmit(true, false, false, false, address(v));
        emit RemoveStrategy(address(s2));
        vm.prank(admin);
        v.removeStrategy(0); // removes s1, event says s2
    }

    /// seen: per-wallet max deposit is checked on msg.sender's balance, not the receiver's.
    function test_S_maxDepositBypassedViaReceiver() public {
        (MultiStrategyVault v, , ) = _oneAaveVault();
        vm.prank(admin);
        v.setMaxDeposit(10e18);
        vm.startPrank(alice);
        token.approve(address(v), 30e18);
        v.deposit(10e18, bob);
        v.deposit(10e18, bob);
        v.deposit(10e18, bob);
        vm.stopPrank();
        assertGt(v.convertToAssets(v.balanceOf(bob)), 10e18);
    }

    /// seen: allocation rounding leaves dust idle in the vault, not counted in totalAssets nor credited.
    function test_S_allocationDustIdle() public {
        (MultiStrategyVault v, , ) = _twoVault(3333, 6667);
        _deposit(v, alice, 1e18 + 1);
        assertGt(token.balanceOf(address(v)), 0);
        assertLt(v.totalAssets(), 1e18 + 1);
    }

    /// seen: mint(shares) can mint fewer shares than requested (ERC4626 says exactly `shares`).
    function test_S_mintCanMintFewerShares() public {
        (MultiStrategyVault v, StrategySupplyAAVEv3 s, AaveV3PoolMock pool) = _oneAaveVault();
        _deposit(v, alice, 100e18);
        pool.mintAtokensArbitrarily(address(s), 3e18 + 7);
        token.transfer(address(pool), 3e18 + 7);
        uint256 want = 1e18 + 1;
        vm.startPrank(bob);
        token.approve(address(v), type(uint256).max);
        uint256 before = v.balanceOf(bob);
        v.mint(want, bob);
        vm.stopPrank();
        assertLt(v.balanceOf(bob) - before, want);
    }

    /// seen: addStrategy accepts a duplicate entry; totalAssets then counts it twice.
    function test_S_addStrategyDuplicateDoubleCounts() public {
        (MultiStrategyVault v, StrategySupplyAAVEv3 s, ) = _oneAaveVault();
        _deposit(v, alice, 100e18);
        uint256 ta = v.totalAssets();
        vm.prank(admin);
        v.addStrategy(IStrategy(address(s)));
        assertEq(v.totalAssets(), 2 * ta);
    }
}
