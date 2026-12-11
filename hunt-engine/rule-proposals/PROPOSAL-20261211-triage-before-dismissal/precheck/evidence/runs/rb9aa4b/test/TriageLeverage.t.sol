// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {ERC1967Proxy} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";
import {Vault} from "../../contracts/core/Vault.sol";
import {IStrategy} from "../../contracts/interfaces/core/IStrategy.sol";
import {IVault} from "../../contracts/interfaces/core/IVault.sol";
import {IOracle} from "../../contracts/interfaces/core/IOracle.sol";
import {WETH} from "../../contracts/mocks/WETH.sol";
import {MockFlashLender} from "../../contracts/mocks/ERC3156FlashLender.sol";
import {UniV3RouterMock} from "../../contracts/mocks/UniV3RouterMock.sol";
import {AaveV3PoolMock} from "../../contracts/mocks/AAVE3PoolMock.sol";
import {OracleMock} from "../../contracts/mocks/OracleMock.sol";
import {StrategyLeverageAAVEv3} from "../../contracts/core/strategies/StrategyLeverageAAVEv3.sol";
import {StrategyLeverage} from "../../contracts/core/strategies/StrategyLeverage.sol";
import {UseUnifiedSwapper} from "../../contracts/core/hooks/swappers/UseUnifiedSwapper.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {TToken} from "./TriageHelpers.sol";

contract TriageLeverageTest is Test {
    TToken debt;
    TToken coll;
    MockFlashLender lender;
    UniV3RouterMock router;
    AaveV3PoolMock aave;
    OracleMock oracle;
    StrategyLeverageAAVEv3 strat;
    Vault vault;
    address user = address(0x1111);
    address user2 = address(0x2222);
    address treasury = address(0x7777);

    function setUp() public {
        debt = new TToken();
        coll = new TToken();
        lender = new MockFlashLender(IERC20(address(debt)));
        lender.setFlashLoanFee(0);
        debt.mint(address(lender), 100_000e18);
        router = new UniV3RouterMock(IERC20(address(debt)), IERC20(address(coll)));
        router.setPrice(1e9);
        debt.mint(address(router), 100_000e18);
        coll.mint(address(router), 100_000e18);
        aave = new AaveV3PoolMock(IERC20(address(coll)), IERC20(address(debt)));
        debt.mint(address(aave), 100_000e18);
        oracle = new OracleMock();
        oracle.setDecimals(9);
        oracle.setLatestPrice(1e9);

        StrategyLeverageAAVEv3 impl = new StrategyLeverageAAVEv3();
        strat = StrategyLeverageAAVEv3(
            payable(
                address(
                    new ERC1967Proxy(
                        address(impl),
                        abi.encodeCall(
                            StrategyLeverageAAVEv3.initialize,
                            (address(this), address(this), address(coll), address(debt), address(oracle), address(lender), address(aave), uint8(1))
                        )
                    )
                )
            )
        );
        strat.enableRoute(
            address(coll),
            address(debt),
            UseUnifiedSwapper.RouteInfo(UseUnifiedSwapper.SwapProvider.UNIV3, address(router), 500, 0)
        );

        WETH weth = new WETH();
        Vault vimpl = new Vault();
        vault = Vault(
            payable(
                address(
                    new ERC1967Proxy(
                        address(vimpl),
                        abi.encodeCall(Vault.initialize, (address(this), "V", "V", address(debt), IStrategy(address(strat)), address(weth)))
                    )
                )
            )
        );
        strat.transferOwnership(address(vault));
        vault.setFeeReceiver(treasury);
        vault.setPerformanceFee(100e6); // 10%

        debt.mint(user, 1000e18);
        debt.mint(user2, 1000e18);
        vm.prank(user);
        debt.approve(address(vault), type(uint256).max);
        vm.prank(user2);
        debt.approve(address(vault), type(uint256).max);
    }

    function _harvest() internal {
        IVault.RebalanceCommand[] memory c = new IVault.RebalanceCommand[](1);
        c[0] = IVault.RebalanceCommand(1, "");
        vault.rebalance(c);
    }

    // Control: profit without a debt adjustment is charged the performance fee.
    function test_triage_harvestProfitCharged_control() public {
        vm.prank(user);
        vault.deposit(10e18, user);
        oracle.setLatestPrice(1.05e9);
        router.setPrice(952380952);
        _harvest();
        assertGt(vault.balanceOf(treasury), 0, "fee minted on profit");
    }

    // r3c5bb0-s09 / reda011-s09 / rb9aa4b-s09 / r2380aa-s09: same profit, but LTV is above max (governor tightened
    // the LTV band) so harvest runs _adjustDebt, returns 0 and still moves _deployedAssets: the profit is never charged.
    function test_triage_harvestAdjustHidesProfit() public {
        vm.prank(user);
        vault.deposit(10e18, user);
        strat.setLoanToValue(700e6);
        strat.setMaxLoanToValue(750e6);
        oracle.setLatestPrice(1.02e9);
        router.setPrice(980392156);
        uint256 assetsBefore = vault.totalAssets();
        (, , uint256 ltv) = strat.getPosition(IOracle.PriceOptions(0, 0));
        emit log_named_uint("ltv before harvest", ltv);
        assertGt(ltv, 750e6, "LTV above max -> adjust branch");
        _harvest();
        (, , ltv) = strat.getPosition(IOracle.PriceOptions(0, 0));
        emit log_named_uint("ltv after harvest", ltv);
        assertEq(vault.balanceOf(treasury), 0, "no fee on this harvest");
        // a later harvest with no further price move does not catch up
        _harvest();
        // only rounding dust (< 1e12 shares) is charged; ~10% of ~0.9e18 profit (~0.09e18) is never charged
        assertLt(vault.balanceOf(treasury), 1e12, "profit never charged");
        emit log_named_uint("totalAssets before harvest (incl. profit)", assetsBefore);
        emit log_named_uint("totalAssets after", vault.totalAssets());
        assertGt(assetsBefore, 10e18 + 0.5e18, "the vault did make the profit");
        assertGt(vault.totalAssets(), 10e18 + 0.5e18, "profit still in the vault after the adjustment");
    }

    // reda011-s10 / rb9aa4b-d02 / r2380aa-d04: _pendingAmount left set after undeploy is never read stale.
    function test_triage_pendingAmountNotStale() public {
        vm.prank(user);
        uint256 s1 = vault.deposit(10e18, user);
        vm.prank(user);
        vault.redeem(s1 / 2, user, user);
        uint256 ta = vault.totalAssets();
        vm.prank(user2);
        uint256 s2 = vault.deposit(3e18, user2);
        // shares for 3e18 must be priced on the fresh deploy amount, not the stale undeploy amount
        uint256 expected = (3e18 * (s1 - s1 / 2)) / ta;
        assertApproxEqRel(s2, expected, 1e15);
    }

    // r3c5bb0-s08 / reda011-s11 / rb9aa4b-s10 / r2380aa-s10: totalAssets uses maxAge 0 but every state-changing path
    // re-reads the price with maxAge and reverts when stale.
    function test_triage_stalePriceDepositsAndWithdrawalsRevert() public {
        vm.prank(user);
        vault.deposit(10e18, user);
        vm.warp(block.timestamp + 2 hours);
        assertGt(vault.totalAssets(), 0); // view uses stale price
        vm.prank(user2);
        vm.expectRevert(IOracle.PriceOutdated.selector);
        vault.deposit(1e18, user2);
        vm.prank(user);
        vm.expectRevert(IOracle.PriceOutdated.selector);
        vault.redeem(1e18, user, user);
    }

    // rb9aa4b-s11: maxSlippage is 0 by default -> deposit swap has amountOutMinimum 0; a sandwiched deposit loses value.
    function test_triage_defaultZeroSlippageDepositSandwiched() public {
        vm.prank(user);
        vault.deposit(10e18, user);
        assertEq(strat.getMaxSlippage(), 0, "default slippage protection is off");
        uint256 snap = vm.snapshot();

        // attacker moves the pool 10% before user2's deposit
        router.setPrice(0.9e9);
        vm.prank(user2);
        uint256 shares = vault.deposit(10e18, user2);
        uint256 value = vault.convertToAssets(shares);
        emit log_named_uint("user2 value after sandwiched 10e18 deposit", value);
        assertLt(value, 6e18, "deposit lost >40% of its value");

        // with slippage protection configured the same deposit reverts
        vm.revertTo(snap);
        strat.setMaxSlippage(10e6); // 1%
        router.setPrice(0.9e9);
        vm.prank(user2);
        vm.expectRevert(bytes("Mininum Out not reached"));
        vault.deposit(10e18, user2);
    }

    // reda011-d03: governor swapping the oracle re-prices the position immediately.
    function test_triage_setDebtOracleRevalues() public {
        vm.prank(user);
        vault.deposit(10e18, user);
        uint256 before = vault.totalAssets();
        OracleMock o2 = new OracleMock();
        o2.setDecimals(9);
        o2.setLatestPrice(0.9e9);
        strat.setDebtOracle(o2);
        assertLt(vault.totalAssets(), before);
    }
}
