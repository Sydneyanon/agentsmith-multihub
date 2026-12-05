// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

import "forge-std/Test.sol";
import "../src/V3Vault.sol";

contract TestToken is ERC20 {
    uint8 private immutable dec;

    constructor(string memory n, uint8 d) ERC20(n, n) {
        dec = d;
    }

    function decimals() public view override returns (uint8) {
        return dec;
    }

    function mintTo(address to, uint256 amount) external {
        _mint(to, amount);
    }
}

contract TestOracle {
    uint256 public value;

    function setValue(uint256 v) external {
        value = v;
    }

    function getValue(uint256, address) external view returns (uint256, uint256, uint256, uint256) {
        return (value, 0, 0, 0);
    }

    function getPositionBreakdown(uint256)
        external
        pure
        returns (address, address, uint24, uint128, uint256, uint256, uint128, uint128)
    {
        return (address(0), address(0), 0, 0, 0, 0, 0, 0);
    }
}

contract TestRateModel {
    function getRatesPerSecondX96(uint256, uint256) external pure returns (uint256, uint256) {
        return (0, 0);
    }
}

contract LiquidateDeadlineTest is Test {
    V3Vault vault;
    MockPositionManager npm;
    TestToken usdc;
    TestToken token0;
    TestToken token1;
    TestOracle oracle;

    address lender = address(0x1111);
    address borrower = address(0x2222);
    address liquidator = address(0x3333);
    uint256 constant TOKEN_ID = 1;
    uint128 constant LIQ = 500e6;

    function setUp() public {
        vm.warp(1_700_000_000);
        usdc = new TestToken("USDC", 6);
        token0 = new TestToken("T0", 6);
        token1 = new TestToken("T1", 6);
        npm = new MockPositionManager();
        oracle = new TestOracle();
        vault = new V3Vault(
            "Revert Lend USDC",
            "rlUSDC",
            address(usdc),
            INonfungiblePositionManager(address(npm)),
            IInterestRateModel(address(new TestRateModel())),
            IV3Oracle(address(oracle)),
            IPermit2(address(0))
        );
        vault.setTokenConfig(address(token0), uint32(Q32() * 80 / 100), type(uint32).max);
        vault.setTokenConfig(address(token1), uint32(Q32() * 80 / 100), type(uint32).max);
        vault.setLimits(0, 1_000_000e6, 1_000_000e6, 1_000_000e6, 1_000_000e6);

        // lender supplies liquidity
        usdc.mintTo(lender, 1000e6);
        vm.startPrank(lender);
        usdc.approve(address(vault), 1000e6);
        vault.deposit(1000e6, lender);
        vm.stopPrank();

        // borrower deposits a position (backed by real token0/token1 held by the position manager)
        npm.mintPosition(borrower, TOKEN_ID, address(token0), address(token1), LIQ);
        token0.mintTo(address(npm), LIQ);
        token1.mintTo(address(npm), LIQ);
        oracle.setValue(1000e6);
        vm.startPrank(borrower);
        vault.create(TOKEN_ID, borrower);
        vault.borrow(TOKEN_ID, 700e6);
        vm.stopPrank();

        // price drops: position worth 700 USDC, collateral 560 < debt 700 -> liquidatable
        oracle.setValue(700e6);

        usdc.mintTo(liquidator, 1000e6);
        vm.prank(liquidator);
        usdc.approve(address(vault), type(uint256).max);
    }

    function Q32() internal pure returns (uint256) {
        return 2 ** 32;
    }

    /// Liquidator signs at t0 with a 60s deadline; the tx is held by a builder and only included at t0+30.
    /// The vault ignores the liquidator's deadline and hands block.timestamp to decreaseLiquidity, so the
    /// position manager's deadline check is a no-op: any inclusion time passes.
    function test_liquidateDeadlineIsBlockTimestamp() public {
        uint256 signedAt = vm.getBlockTimestamp();
        uint256 userDeadline = signedAt + 60;

        vm.warp(signedAt + 30);

        IVault.LiquidateParams memory p = IVault.LiquidateParams({
            tokenId: TOKEN_ID,
            amount0Min: 0,
            amount1Min: 0,
            recipient: liquidator,
            permitData: "",
            deadline: userDeadline
        });

        vm.prank(liquidator);
        (uint256 a0, uint256 a1) = vault.liquidate(p);

        // liquidation happened (collateral removed from the position and sent to the liquidator)
        assertEq(npm.decreaseCount(), 1);
        assertEq(token0.balanceOf(liquidator), a0);
        assertEq(token1.balanceOf(liquidator), a1);

        uint256 deadlineSeenByPositionManager = npm.lastDecreaseDeadline();
        uint256 executedAt = vm.getBlockTimestamp();
        // the deadline enforced on the liquidity removal is "now", not the liquidator's deadline
        assertEq(deadlineSeenByPositionManager, executedAt);
        assertTrue(deadlineSeenByPositionManager != userDeadline);
    }

    /// Sanity (passes on both versions): an unhealthy loan is fully liquidated within the deadline.
    function test_liquidationClearsLoan() public {
        IVault.LiquidateParams memory p = IVault.LiquidateParams({
            tokenId: TOKEN_ID,
            amount0Min: 0,
            amount1Min: 0,
            recipient: liquidator,
            permitData: "",
            deadline: vm.getBlockTimestamp() + 60
        });
        vm.prank(liquidator);
        vault.liquidate(p);
        (uint256 debt,,,,) = vault.loanInfo(TOKEN_ID);
        assertEq(debt, 0);
        assertEq(token0.balanceOf(liquidator), uint256(LIQ));
    }
}
