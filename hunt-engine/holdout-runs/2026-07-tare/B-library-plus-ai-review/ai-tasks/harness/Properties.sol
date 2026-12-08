// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;
// Tare harness properties (reviewer A, step 02). Reviewer A proved no claim, so there is no `/// claim` tag.
// Every top-20 selected promise is either bound below (`/// promise <ID>`) or declared n/a in promise-coverage.json.
// Sums use ghost variables written by TargetFunctions; NAV is re-derived from raw ledger balances, not from the
// calculator, so a calculator/vault bug cannot hide itself.
import {Asserts} from "@chimera/Asserts.sol";
import {Setup} from "./Setup.sol";
import {LoanStatus} from "contracts/interfaces/ILoans.sol";
import {ValuationBucket} from "contracts/interfaces/INavCalculator.sol";

abstract contract Properties is Setup, Asserts {
    // ---------------- ghost flags (set by wrappers, never cleared) ----------------
    bool internal flagNavMismatch; // A06
    bool internal flagPredictMismatch; // X02
    bool internal flagDisburseUnfunded; // L01
    bool internal flagStaleApproval; // O01
    bool internal flagGasUpdateNav; // G11
    bool internal flagPrivilegedBypass; // G01
    bool internal flagFundBoundary; // G04
    bool internal flagWrongRecipient; // G08
    bool internal flagRoundingUser; // P01
    bool internal flagDepositorShortchanged; // A02
    bool internal flagNavMovedByUser; // T01
    bool internal flagSafeLeak; // K06
    bool internal flagSpenderRoute; // TrustedSpender route / allowance
    bool internal flagWithdrawRoute; // investorWithdraw recipient (owner / unlocker)

    // ---------------- ghost accounting ----------------
    mapping(uint64 => uint256) internal gBorrowerPaid; // cash pulled by pay()
    mapping(uint64 => uint256) internal gBorrowerRefunded; // cash returned by refundBorrower(clearing)
    mapping(uint64 => uint256) internal gFundCount;
    mapping(address => uint256) internal gDepSharesApproved;
    mapping(address => uint256) internal gDepSharesClaimed;
    mapping(address => uint256) internal gRedAssetsApproved;
    mapping(address => uint256) internal gRedAssetsClaimed;
    // NAV freshness model (O01): what an approval may rely on
    uint256 internal gNonceAtFinalize;
    uint256 internal gCfgAtFinalize;
    uint256 internal gFinalizeTime;
    bool internal gNavDirty; // a vault op that must invalidate NAV ran after the last finalize

    uint256 internal constant WAD = 1e18;
    uint256 internal constant GAS_LIMIT = 30_000_000;

    // account ids from contracts/interfaces/Accounts.sol
    uint8 internal constant A_CASH = 100;
    uint8 internal constant A_BPR = 101; // borrower principal receivable
    uint8 internal constant A_BIR = 102;
    uint8 internal constant A_BMR = 103;
    uint8 internal constant A_IPREP = 150; // investor principal repaid
    uint8 internal constant A_IIP = 151; // investor interest paid
    uint8 internal constant A_SFP = 152;
    uint8 internal constant A_OFP = 153;
    uint8 internal constant A_SMP = 154;
    uint8 internal constant A_UFC = 200; // unfunded commitment
    uint8 internal constant A_CLR = 201; // payment clearing
    uint8 internal constant A_IPP = 202; // investor principal payable
    uint8 internal constant A_IIPAY = 203; // investor interest payable
    uint8 internal constant A_SFPAY = 204;
    uint8 internal constant A_OFPAY = 205;
    uint8 internal constant A_UBIP = 206;
    uint8 internal constant A_SMPAY = 207;
    uint8 internal constant A_SADJ = 208;
    uint8 internal constant A_BPREP = 250; // borrower principal repaid
    uint8 internal constant A_BIP = 251; // borrower interest paid
    uint8 internal constant A_BMP = 252; // borrower misc fee paid

    function _bal(uint64 id, uint8 acc) internal view returns (int256) {
        return int256(loans.accountBalances((uint72(id) << 8) | uint72(acc)));
    }

    // ======================= bound promises (top 20) =======================

    /// promise A06: a NAV finalised in one call equals idle USDC - reserved + factor x sum(value of NAV loans the vault owns), re-derived here from raw ledger balances (nothing the vault does not own, nothing it owns left out).
    function property_A06_nav_matches_holdings() public view returns (bool) {
        return !flagNavMismatch;
    }

    /// promise X02: SmartAccountFactory.predictSmartAccountAddress equals the Safe the factory actually deploys (Safe 1.4.1 integration)
    function property_X02_safe_address_prediction() public view returns (bool) {
        return !flagPredictMismatch;
    }

    /// promise L01: a borrower receives principal only after the investor funded the full commitment (no unbacked disbursement)
    function property_L01_disburse_only_when_funded() public view returns (bool) {
        return !flagDisburseUnfunded;
    }

    /// promise O01: approveDeposit / approveRedemption only price off a fresh NAV (no cycle running, holdings and calculator config unchanged since finalize, age <= maxNavAge, no invalidating vault op since)
    function property_O01_approvals_use_fresh_nav() public view returns (bool) {
        return !flagStaleApproval;
    }

    /// promise L06: borrower debt is reduced only by real cash: cleared principal + interest + misc + clearing balance == paid - refunded
    function property_L06_debt_cleared_only_by_payment() public view returns (bool) {
        uint64 n = loans.loanCount();
        for (uint64 id = 1; id <= n; ++id) {
            int256 cleared = -(_bal(id, A_BPREP) + _bal(id, A_BIP) + _bal(id, A_BMP)) - _bal(id, A_CLR);
            if (cleared != int256(gBorrowerPaid[id]) - int256(gBorrowerRefunded[id])) return false;
        }
        return true;
    }

    /// promise G11: a full-list updateNav batch stays under the block gas limit at the largest list the fuzzer builds
    function property_G11_updateNav_gas_bounded() public view returns (bool) {
        return !flagGasUpdateNav;
    }

    /// promise A03: the curated NAV list is a bijection (no duplicate, index map consistent), so no loan is counted twice
    function property_A03_nav_list_bijection() public view returns (bool) {
        uint256 len = vault.navLoanCount();
        for (uint256 i; i < len; ++i) {
            uint64 id = vault.navLoanIdAt(i);
            if (!vault.isInNav(id)) return false;
            for (uint256 j = i + 1; j < len; ++j) if (vault.navLoanIdAt(j) == id) return false;
        }
        return true;
    }

    /// promise G01: privileged entry points revert for non-role callers (direct-caller checks)
    function property_G01_privileged_gated() public view returns (bool) {
        return !flagPrivilegedBypass;
    }

    /// promise G04: fund accepts only the exact commitment, once per loan
    function property_G04_fund_exact_and_single() public view returns (bool) {
        if (flagFundBoundary) return false;
        uint64 n = loans.loanCount();
        for (uint64 id = 1; id <= n; ++id) if (gFundCount[id] > 1) return false;
        return true;
    }

    /// promise G08: every payout goes to the role of record in exactly the ledgered amount (investorWithdraw -> owner or unlocker, servicer/originator withdraw, disburse -> borrower, refund -> borrower, vault claims -> receiver)
    function property_G08_payout_to_role() public view returns (bool) {
        return !flagWrongRecipient && !flagWithdrawRoute;
    }

    /// promise P01: rounding favours the vault: approval mints <= exact shares / pays <= exact assets, and claims never exceed approvals
    function property_P01_rounding_favours_vault() public view returns (bool) {
        if (flagRoundingUser) return false;
        for (uint256 i; i < actors.length; ++i) {
            address a = actors[i];
            if (gDepSharesClaimed[a] > gDepSharesApproved[a]) return false;
            if (gRedAssetsClaimed[a] > gRedAssetsApproved[a]) return false;
        }
        return true;
    }

    /// promise A01: Loans holds at least the sum of every loan's ACC_CASH (cash segregation / solvency)
    function property_A01_loans_solvent() public view returns (bool) {
        uint64 n = loans.loanCount();
        int256 sum;
        for (uint64 id = 1; id <= n; ++id) {
            int256 c = _bal(id, A_CASH);
            if (c < 0) return false;
            sum += c;
        }
        return int256(usdc.balanceOf(address(loans))) >= sum;
    }

    /// promise X01: per-loan double entry is zero-sum and the interest mirror identity holds
    function property_X01_ledger_zero_sum() public view returns (bool) {
        uint8[21] memory accs = [
            A_CASH, A_BPR, A_BIR, A_BMR, A_IPREP, A_IIP, A_SFP, A_OFP, A_SMP, A_UFC, A_CLR,
            A_IPP, A_IIPAY, A_SFPAY, A_OFPAY, A_UBIP, A_SMPAY, A_SADJ, A_BPREP, A_BIP, A_BMP
        ];
        uint64 n = loans.loanCount();
        for (uint64 id = 1; id <= n; ++id) {
            int256 s;
            for (uint256 k; k < accs.length; ++k) s += _bal(id, accs[k]);
            if (s != 0) return false;
            // specs/invariants.md 1: UNALLOCATED_BORROWER_INTEREST_PAYABLE == -(INTEREST_RECEIVABLE + INTEREST_PAID)
            // (holds because createLedgerEntries / interest refunds are not in the action set)
            if (_bal(id, A_UBIP) != -(_bal(id, A_BIR) + _bal(id, A_BIP))) return false;
        }
        return true;
    }

    /// promise A02: a depositor approved at NAV N receives shares worth at least the assets paid (minus 1 wei rounding)
    function property_A02_depositor_not_shortchanged() public view returns (bool) {
        return !flagDepositorShortchanged && share.totalSupply() >= 1e18;
    }

    /// promise T01: no user action (request, cancel, claim, donation, exchange, NFT move) moves lastNav; only updateNav and the manager approvals do, so nobody can front-run another request's price
    function property_T01_user_cannot_move_price() public view returns (bool) {
        return !flagNavMovedByUser;
    }

    /// promise D01: USDC (6 dp) <-> share (18 dp) conversion round trip never gains and loses at most 1 wei
    function property_D01_decimals_roundtrip() public view returns (bool) {
        if (vault.lastNav() == 0) return true;
        uint256 a = 1e6;
        uint256 s = vault.convertToShares(a);
        uint256 back = vault.convertToAssets(s);
        return back <= a && a - back <= 1;
    }

    // ======================= supporting properties (not in the top 20) =======================

    /// supporting (A01 family): vault reserve counters equal the sum over controllers
    function property_vault_reserve_sums() public view returns (bool) {
        uint256 p; uint256 c;
        for (uint256 i; i < actors.length; ++i) {
            p += vault.pendingDepositAssets(actors[i]);
            c += vault.claimableRedeemAssets(actors[i]);
        }
        return p == vault.totalPendingDepositAssets() && c == vault.totalClaimableRedeemAssets();
    }

    /// promise G02: vault USDC covers pending deposits + approved redemptions; vault shares cover claimable deposits + pending redeems
    function property_vault_backing() public view returns (bool) {
        if (usdc.balanceOf(address(vault)) < vault.totalPendingDepositAssets() + vault.totalClaimableRedeemAssets()) return false;
        uint256 s;
        for (uint256 i; i < actors.length; ++i) s += vault.claimableDepositShares(actors[i]) + vault.pendingRedeemShares(actors[i]);
        return share.balanceOf(address(vault)) >= s;
    }

    /// rule K02 (cap after every path): portfolioFactor <= maxPortfolioFactor after every path (incl. lowering the cap)
    function property_portfolio_factor_capped() public view returns (bool) {
        return calc.portfolioFactor() <= calc.maxPortfolioFactor();
    }

    /// rule K06 (guard covers every value-moving argument): while the TrustedCalls / TrustedSpender guards are active (not paused), Safe USDC and loan NFTs only leave to allowlisted routes or into the protocol, never to another address
    function property_K06_safe_outflow_allowlisted() public view returns (bool) {
        if (tcalls.paused() && tspender.paused()) return true;
        return !flagSafeLeak && !flagSpenderRoute;
    }

    /// supporting (specs/invariants.md 5, 9): the exchange and TrustedSpender never custody tokens; one NFT per loan
    function property_noncustodial_and_nft_supply() public view returns (bool) {
        if (usdc.balanceOf(address(exchange)) != 0 || nft.balanceOf(address(exchange)) != 0) return false;
        if (usdc.balanceOf(address(tspender)) != 0) return false;
        return nft.totalSupply() == loans.loanCount();
    }

    /// supporting (specs/invariants.md 6): an idle NAV state has no partial accumulator
    function property_nav_idle_state() public view returns (bool) {
        if (vault.navStart() != 0) return true;
        return vault.navCursor() == 0 && vault.pendingNav() == 0;
    }

    // ======================= helpers shared with TargetFunctions =======================

    /// independent re-derivation of NavCalculator.getLoansValue for one loan (raw ledger balances)
    function _loanValue(uint64 id) internal view returns (uint256) {
        int256 outP = -_bal(id, A_IPP) - _bal(id, A_IPREP);
        int256 wP = -_bal(id, A_BPREP) - _bal(id, A_IPREP);
        int256 wI = -_bal(id, A_IIPAY) - _bal(id, A_IIP);
        int256 collected = wP + wI;
        if (collected < 0) collected = 0;
        int256 unret = outP - wP;
        if (unret < 0) unret = 0;
        (LoanStatus st,,, uint48 due,) = loans.data(id);
        return (uint256(unret) * _factor(st, due)) / WAD + uint256(collected);
    }

    function _factor(LoanStatus st, uint48 due) internal view returns (uint256) {
        if (st == LoanStatus.Active) {
            ValuationBucket b = ValuationBucket.Current;
            if (due != 0 && block.timestamp > due) {
                uint256 dpd = (block.timestamp - due) / 1 days;
                if (dpd > 120) b = ValuationBucket.DQ120;
                else if (dpd > 90) b = ValuationBucket.DQ90;
                else if (dpd > 60) b = ValuationBucket.DQ60;
                else if (dpd > 30) b = ValuationBucket.DQ30;
            }
            return calc.discountFactors(b);
        }
        if (st == LoanStatus.ChargedOff) return calc.discountFactors(ValuationBucket.ChargedOff);
        if (st == LoanStatus.Closed) return calc.discountFactors(ValuationBucket.Closed);
        if (st == LoanStatus.Cancelled) return calc.discountFactors(ValuationBucket.Cancelled);
        return WAD;
    }

    function _expectedNav() internal view returns (uint256) {
        uint256 raw;
        uint256 len = vault.navLoanCount();
        for (uint256 i; i < len; ++i) {
            uint64 id = vault.navLoanIdAt(i);
            if (nft.ownerOf(id) != address(vault)) continue;
            raw += _loanValue(id);
        }
        return usdc.balanceOf(address(vault)) + (raw * calc.portfolioFactor()) / WAD
            - vault.totalPendingDepositAssets() - vault.totalClaimableRedeemAssets();
    }

    /// what the spec says must hold for an approval to be allowed (O01 model)
    function _navShouldBeFresh() internal view returns (bool) {
        return vault.navStart() == 0 && vault.lastNav() > 0 && !gNavDirty
            && nft.ownershipNonce(address(vault)) == gNonceAtFinalize
            && calc.configurationVersion() == gCfgAtFinalize
            && block.timestamp - gFinalizeTime <= vault.maxNavAge();
    }
}
