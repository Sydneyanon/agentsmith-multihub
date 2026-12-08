// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;
import {Asserts} from "@chimera/Asserts.sol";
import {Setup} from "./Setup.sol";
import {LoanStatus} from "contracts/interfaces/ILoans.sol";

abstract contract Properties is Setup, Asserts {
    // ───────── account ids (contracts/interfaces/Accounts.sol) ─────────
    uint8 internal constant A_CASH = 100;
    uint8 internal constant A_BPR_RECV = 101;
    uint8 internal constant A_BINT_RECV = 102;
    uint8 internal constant A_BMISC_RECV = 103;
    uint8 internal constant A_INV_PRIN_REPAID = 150;
    uint8 internal constant A_INV_INT_PAID = 151;
    uint8 internal constant A_SVC_FEE_PAID = 152;
    uint8 internal constant A_ORIG_FEE_PAID = 153;
    uint8 internal constant A_SVC_MISC_PAID = 154;
    uint8 internal constant A_UNFUNDED = 200;
    uint8 internal constant A_CLEARING = 201;
    uint8 internal constant A_INV_PRIN_PAYABLE = 202;
    uint8 internal constant A_INV_INT_PAYABLE = 203;
    uint8 internal constant A_SVC_FEE_PAYABLE = 204;
    uint8 internal constant A_ORIG_FEE_PAYABLE = 205;
    uint8 internal constant A_UNALLOC_INT = 206;
    uint8 internal constant A_SVC_MISC_PAYABLE = 207;
    uint8 internal constant A_SVC_ADJ = 208;
    uint8 internal constant A_BPR_REPAID = 250;
    uint8 internal constant A_BINT_PAID = 251;
    uint8 internal constant A_BMISC_PAID = 252;

    // ───────── ghosts (written by TargetFunctions) ─────────
    mapping(uint64 => bool) internal ghost_forged; // createLedgerEntries touched this loan
    mapping(uint64 => int256) internal ghost_commitment; // principal at create
    mapping(uint64 => int256) internal ghost_borrowerNetPaid; // pay - refunds
    bool internal ghost_navMismatch; // H3
    bool internal ghost_navPanic; // H2
    bool internal ghost_cycleDirty; // valuation input changed while a NAV cycle was open
    bool internal ghost_priceDiluted; // approval moved share price against existing holders
    bool internal ghost_staleApproval; // approval succeeded on a stale / mismatched NAV
    bool internal ghost_wrongRecipient; // investorWithdraw paid someone other than owner/unlocker
    bool internal ghost_spenderOverdraw; // TrustedSpender moved more than the route allowance
    uint256 internal ghost_tsAllowance;
    uint256 internal ghost_tsSpent;
    mapping(address => uint256) internal ghost_redeemApproved; // assets approved for controller
    mapping(address => uint256) internal ghost_redeemPaid; // assets claimed by controller
    mapping(address => uint256) internal ghost_depositSharesApproved;
    mapping(address => uint256) internal ghost_depositSharesDelivered;

    // ───────── helpers ─────────
    function _bal(uint64 id, uint8 acc) internal view returns (int256) {
        return int256(loans.accountBalances((uint72(id) << 8) | uint72(acc)));
    }

    function _netPayable(uint64 id, uint8 payableAcc, uint8 paidAcc) internal view returns (int256) {
        return -_bal(id, payableAcc) - _bal(id, paidAcc);
    }

    function _loanCount() internal view returns (uint64) {
        return loans.loanCount();
    }

    function _status(uint64 id) internal view returns (LoanStatus s) {
        (s, , , , ) = loans.data(id);
    }

    // ═════════════════ hypotheses first ═════════════════

    /// promise A01
    /// H1: per-loan cash always covers what is already owed to the investor and the originator (honest flows only).
    function property_cash_covers_investor_and_originator() public view returns (bool) {
        uint64 n = _loanCount();
        for (uint64 id = 1; id <= n; ++id) {
            if (ghost_forged[id]) continue;
            int256 owed = _netPayable(id, A_INV_INT_PAYABLE, A_INV_INT_PAID) +
                _netPayable(id, A_BPR_REPAID, A_INV_PRIN_REPAID) +
                _netPayable(id, A_ORIG_FEE_PAYABLE, A_ORIG_FEE_PAID);
            if (_bal(id, A_CASH) < owed) return false;
        }
        return true;
    }

    /// promise G11
    /// H2: no ledger state of a single loan makes updateNav revert with an arithmetic panic.
    function property_nav_never_panics() public view returns (bool) {
        return !ghost_navPanic;
    }

    /// promise A06
    /// H3: a finalized NAV equals a fresh one-shot valuation when no valuation input changed mid-cycle.
    function property_nav_matches_snapshot() public view returns (bool) {
        return !ghost_navMismatch;
    }

    // ═════════════════ library promises ═════════════════

    /// promise A01
    /// Loans custody: token balance equals the sum of per-loan CASH accounts (no donation path in this harness).
    function property_loans_cash_solvency() public view returns (bool) {
        int256 sum;
        uint64 n = _loanCount();
        for (uint64 id = 1; id <= n; ++id) sum += _bal(id, A_CASH);
        return int256(usdc.balanceOf(address(loans))) == sum;
    }

    /// promise X01
    /// Double-entry: every loan's accounts sum to zero.
    function property_ledger_zero_sum() public view returns (bool) {
        uint8[21] memory accs = [
            A_CASH, A_BPR_RECV, A_BINT_RECV, A_BMISC_RECV, A_INV_PRIN_REPAID, A_INV_INT_PAID, A_SVC_FEE_PAID,
            A_ORIG_FEE_PAID, A_SVC_MISC_PAID, A_UNFUNDED, A_CLEARING, A_INV_PRIN_PAYABLE, A_INV_INT_PAYABLE,
            A_SVC_FEE_PAYABLE, A_ORIG_FEE_PAYABLE, A_UNALLOC_INT, A_SVC_MISC_PAYABLE, A_SVC_ADJ, A_BPR_REPAID,
            A_BINT_PAID, A_BMISC_PAID
        ];
        uint64 n = _loanCount();
        for (uint64 id = 1; id <= n; ++id) {
            int256 s;
            for (uint256 k; k < accs.length; ++k) s += _bal(id, accs[k]);
            if (s != 0) return false;
        }
        return true;
    }

    /// promise L05
    /// Bad debt is not silently shifted onto investors: a loan's investor claims stay cash-backed (same check as H1,
    /// stated for terminal/charged-off loans where the residual is final).
    function property_terminal_loans_investor_backed() public view returns (bool) {
        uint64 n = _loanCount();
        for (uint64 id = 1; id <= n; ++id) {
            if (ghost_forged[id]) continue;
            LoanStatus s = _status(id);
            if (s != LoanStatus.ChargedOff && s != LoanStatus.Closed && s != LoanStatus.FullyPaid) continue;
            int256 owed = _netPayable(id, A_INV_INT_PAYABLE, A_INV_INT_PAID) +
                _netPayable(id, A_BPR_REPAID, A_INV_PRIN_REPAID);
            if (_bal(id, A_CASH) < owed) return false;
        }
        return true;
    }

    /// promise L06
    /// Borrower debt is only cleared by real repayment: cleared principal+interest+misc <= net amount the borrower paid.
    function property_debt_cleared_only_by_payment() public view returns (bool) {
        uint64 n = _loanCount();
        for (uint64 id = 1; id <= n; ++id) {
            if (ghost_forged[id]) continue;
            int256 cleared = -(_bal(id, A_BPR_REPAID) + _bal(id, A_BINT_PAID) + _bal(id, A_BMISC_PAID));
            if (cleared > ghost_borrowerNetPaid[id]) return false;
        }
        return true;
    }

    /// promise G04
    /// Funding is single-shot and exact: investor principal payable is 0 or exactly the commitment.
    function property_fund_exact_commitment() public view returns (bool) {
        uint64 n = _loanCount();
        for (uint64 id = 1; id <= n; ++id) {
            if (ghost_forged[id]) continue;
            int256 funded = -_bal(id, A_INV_PRIN_PAYABLE);
            if (funded != 0 && funded != ghost_commitment[id]) return false;
        }
        return true;
    }

    /// promise A01
    /// Vault: aggregate pending deposits equal the sum over controllers (all controllers are actors here).
    function property_vault_pending_sum() public view returns (bool) {
        uint256 s;
        for (uint256 i; i < actors.length; ++i) s += vault.pendingDepositAssets(actors[i]);
        return s == vault.totalPendingDepositAssets();
    }

    /// promise A01
    /// Vault: aggregate claimable redemptions equal the sum over controllers.
    function property_vault_claimable_redeem_sum() public view returns (bool) {
        uint256 s;
        for (uint256 i; i < actors.length; ++i) s += vault.claimableRedeemAssets(actors[i]);
        return s == vault.totalClaimableRedeemAssets();
    }

    /// promise A01
    /// Vault: idle USDC always backs reserved investor assets (no rescue in the action set).
    function property_vault_asset_backing() public view returns (bool) {
        return usdc.balanceOf(address(vault)) >= vault.totalPendingDepositAssets() + vault.totalClaimableRedeemAssets();
    }

    /// promise A01
    /// Vault: share balance backs claimable deposit shares plus pending redeem shares.
    function property_vault_share_backing() public view returns (bool) {
        uint256 s;
        for (uint256 i; i < actors.length; ++i) {
            s += vault.claimableDepositShares(actors[i]) + vault.pendingRedeemShares(actors[i]);
        }
        return share.balanceOf(address(vault)) >= s;
    }

    /// promise A03
    /// Paired emptiness of claimable pools (a non-empty half can never be claimed).
    function property_claimable_pairs() public view returns (bool) {
        for (uint256 i; i < actors.length; ++i) {
            address c = actors[i];
            if ((vault.claimableDepositAssets(c) == 0) != (vault.claimableDepositShares(c) == 0)) return false;
            if ((vault.claimableRedeemAssets(c) == 0) != (vault.claimableRedeemShares(c) == 0)) return false;
        }
        return true;
    }

    /// promise A03
    /// One NFT per loan; curated NAV list is a bijection with its index.
    function property_nft_supply_and_nav_list() public view returns (bool) {
        if (nft.totalSupply() != uint256(_loanCount())) return false;
        uint256 len = vault.navLoanCount();
        for (uint256 i; i < len; ++i) {
            uint64 id = vault.navLoanIdAt(i);
            if (!vault.isInNav(id)) return false;
            for (uint256 j = i + 1; j < len; ++j) if (vault.navLoanIdAt(j) == id) return false;
        }
        return true;
    }

    /// promise G08
    /// Claims never exceed what approval granted, and a fully drained pool paid exactly what was approved.
    function property_claims_match_approvals() public view returns (bool) {
        for (uint256 i; i < actors.length; ++i) {
            address c = actors[i];
            if (ghost_redeemPaid[c] > ghost_redeemApproved[c]) return false;
            if (vault.claimableRedeemAssets(c) == 0 && ghost_redeemPaid[c] != ghost_redeemApproved[c]) return false;
            if (ghost_depositSharesDelivered[c] > ghost_depositSharesApproved[c]) return false;
            if (vault.claimableDepositShares(c) == 0 && ghost_depositSharesDelivered[c] != ghost_depositSharesApproved[c]) {
                return false;
            }
        }
        return true;
    }

    /// promise P01
    /// Approvals round in the vault's favour: nav/supply never decreases across approveDeposit / approveRedemption.
    function property_approval_rounding_favours_vault() public view returns (bool) {
        return !ghost_priceDiluted;
    }

    /// promise A02
    /// No depositor can make others receive fewer shares/assets than paid: price per share is not diluted by any
    /// approval and NAV per share stays above zero once bootstrapped.
    function property_share_price_not_diluted() public view returns (bool) {
        if (ghost_priceDiluted) return false;
        return vault.lastNav() > 0;
    }

    /// promise D01
    /// 6-decimal asset vs 18-decimal shares: approving a non-zero deposit never mints 0 shares (enforced) and a
    /// redemption of all approved shares never pays more USDC than the vault holds idle.
    function property_decimals_redemption_backed() public view returns (bool) {
        return usdc.balanceOf(address(vault)) >= vault.totalClaimableRedeemAssets();
    }

    /// promise O01
    /// Share pricing only uses a fresh NAV (age, holdings nonce, calculator version).
    function property_no_stale_nav_approval() public view returns (bool) {
        return !ghost_staleApproval;
    }

    /// promise G01
    /// investorWithdraw pays only the NFT owner (or the unlocker for locked loans).
    function property_investor_withdraw_recipient() public view returns (bool) {
        return !ghost_wrongRecipient;
    }

    /// promise G02
    /// TrustedSpender never moves more than the route allowance; LoansExchange never custodies tokens or NFTs.
    function property_no_unauthorised_movement() public view returns (bool) {
        if (ghost_spenderOverdraw) return false;
        return usdc.balanceOf(address(exchange)) == 0 && nft.balanceOf(address(exchange)) == 0;
    }

    /// promise X01
    /// LoansExchange is non-custodial at rest.
    function property_exchange_noncustodial() public view returns (bool) {
        return usdc.balanceOf(address(exchange)) == 0 && nft.balanceOf(address(exchange)) == 0;
    }
}
