// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {ERC1967Proxy} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";
import {Vault} from "../../contracts/core/Vault.sol";
import {VaultBase} from "../../contracts/core/VaultBase.sol";
import {IStrategy} from "../../contracts/interfaces/core/IStrategy.sol";
import {IVault} from "../../contracts/interfaces/core/IVault.sol";
import {WETH} from "../../contracts/mocks/WETH.sol";
import {ERC4626VaultMock} from "../../contracts/mocks/ERC4626VaultMock.sol";
import {StrategySupplyERC4626} from "../../contracts/core/strategies/StrategySupplyERC4626.sol";
import {StrategySupplyAAVEv3} from "../../contracts/core/strategies/StrategySupplyAAVEv3.sol";
import {TSimpleStrategy, TToken, TFalseToken, TNoReturnToken} from "./TriageHelpers.sol";

contract TriageVaultTest is Test {
    address user = address(0x1111);
    address user2 = address(0x2222);
    address treasury = address(0x7777);

    function _vault(address asset, IStrategy s) internal returns (Vault v) {
        WETH weth = new WETH();
        Vault impl = new Vault();
        v = Vault(
            payable(
                address(
                    new ERC1967Proxy(
                        address(impl),
                        abi.encodeCall(Vault.initialize, (address(this), "V", "V", asset, s, address(weth)))
                    )
                )
            )
        );
    }

    function _setup() internal returns (TToken t, TSimpleStrategy s, Vault v) {
        t = new TToken();
        s = new TSimpleStrategy(address(t));
        v = _vault(address(t), s);
        t.mint(user, 1000e18);
        t.mint(user2, 1000e18);
        vm.prank(user);
        t.approve(address(v), type(uint256).max);
        vm.prank(user2);
        t.approve(address(v), type(uint256).max);
    }

    // r3c5bb0-s07 / r2380aa-s05: mint(shares) mints fewer shares than requested (ERC4626: "mints exactly shares").
    function test_triage_mintFewerShares() public {
        (, TSimpleStrategy s, Vault v) = _setup();
        s.setDeployCost(50); // 0.5% entry cost, as with leverage flash fee / swap
        vm.prank(user);
        v.deposit(10e18, user);
        uint256 before = v.balanceOf(user2);
        vm.prank(user2);
        v.mint(1e18, user2);
        uint256 got = v.balanceOf(user2) - before;
        assertLt(got, 1e18, "fewer shares than requested");
        emit log_named_uint("shares minted for mint(1e18)", got);
    }

    // rb9aa4b-s14: withdrawal fee rounded up.
    function test_triage_withdrawFeeRoundsUp() public {
        (TToken t, , Vault v) = _setup();
        v.setFeeReceiver(treasury);
        vm.prank(user);
        v.deposit(10e18, user);
        vm.prank(user);
        v.redeem(1001, user, user);
        // fee = ceil(1001 * 1%) = 11 instead of 10: 1 wei
        assertEq(t.balanceOf(treasury), 11);
    }

    // reda011-s05: removing the last whitelisted account opens the vault to everyone.
    function test_triage_emptyWhitelistOpens() public {
        (, , Vault v) = _setup();
        v.enableAccount(user, true);
        assertFalse(v.isAccountEnabled(user2));
        v.enableAccount(user, false);
        assertTrue(v.isAccountEnabled(user2));
    }

    // reda011-s06: de-whitelisting a depositor blocks their withdraw; shares can still be transferred.
    function test_triage_dewhitelistFreezes() public {
        (, , Vault v) = _setup();
        v.enableAccount(user, true);
        v.enableAccount(user2, true);
        vm.prank(user);
        v.deposit(10e18, user);
        v.enableAccount(user, false);
        vm.prank(user);
        vm.expectRevert(VaultBase.NoPermissions.selector);
        v.redeem(1e18, user, user);
        vm.prank(user);
        v.transfer(user2, 1e18);
        vm.prank(user2);
        v.redeem(1e18, user2, user2);
    }

    // reda011-s07: deposit before harvest -> new depositor pays part of the fee on yield accrued before joining.
    function test_triage_depositBeforeHarvestDilution() public {
        (TToken t, TSimpleStrategy s, Vault v) = _setup();
        v.setFeeReceiver(treasury);
        v.setPerformanceFee(100e6); // 10%
        vm.prank(user);
        v.deposit(100e18, user);
        t.mint(address(s), 10e18); // yield, not yet harvested
        vm.prank(user2);
        v.deposit(110e18, user2);
        uint256 valueBefore = v.convertToAssets(v.balanceOf(user2));
        IVault.RebalanceCommand[] memory c = new IVault.RebalanceCommand[](1);
        c[0] = IVault.RebalanceCommand(1, "");
        v.rebalance(c);
        uint256 valueAfter = v.convertToAssets(v.balanceOf(user2));
        assertLt(valueAfter, valueBefore, "late depositor diluted");
        emit log_named_uint("late depositor value lost (wei)", valueBefore - valueAfter);
    }

    // r2380aa-s08: unchecked transfer -> shares burned, nothing paid for a no-revert-on-failure token.
    function test_triage_uncheckedTransferBurnsShares() public {
        TFalseToken t = new TFalseToken();
        TSimpleStrategy s = new TSimpleStrategy(address(t));
        Vault v = _vault(address(t), s);
        t.mint(user, 100e18);
        vm.startPrank(user);
        t.approve(address(v), type(uint256).max);
        v.deposit(10e18, user);
        vm.stopPrank();
        t.setFail(true);
        vm.prank(user);
        v.redeem(5e18, user, user);
        assertEq(v.balanceOf(user), 5e18, "shares burned");
        assertEq(t.balanceOf(user), 90e18, "no payout");
    }

    // r2380aa-s12: fee changes apply at once.
    function test_triage_feeChangeImmediate() public {
        (TToken t, , Vault v) = _setup();
        v.setFeeReceiver(treasury);
        vm.prank(user);
        v.deposit(10e18, user);
        v.setWithdrawalFee(500e6); // 50%
        vm.prank(user);
        v.redeem(10e18, user, user);
        assertEq(t.balanceOf(treasury), 5e18);
    }

    // rb9aa4b-s20: strategy not owned by the vault -> deposits revert (misconfiguration only).
    function test_triage_strategyNotOwnedReverts() public {
        TToken t = new TToken();
        ERC4626VaultMock m = new ERC4626VaultMock(address(t));
        StrategySupplyERC4626 s = new StrategySupplyERC4626(address(0xABCD), address(t), address(m));
        Vault v = _vault(address(t), s);
        t.mint(user, 10e18);
        vm.startPrank(user);
        t.approve(address(v), type(uint256).max);
        vm.expectRevert(bytes("Ownable: caller is not the owner"));
        v.deposit(1e18, user);
        vm.stopPrank();
    }

    // r3c5bb0-s06 / rb9aa4b-s12: approve() with a bool check reverts for USDT-style tokens at construction.
    function test_triage_usdtApproveReverts() public {
        TNoReturnToken usdt = new TNoReturnToken();
        vm.expectRevert();
        new StrategySupplyAAVEv3(address(this), address(usdt), address(0xA4E));
    }
}
