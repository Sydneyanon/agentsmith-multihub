// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {ERC4626} from "@openzeppelin/contracts/token/ERC20/extensions/ERC4626.sol";
import {ERC1967Proxy} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";

import {MultiStrategyVault} from "../../contracts/core/MultiStrategyVault.sol";
import {IStrategy} from "../../contracts/interfaces/core/IStrategy.sol";
import {IVault} from "../../contracts/interfaces/core/IVault.sol";
import {StrategySupplyAAVEv3} from "../../contracts/core/strategies/StrategySupplyAAVEv3.sol";
import {StrategySupplyERC4626} from "../../contracts/core/strategies/StrategySupplyERC4626.sol";
import {StrategySupplyBase} from "../../contracts/core/strategies/StrategySupplyBase.sol";
import {DataTypes} from "../../contracts/interfaces/aave/v3/DataTypes.sol";

contract RCToken is ERC20 {
    constructor() ERC20("Asset", "AST") {}
    function mint(address to, uint256 a) external {
        _mint(to, a);
    }
}

contract RCAToken is ERC20 {
    address public pool;
    constructor() ERC20("aAsset", "aAST") {
        pool = msg.sender;
    }
    function mint(address to, uint256 a) external {
        require(msg.sender == pool);
        _mint(to, a);
    }
    function burn(address from, uint256 a) external {
        require(msg.sender == pool);
        _burn(from, a);
    }
}

/// Minimal AAVE v3 pool: aToken balance grows when interest accrues (rebasing aToken model).
contract RCAavePool {
    RCToken public asset;
    RCAToken public aToken;
    constructor(RCToken a) {
        asset = a;
        aToken = new RCAToken();
    }
    function supply(address, uint256 amount, address onBehalfOf, uint16) external {
        asset.transferFrom(msg.sender, address(this), amount);
        aToken.mint(onBehalfOf, amount);
    }
    function withdraw(address, uint256 amount, address to) external returns (uint256) {
        aToken.burn(msg.sender, amount);
        asset.transfer(to, amount);
        return amount;
    }
    function getReserveData(address) external view returns (DataTypes.ReserveData memory r) {
        r.aTokenAddress = address(aToken);
    }
    /// interest accrual for `user`
    function accrue(address user, uint256 amount) external {
        asset.mint(address(this), amount);
        aToken.mint(user, amount);
    }
}

contract RC4626 is ERC4626 {
    constructor(IERC20 a) ERC20("y", "y") ERC4626(a) {}
}

contract ReviewCTest is Test {
    RCToken token;
    RCAavePool pool;
    StrategySupplyAAVEv3 strat;
    MultiStrategyVault vault;

    address user = address(0xA11CE);
    address attacker = address(0xBAD);
    address feeRecv = address(0xFEE);

    function _newVault(IStrategy s) internal returns (MultiStrategyVault v) {
        MultiStrategyVault impl = new MultiStrategyVault();
        IStrategy[] memory ss = new IStrategy[](1);
        ss[0] = s;
        uint16[] memory ws = new uint16[](1);
        ws[0] = 10000;
        bytes memory init = abi.encodeCall(
            MultiStrategyVault.initialize,
            (address(this), "Vault", "V", address(token), ss, ws, address(0xE7))
        );
        v = MultiStrategyVault(payable(address(new ERC1967Proxy(address(impl), init))));
    }

    function setUp() public {
        token = new RCToken();
        pool = new RCAavePool(token);
        strat = new StrategySupplyAAVEv3(address(this), address(token), address(pool));
        vault = _newVault(IStrategy(address(strat)));
        strat.transferOwnership(address(vault));
        vault.setFeeReceiver(feeRecv);
        vault.setPerformanceFee(1e8); // 10%

        token.mint(user, 1000e18);
        vm.prank(user);
        token.approve(address(vault), type(uint256).max);
        vm.prank(user);
        vault.deposit(100e18, user);
    }

    function _harvestCmd() internal pure returns (IVault.RebalanceCommand[] memory c) {
        c = new IVault.RebalanceCommand[](1);
        c[0] = IVault.RebalanceCommand({action: 0x01, data: ""});
    }

    // C-01: anyone can call StrategySupplyBase.harvest() and wipe the performance fee
    function test_C01_anyoneHarvestWipesPerformanceFee() public {
        pool.accrue(address(strat), 10e18); // 10% yield accrued

        uint256 snap = vm.snapshot();
        vault.rebalance(_harvestCmd());
        uint256 feeHonest = vault.balanceOf(feeRecv);
        assertGt(feeHonest, 0, "control: fee minted");
        vm.revertTo(snap);

        // outsider front-runs the vault's harvest
        vm.prank(attacker);
        int256 change = strat.harvest();
        assertEq(change, int256(10e18));
        vault.rebalance(_harvestCmd());
        assertEq(vault.balanceOf(feeRecv), 0, "fee wiped by outsider harvest");
    }

    // C-02: undeploy never lowers _deployedAmount, so yield up to the withdrawn amount is never charged
    function test_C02_withdrawMasksYieldFromFee() public {
        pool.accrue(address(strat), 10e18); // 10e18 profit, nobody harvested yet

        uint256 snap = vm.snapshot();
        vault.rebalance(_harvestCmd());
        assertGt(vault.balanceOf(feeRecv), 0, "control: fee minted");
        vm.revertTo(snap);

        // the user withdraws half before the keeper harvests
        uint256 half = vault.balanceOf(user) / 2;
        vm.prank(user);
        vault.redeem(half, user, user);
        // remaining position still holds 5e18 of unharvested profit
        assertEq(vault.totalAssets(), 55e18);
        vm.prank(address(vault));
        int256 change = strat.harvest();
        assertEq(change, -45e18, "strategy reports a 45e18 loss although it made a profit");
    }

    // C-02b: same, through the vault, fee receiver gets nothing
    function test_C02b_withdrawThenHarvestNoFee() public {
        pool.accrue(address(strat), 10e18);
        uint256 half = vault.balanceOf(user) / 2;
        vm.prank(user);
        vault.redeem(half, user, user);
        vault.rebalance(_harvestCmd());
        assertEq(vault.balanceOf(feeRecv), 0, "no performance fee on 10e18 of yield");
    }

    // C-03: adding a strategy (weight 0, no assets) makes every withdrawal revert
    function test_C03_addStrategyBricksWithdrawals() public {
        uint256 snap = vm.snapshot();
        uint256 shares = vault.balanceOf(user);
        vm.prank(user);
        vault.redeem(shares / 2, user, user); // control: works
        vm.revertTo(snap);

        RCAavePool pool2 = new RCAavePool(token);
        StrategySupplyAAVEv3 strat2 = new StrategySupplyAAVEv3(address(this), address(token), address(pool2));
        strat2.transferOwnership(address(vault));
        vault.addStrategy(IStrategy(address(strat2)));

        vm.prank(user);
        vm.expectRevert(StrategySupplyBase.ZeroAmount.selector);
        vault.redeem(shares / 2, user, user);
    }

    // C-04: addStrategy never approves the new strategy; once it has weight, deposits revert
    function test_C04_addStrategyNoApprovalDepositsRevert() public {
        RCAavePool pool2 = new RCAavePool(token);
        StrategySupplyAAVEv3 strat2 = new StrategySupplyAAVEv3(address(this), address(token), address(pool2));
        strat2.transferOwnership(address(vault));
        vault.addStrategy(IStrategy(address(strat2)));
        uint16[] memory ws = new uint16[](2);
        ws[0] = 5000;
        ws[1] = 5000;
        vault.setWeights(ws);

        assertEq(token.allowance(address(vault), address(strat2)), 0, "no allowance for new strategy");
        vm.prank(user);
        vm.expectRevert(bytes("ERC20: insufficient allowance"));
        vault.deposit(10e18, user);
    }

    // C-05: StrategySupplyERC4626 reports vault SHARES as assets; yield is never seen and the last withdrawer
    // leaves it stuck
    function test_C05_erc4626SharesAsAssetsYieldStuck() public {
        RC4626 y = new RC4626(IERC20(address(token)));
        StrategySupplyERC4626 s = new StrategySupplyERC4626(address(this), address(token), address(y));
        MultiStrategyVault v = _newVault(IStrategy(address(s)));
        s.transferOwnership(address(v));

        address u = address(0xB0B);
        token.mint(u, 100e18);
        vm.startPrank(u);
        token.approve(address(v), type(uint256).max);
        v.deposit(100e18, u);
        vm.stopPrank();

        // underlying vault earns 100% (share price doubles)
        token.mint(address(y), 100e18);
        assertApproxEqAbs(y.convertToAssets(y.balanceOf(address(s))), 200e18, 1e6);
        assertEq(v.totalAssets(), 100e18, "totalAssets reports shares, not 200e18 of assets");

        // StrategySupplyBase.undeploy forwards withdraw()'s return value (SHARES burned, ~half) to the vault
        // but reports `amount`; the vault then pays out `amount` it does not hold: every withdrawal reverts
        uint256 sh = v.balanceOf(u);
        vm.prank(u);
        vm.expectRevert(bytes("ERC20: transfer amount exceeds balance"));
        v.redeem(sh, u, u);
        vm.prank(u);
        vm.expectRevert(bytes("ERC20: transfer amount exceeds balance"));
        v.redeem(sh / 10, u, u);
    }

    // C-05 control: with share price 1:1 withdrawals work
    function test_C05_control_noYieldWorks() public {
        RC4626 y = new RC4626(IERC20(address(token)));
        StrategySupplyERC4626 s = new StrategySupplyERC4626(address(this), address(token), address(y));
        MultiStrategyVault v = _newVault(IStrategy(address(s)));
        s.transferOwnership(address(v));
        address u = address(0xB0B);
        token.mint(u, 100e18);
        vm.startPrank(u);
        token.approve(address(v), type(uint256).max);
        v.deposit(100e18, u);
        v.redeem(v.balanceOf(u) / 10, u, u);
        vm.stopPrank();
        assertEq(token.balanceOf(u), 10e18);
    }

    // C-06: rebalance runs while the vault is paused, against the documented pause rule
    function test_C06_rebalanceWhilePaused() public {
        pool.accrue(address(strat), 10e18);
        vault.pause();
        assertTrue(vault.paused());
        vm.prank(user);
        vm.expectRevert(bytes("Pausable: paused"));
        vault.deposit(1e18, user);
        bool ok = vault.rebalance(_harvestCmd());
        assertTrue(ok);
        assertGt(vault.balanceOf(feeRecv), 0, "rebalance minted fees while paused");
    }

    // S: removeStrategy of the only weighted strategy divides by zero
    function test_S_removeOnlyWeightedStrategyReverts() public {
        RCAavePool pool2 = new RCAavePool(token);
        StrategySupplyAAVEv3 strat2 = new StrategySupplyAAVEv3(address(this), address(token), address(pool2));
        strat2.transferOwnership(address(vault));
        vault.addStrategy(IStrategy(address(strat2)));
        vm.expectRevert(); // panic 0x12 division by zero in _allocateAssets
        vault.removeStrategy(0);
    }

    // S: maxDeposit checked against msg.sender balance, not receiver
    function test_S_maxDepositByReceiver() public {
        vault.setMaxDeposit(150e18);
        address d = address(0xD00D);
        address other = address(0xCAFE);
        token.mint(d, 400e18);
        vm.startPrank(d);
        token.approve(address(vault), type(uint256).max);
        vault.deposit(150e18, other);
        vault.deposit(150e18, other); // limit never sees `other`'s balance
        vm.stopPrank();
        assertGt(vault.convertToAssets(vault.balanceOf(other)), 299e18);
    }

    // S: emptying the whitelist opens the vault to everybody
    function test_S_emptyWhitelistOpensVault() public {
        vault.enableAccount(user, true);
        assertFalse(vault.isAccountEnabled(attacker));
        vault.enableAccount(user, false);
        assertTrue(vault.isAccountEnabled(attacker));
    }
}
