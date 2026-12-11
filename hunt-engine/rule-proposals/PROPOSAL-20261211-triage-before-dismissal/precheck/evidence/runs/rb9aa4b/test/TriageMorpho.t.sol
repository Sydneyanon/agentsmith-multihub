// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {ERC1967Proxy} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";
import {Vault} from "../../contracts/core/Vault.sol";
import {VaultBase} from "../../contracts/core/VaultBase.sol";
import {IStrategy} from "../../contracts/interfaces/core/IStrategy.sol";
import {WETH} from "../../contracts/mocks/WETH.sol";
import {StrategySupplyMorpho} from "../../contracts/core/strategies/StrategySupplyMorpho.sol";
import {MorphoCopy} from "./MorphoCopy.sol";
import {IrmMock} from "@morpho-org/morpho-blue/src/mocks/IrmMock.sol";
import {OracleMock as MOracle} from "@morpho-org/morpho-blue/src/mocks/OracleMock.sol";
import {MarketParams, Id} from "@morpho-org/morpho-blue/src/interfaces/IMorpho.sol";
import {MarketParamsLib} from "@morpho-org/morpho-blue/src/libraries/MarketParamsLib.sol";
import {TToken} from "./TriageHelpers.sol";

contract TriageMorphoTest is Test {
    using MarketParamsLib for MarketParams;

    MorphoCopy morpho;
    TToken loan;
    TToken coll;
    MarketParams params;
    StrategySupplyMorpho strat;
    Vault vault;
    address A = address(0xA);
    address B = address(0xB);
    address lender = address(0xC);
    address borrower = address(0xD);

    function setUp() public {
        morpho = new MorphoCopy(address(this));
        loan = new TToken();
        coll = new TToken();
        IrmMock irm = new IrmMock();
        MOracle oracle = new MOracle();
        oracle.setPrice(1e36);
        morpho.enableIrm(address(irm));
        morpho.enableLltv(0.9e18);
        params = MarketParams(address(loan), address(coll), address(oracle), address(irm), 0.9e18);
        morpho.createMarket(params);
        Id id = params.id();

        strat = new StrategySupplyMorpho(address(this), address(loan), address(morpho), id);
        WETH weth = new WETH();
        Vault impl = new Vault();
        vault = Vault(
            payable(
                address(
                    new ERC1967Proxy(
                        address(impl),
                        abi.encodeCall(Vault.initialize, (address(this), "V", "V", address(loan), IStrategy(address(strat)), address(weth)))
                    )
                )
            )
        );
        strat.transferOwnership(address(vault));

        // other market participants
        loan.mint(lender, 10_000e18);
        vm.startPrank(lender);
        loan.approve(address(morpho), type(uint256).max);
        morpho.supply(params, 10_000e18, 0, lender, "");
        vm.stopPrank();

        loan.mint(A, 1000e18);
        loan.mint(B, 1e18);
        vm.prank(A);
        loan.approve(address(vault), type(uint256).max);
        vm.prank(B);
        loan.approve(address(vault), type(uint256).max);
    }

    // r2380aa-s11 / r3c5bb0-s03 / reda011-s12 / rb9aa4b-s05 / r2380aa-s07:
    // StrategySupplyMorpho._undeploy picks the "withdraw all shares" branch from stale totals and
    // StrategySupplyBase.undeploy returns `amount` instead of the amount withdrawn: the excess is left idle in the
    // Vault (outside totalAssets) and the remaining holder's assets are gone.
    function test_triage_morphoStaleFullExitStrandsOtherHolder() public {
        vm.prank(A);
        vault.deposit(1000e18, A);
        vm.prank(B);
        vault.deposit(0.5e18, B);

        coll.mint(borrower, 100_000e18);
        vm.startPrank(borrower);
        coll.approve(address(morpho), type(uint256).max);
        morpho.supplyCollateral(params, 100_000e18, borrower, "");
        morpho.borrow(params, 8000e18, 0, borrower, borrower);
        vm.stopPrank();

        vm.warp(block.timestamp + 1 days); // nobody touches the market for a day

        uint256 bValueBefore = vault.convertToAssets(vault.balanceOf(B));
        emit log_named_uint("B value before A exits", bValueBefore);
        assertGt(bValueBefore, 0.5e18);

        uint256 aShares = vault.balanceOf(A);
        vm.prank(A);
        uint256 aGot = vault.redeem(aShares, A, A);
        emit log_named_uint("A received", aGot);

        uint256 idle = loan.balanceOf(address(vault));
        emit log_named_uint("left idle in vault", idle);
        emit log_named_uint("vault totalAssets after", vault.totalAssets());
        emit log_named_uint("B value after", vault.convertToAssets(vault.balanceOf(B)));

        assertGt(idle, 0.5e18, "B's assets stranded in the vault");
        assertEq(vault.totalAssets(), 0, "strategy emptied");
        assertGt(vault.balanceOf(B), 0);

        // B cannot get anything back
        uint256 bShares = vault.balanceOf(B);
        vm.prank(B);
        vm.expectRevert(VaultBase.NoAssetsToWithdraw.selector);
        vault.redeem(bShares, B, B);

        // and the vault no longer accepts deposits (shares > 0, assets == 0)
        loan.mint(A, 1e18);
        vm.prank(A);
        vm.expectRevert(VaultBase.InvalidAssetsState.selector);
        vault.deposit(1e18, A);
    }
}
