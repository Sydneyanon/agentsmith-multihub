// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;
// hunt-engine AI harness (v4lend): properties. Ghost flags are set by TargetFunctions from values measured around each
// call (balances, loanInfo before/after); they never re-derive the vault's own math.
import {Asserts} from "@chimera/Asserts.sol";
import {Setup} from "./Setup.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";

abstract contract Properties is Setup, Asserts {
    // ---- ghost flags (true = violation observed) ----
    bool internal g_borrowLeftUnhealthy;      // L01
    bool internal g_withdrawCollLeftUnhealthy; // L01
    bool internal g_borrowWhileStale;          // O01
    bool internal g_debtChangedWithoutRepay;   // L06
    bool internal g_liquidationLeftDebt;       // L06 / X01
    bool internal g_liquidationOwnerChanged;   // X01
    bool internal g_liquidationReverted;       // L02
    bytes internal g_liquidationRevertData;
    bool internal g_nonOwnerActionSucceeded;   // G01 / G02
    bool internal g_capExceededAfterBorrow;    // G04
    bool internal g_minLoanSizeBroken;         // G04
    bool internal g_liquidatorOverpaid;        // G08 / T01 (H04)
    bool internal g_repayRoundedAgainstVault;  // P01
    bool internal g_withdrawRoundedAgainstVault; // P01
    bool internal g_lenderLossAboveMissing;    // L05
    bool internal g_ownerLiquidatedViaHelper;  // L05 (H01)
    bool internal g_helperKeptFunds;           // X02
    bool internal g_lendRateDropped;           // A02
    bool internal g_depositOverMinted;         // A02
    bool internal g_escrowClaimFailed;         // G08

    uint256 internal g_lastLendRate; // convertToAssets(1e18) after the previous wrapper

    // ---------------- helpers ----------------
    function _isTracked(uint256 id) internal view returns (bool) {
        return vault.ownerOf(id) != address(0);
    }

    function _loanHas(uint256 id, address token) internal view returns (bool) {
        (PoolKey memory k,) = posm.getPoolAndPositionInfo(id);
        return Currency.unwrap(k.currency0) == token || Currency.unwrap(k.currency1) == token;
    }

    // ---------------- properties ----------------

    /// debtSharesTotal equals the sum of all loans' debt shares, and each collateral token's totalDebtShares equals the
    /// sum over loans whose position contains it (H03)
    /// A01
    function property_debt_share_sums() public view returns (bool) {
        uint256 sum;
        uint256 sumA;
        uint256 sumB;
        for (uint256 i = 0; i < loanIds.length; i++) {
            uint256 s = vault.loans(loanIds[i]);
            sum += s;
            if (s != 0) {
                if (_loanHas(loanIds[i], address(tokenA))) sumA += s;
                if (_loanHas(loanIds[i], address(tokenB))) sumB += s;
            }
        }
        (,, uint192 tA) = vault.tokenConfigs(address(tokenA));
        (,, uint192 tB) = vault.tokenConfigs(address(tokenB));
        return vault.debtSharesTotal() == sum && uint256(tA) == sumA && uint256(tB) == sumB;
    }

    /// reported lender value (totalAssets / vaultInfo.lent) never exceeds what the vault holds plus what borrowers owe:
    /// reserves are never silently negative (H03)
    /// A06
    function property_lender_claims_backed() public view returns (bool) {
        (uint256 debt, uint256 lent, uint256 balance,,,) = vault.vaultInfo();
        if (lent != vault.totalAssets()) return false;
        if (balance != tokenA.balanceOf(address(vault))) return false;
        return lent <= balance + debt + 2;
    }

    /// a successful owner borrow / collateral withdrawal never leaves the loan unhealthy at the same oracle state
    /// L01
    function property_borrow_keeps_health() public view returns (bool) {
        return !g_borrowLeftUnhealthy && !g_withdrawCollLeftUnhealthy;
    }

    /// no new debt is admitted while the collateral token's feed is older than maxFeedAge
    /// O01
    function property_no_borrow_on_stale_price() public view returns (bool) {
        return !g_borrowWhileStale;
    }

    /// debt only moves through borrow / repay / liquidate (never through lending, swaps, price moves, transfers, admin);
    /// a liquidation always clears the loan's debt
    /// L06
    function property_debt_moves_only_by_repay() public view returns (bool) {
        return !g_debtChangedWithoutRepay && !g_liquidationLeftDebt;
    }

    /// every loan held by the vault appears exactly once, in its owner's enumeration (transferLoan / remove / liquidate)
    /// A03
    function property_one_record_per_loan() public view returns (bool) {
        uint256 listed;
        for (uint256 a = 0; a < actors.length; a++) {
            uint256 n = vault.loanCount(actors[a]);
            listed += n;
            for (uint256 j = 0; j < n; j++) {
                uint256 id = vault.loanAtIndex(actors[a], j);
                if (vault.ownerOf(id) != actors[a]) return false;
            }
        }
        uint256 tracked;
        for (uint256 i = 0; i < loanIds.length; i++) {
            if (_isTracked(loanIds[i])) tracked++;
        }
        return listed == tracked;
    }

    /// a loan reported liquidatable by loanInfo can be liquidated by a funded third party in the same state (H05)
    /// L02
    function property_unhealthy_is_liquidatable() public view returns (bool) {
        return !g_liquidationReverted;
    }

    /// borrow / remove / transferLoan / decreaseLiquidityAndCollect on a loan succeed only for its owner
    /// G01
    function property_only_owner_controls_loan() public view returns (bool) {
        return !g_nonOwnerActionSucceeded;
    }

    /// after a successful borrow: total debt <= globalDebtLimit and the loan >= minLoanSize (checked against the limits
    /// current at that moment, including after an admin lowered them)
    /// G04
    function property_borrow_caps() public view returns (bool) {
        return !g_capExceededAfterBorrow && !g_minLoanSizeBroken;
    }

    /// the liquidator never receives more than liquidationValue worth of collateral at the oracle prices of the health
    /// check, whatever swaps preceded it in the sequence (H04)
    /// G08
    function property_liquidator_payout_capped() public view returns (bool) {
        return !g_liquidatorOverpaid;
    }

    /// a swap sequence placed around a liquidation (sandwich within the pool-deviation guard) cannot make the liquidator
    /// receive more than the oracle-priced liquidationValue (same measurement as property_liquidator_payout_capped)
    /// T01
    function property_sandwich_cannot_overpay_liquidator() public view returns (bool) {
        return !g_liquidatorOverpaid;
    }

    /// LiquidationEscrow holds at least every actor's claimable surplus and claims pay out
    /// G08
    function property_escrow_solvent() public view returns (bool) {
        if (g_escrowClaimFailed) return false;
        uint256 owedA;
        uint256 owedB;
        for (uint256 a = 0; a < actors.length; a++) {
            owedA += escrow.claimable(address(tokenA), actors[a]);
            owedB += escrow.claimable(address(tokenB), actors[a]);
        }
        return tokenA.balanceOf(address(escrow)) >= owedA && tokenB.balanceOf(address(escrow)) >= owedB;
    }

    /// repay never reduces debt by more than the assets paid; withdraw/redeem never pays more than the lender's
    /// claim drops (rounding favours the vault)
    /// P01
    function property_rounding_favours_vault() public view returns (bool) {
        return !g_repayRoundedAgainstVault && !g_withdrawRoundedAgainstVault;
    }

    /// valuation and liquidation quotes never panic (overflow / division) for any loan in the vault
    /// X03
    function property_loaninfo_no_panic() public returns (bool) {
        for (uint256 i = 0; i < loanIds.length; i++) {
            if (!_isTracked(loanIds[i])) continue;
            try vault.loanInfo(loanIds[i]) returns (uint256, uint256, uint256, uint256, uint256) {}
            catch (bytes memory err) {
                if (err.length >= 4 && bytes4(err) == bytes4(0x4e487b71)) return false;
            }
        }
        return true;
    }

    /// a liquidation keeps the loan record with its owner (debt cleared, NFT still held for the owner)
    /// X01
    function property_liquidation_keeps_owner() public view returns (bool) {
        return !g_liquidationOwnerChanged;
    }

    /// lenders lose at most the shortfall that reserves could not cover in a reserve-backed liquidation
    /// L05
    function property_bad_debt_socialised_fairly() public view returns (bool) {
        return !g_lenderLossAboveMissing;
    }

    /// the loan owner never liquidates their own loan through the project's FlashloanLiquidator (V4LE-97 policy) (H01)
    /// L05
    function property_no_owner_liquidation_via_helper() public view returns (bool) {
        return !g_ownerLiquidatedViaHelper;
    }

    /// the flash-loan helper is stateless: after a successful callback it holds no asset or collateral
    /// X02
    function property_flash_helper_stateless() public view returns (bool) {
        return !g_helperKeptFunds;
    }

    /// the lender exchange rate never drops outside a loss-socialising liquidation, and a deposit never mints shares
    /// worth more than the assets paid
    /// A02
    function property_share_price_fair() public view returns (bool) {
        return !g_lendRateDropped && !g_depositOverMinted;
    }

    /// generic engine check kept: actors never hold more of the mock tokens than exists
    function property_actor_no_free_profit() public view returns (bool) {
        for (uint256 i = 0; i < actors.length; i++) {
            if (tokenA.balanceOf(actors[i]) > tokenA.totalSupply()) return false;
            if (tokenB.balanceOf(actors[i]) > tokenB.totalSupply()) return false;
        }
        return true;
    }
}
