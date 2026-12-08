// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;
// AI harness (reviewer A): properties over the real V4Vault / V4Oracle / LiquidationEscrow / HookLeaseController.
// No claims were proven in step 1, so no property carries a `/// claim` tag.
import {Asserts} from "@chimera/Asserts.sol";
import {Setup} from "./Setup.sol";
import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";
import {PoolId, PoolIdLibrary} from "@uniswap/v4-core/src/types/PoolId.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {StateLibrary} from "@uniswap/v4-core/src/libraries/StateLibrary.sol";
import {FullMath} from "@uniswap/v4-core/src/libraries/FullMath.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";

abstract contract Properties is Setup, Asserts {
    using PoolIdLibrary for PoolKey;

    // more ghosts (wrapper-maintained)
    uint256 internal ghost_lendRateDropWithoutLiquidation; // A02 / L05
    uint256 internal ghost_lastLendRateX96;
    uint256 internal ghost_unauthorizedAdminSuccess; // G01
    uint256 internal ghost_actorGainedWithoutCost; // G08: an ERC4626 round trip returned more than paid
    uint256 internal ghost_escrowUnderpaid; // G08: escrow claim paid less than claimable
    uint256 internal ghost_leaseRefundUnderpaid; // G08
    uint256 internal ghost_zeroActionBlocked; // G11: a zero-value user action bricked a later core call
    uint256 internal ghost_capBreached; // G04
    uint256 internal constant GAS_CAP = 8_000_000;

    /// v1.5: guard = the oracle's freshness guard. When it is closed (stale feed) price-reading
    /// properties are vacuous; when it approves (K06) every guarded read must succeed.
    function guardActive() public view returns (bool) {
        if (block.timestamp - feedB.updatedAt() > 1 days) return false;
        // second oracle guard: pool spot within maxPoolPriceDifference (10%) of the feed; use 9% for margin
        (uint160 cur,,,) = StateLibrary.getSlot0(poolManager, vaultPoolKey.toId());
        uint256 spot = FullMath.mulDiv(cur, cur, 1 << 96);
        // pool price is token1 (B) per token0 (A) = 1 / (feed price of B in A)
        uint256 feedX96 = FullMath.mulDiv(1e8, 1 << 96, uint256(feedB.answer()));
        uint256 diff = spot > feedX96 ? spot - feedX96 : feedX96 - spot;
        return diff * 100 <= feedX96 * 9;
    }

    function _feedSqrtPriceX96() internal view returns (uint160) {
        return uint160(Math.sqrt(FullMath.mulDiv(1e8, 1 << 192, uint256(feedB.answer()))));
    }

    // ---------------------------------------------------------------- vault accounting

    /// Vault solvency: cash + outstanding debt covers what lenders are owed (ceil-rounded, 1 wei per loan slack).
    /// promise A01
    function property_A01_vault_balance_plus_debt_covers_lent() public returns (bool) {
        (uint256 debt, uint256 lent, uint256 balance,,,) = vault.vaultInfo();
        return balance + debt + ghost_tokenIds.length + 1 >= lent;
    }

    /// Reported lender TVL never exceeds what the vault actually holds plus what borrowers owe it.
    /// promise A06
    function property_A06_totalAssets_backed() public returns (bool) {
        (uint256 debt,, uint256 balance,,,) = vault.vaultInfo();
        return vault.totalAssets() <= balance + debt + 1;
    }

    /// Sum of per-loan debts (each rounded up) stays within the global debt plus one wei per loan.
    /// promise X03
    /// promise P01
    function property_X03_loan_debts_sum_le_global() public returns (bool) {
        (uint256 debt,,,,,) = vault.vaultInfo();
        uint256 sum;
        uint256 n;
        for (uint256 i = 0; i < ghost_tokenIds.length; i++) {
            uint256 id = ghost_tokenIds[i];
            if (vault.ownerOf(id) == address(0)) continue;
            (uint256 d,,,,) = _loanInfo(id);
            sum += d;
            n++;
        }
        return sum <= debt + n + 1;
    }

    /// Exactly one record per custodied position: the vault holds the NFT iff it has a loan owner for it.
    /// promise A03
    /// promise X01
    function property_A03_one_record_per_position() public returns (bool) {
        for (uint256 i = 0; i < ghost_tokenIds.length; i++) {
            uint256 id = ghost_tokenIds[i];
            bool held = _ownerOfNft(id) == address(vault);
            bool recorded = vault.ownerOf(id) != address(0);
            if (held != recorded) return false;
        }
        uint256 loans;
        for (uint256 i = 0; i < actors.length; i++) {
            loans += vault.loanCount(actors[i]);
        }
        uint256 held2;
        for (uint256 i = 0; i < ghost_tokenIds.length; i++) {
            if (_ownerOfNft(ghost_tokenIds[i]) == address(vault)) held2++;
        }
        return loans == held2;
    }

    /// Caps checked after every path that can grow them (v1.4): a deposit/mint/borrow that succeeded never
    /// leaves lent/debt above the configured global limit (an admin lowering a limit below state is not a breach).
    /// promise G04
    function property_G04_global_caps() public returns (bool) {
        return ghost_capBreached == 0;
    }

    /// A borrow that succeeded never left its loan with debt above collateral value.
    /// promise L01
    function property_L01_borrow_keeps_health() public returns (bool) {
        return ghost_lastBorrowHealthViolations == 0;
    }

    /// Debt never falls by more than what the payer actually paid in (liquidation excluded).
    /// promise L06
    function property_L06_debt_only_reduced_by_payment() public returns (bool) {
        return ghost_debtDroppedWithoutRepay == 0;
    }

    /// An unhealthy loan (guard open) whose liquidator can pay is never refused.
    /// promise L02
    function property_L02_unhealthy_liquidatable() public returns (bool) {
        if (!guardActive()) return true;
        return ghost_liquidationBlocked == 0;
    }

    /// Converse: a healthy loan is never liquidated.
    /// promise L02
    function property_L02_healthy_not_liquidated() public returns (bool) {
        return ghost_liquidateHealthyAccepted == 0;
    }

    /// The lender exchange rate only goes down in a liquidation that wrote off bad debt.
    /// promise A02
    /// promise L05
    function property_A02_lend_rate_monotone() public returns (bool) {
        return ghost_lendRateDropWithoutLiquidation == 0;
    }

    /// Admin setters called by a non-owner actor never succeed.
    /// promise G01
    function property_G01_admin_only() public returns (bool) {
        return ghost_unauthorizedAdminSuccess == 0;
    }

    /// Pull-escrows pay exactly the owed amount to the chosen recipient; ERC4626 round trips never pay out more than in.
    /// promise G08
    function property_G08_payouts_exact() public returns (bool) {
        return ghost_escrowUnderpaid == 0 && ghost_leaseRefundUnderpaid == 0 && ghost_actorGainedWithoutCost == 0;
    }

    /// LiquidationEscrow holds at least everything credited to known beneficiaries, per token.
    /// promise A01
    function property_A01_escrow_covers_claimable() public returns (bool) {
        uint256 sa;
        uint256 sb;
        for (uint256 i = 0; i < actors.length; i++) {
            sa += escrow.claimable(address(tokenA), actors[i]);
            sb += escrow.claimable(address(tokenB), actors[i]);
        }
        return tokenA.balanceOf(address(escrow)) >= sa && tokenB.balanceOf(address(escrow)) >= sb;
    }

    // ---------------------------------------------------------------- oracle

    /// A stale feed is never accepted for a valuation.
    /// promise O01
    function property_O01_stale_price_rejected() public returns (bool) {
        return ghost_staleReadAccepted == 0;
    }

    /// v1.5 guard form: when the freshness + pool-deviation guards approve, valuing any vault collateral must not revert.
    /// promise O01
    function property_O01_guard_open_valuation_succeeds() public returns (bool) {
        if (!guardActive()) return true;
        for (uint256 i = 0; i < ghost_tokenIds.length; i++) {
            uint256 id = ghost_tokenIds[i];
            if (vault.ownerOf(id) == address(0)) continue;
            try oracle.getValue(id, address(tokenA)) returns (uint256, uint256, uint256, uint256) {}
            catch {
                return false;
            }
        }
        return true;
    }

    // ---------------------------------------------------------------- lease controller

    /// Lease controller holds every deposit, prepaid rent, undelivered donation, refund and protocol fee it owes.
    /// promise A01
    /// promise S02
    /// promise S03
    function property_A01_lease_escrow_solvent() public returns (bool) {
        Currency c = Currency.wrap(address(tokenA));
        (,, uint256 price, uint256 rentBalance,,, uint256 pending) = lease.getPoolLeaseState(leasePoolKey.toId());
        uint256 owed = price + rentBalance + pending + lease.protocolFeesAccrued(c, FEE_RECIPIENT);
        for (uint256 i = 0; i < actors.length; i++) {
            owed += lease.refunds(c, actors[i]);
        }
        return tokenA.balanceOf(address(lease)) >= owed;
    }

    /// Minimum rent commitment never exceeds the prepaid rent that backs it.
    /// promise A01
    function property_lease_min_rent_le_balance() public returns (bool) {
        PoolId id = leasePoolKey.toId();
        (,,, uint256 rentBalance,,,) = lease.getPoolLeaseState(id);
        return lease.minimumRentRemaining(id) <= rentBalance;
    }

    // ---------------------------------------------------------------- DoS / gas

    /// Liquidation and the swap-path hook call stay under a gas cap; zero-value actions never brick later calls.
    /// promise G11
    function property_G11_gas_and_zero_actions() public returns (bool) {
        return ghost_maxGasLiquidate < GAS_CAP && ghost_zeroActionBlocked == 0;
    }

    // ---------------------------------------------------------------- helpers
    function _loanInfo(uint256 id) internal view returns (uint256 d, uint256 full, uint256 coll, uint256 cost, uint256 val) {
        try vault.loanInfo(id) returns (uint256 a, uint256 b, uint256 c, uint256 e, uint256 f) {
            return (a, b, c, e, f);
        } catch {}
    }

    function _ownerOfNft(uint256 id) internal view returns (address o) {
        (bool ok, bytes memory r) = address(posm).staticcall(abi.encodeWithSignature("ownerOf(uint256)", id));
        if (ok && r.length == 32) o = abi.decode(r, (address));
    }
}
