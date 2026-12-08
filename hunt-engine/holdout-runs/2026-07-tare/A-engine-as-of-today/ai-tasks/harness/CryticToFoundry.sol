// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;
// Runner for Foundry invariant tests + ItyFuzz invariant mode (hunt-engine layout), Tare harness
import {Test} from "forge-std/Test.sol";
import {TargetFunctions} from "./TargetFunctions.sol";
import {FoundryAsserts} from "@chimera/FoundryAsserts.sol";

contract CryticToFoundry is Test, TargetFunctions, FoundryAsserts {
    function setUp() public {
        setup();
        targetContract(address(this));
        bytes4[] memory s = new bytes4[](51);
        s[0] = this.hunt_warp.selector;
        s[1] = this.hunt_switchActor.selector;
        s[2] = this.loans_create.selector;
        s[3] = this.loans_fund.selector;
        s[4] = this.loans_disburse.selector;
        s[5] = this.loans_pay.selector;
        s[6] = this.loans_accrue.selector;
        s[7] = this.loans_chargeMiscFee.selector;
        s[8] = this.loans_applyWaterfall.selector;
        s[9] = this.loans_servicerWithdraw.selector;
        s[10] = this.loans_originatorWithdraw.selector;
        s[11] = this.loans_investorWithdraw.selector;
        s[12] = this.loans_returnFunds.selector;
        s[13] = this.loans_refundBorrower.selector;
        s[14] = this.loans_updateLoanData.selector;
        s[15] = this.loans_updateBorrower.selector;
        s[16] = this.loans_createLedgerEntries.selector;
        s[17] = this.admin_investorWithdrawForVault.selector;
        s[18] = this.admin_updateServicer.selector;
        s[19] = this.nft_transfer.selector;
        s[20] = this.ex_createOffer.selector;
        s[21] = this.ex_acceptOffer.selector;
        s[22] = this.ex_cancelOffer.selector;
        s[23] = this.vault_requestDeposit.selector;
        s[24] = this.vault_cancelDepositRequest.selector;
        s[25] = this.vault_deposit.selector;
        s[26] = this.vault_mint.selector;
        s[27] = this.vault_requestRedeem.selector;
        s[28] = this.vault_cancelRedeemRequest.selector;
        s[29] = this.vault_redeem.selector;
        s[30] = this.vault_withdraw.selector;
        s[31] = this.vault_setOperator.selector;
        s[32] = this.mgr_updateNav.selector;
        s[33] = this.mgr_approveDeposit.selector;
        s[34] = this.mgr_approveRedemption.selector;
        s[35] = this.mgr_fundLoan.selector;
        s[36] = this.mgr_collectCashflows.selector;
        s[37] = this.mgr_addLoansToNav.selector;
        s[38] = this.mgr_removeLoansFromNav.selector;
        s[39] = this.mgr_transferLoans.selector;
        s[40] = this.mgr_createSaleOffer.selector;
        s[41] = this.ex_acceptVaultSaleOffer.selector;
        s[42] = this.mgr_acceptSaleOffer.selector;
        s[43] = this.mgr_cancelSaleOffer.selector;
        s[44] = this.admin_setDiscountFactor.selector;
        s[45] = this.admin_setPortfolioFactor.selector;
        s[46] = this.admin_setMaxPortfolioFactor.selector;
        s[47] = this.admin_setMaxNavAge.selector;
        s[48] = this.admin_setMaxNavComputationTime.selector;
        s[49] = this.ts_setAllowance.selector;
        s[50] = this.ts_executeTransfer.selector;
        targetSelector(FuzzSelector({addr: address(this), selectors: s}));
    }
    function invariant_property_cash_covers_investor_and_originator() public { assertTrue(property_cash_covers_investor_and_originator(), "property_cash_covers_investor_and_originator"); }
    function invariant_property_nav_never_panics() public { assertTrue(property_nav_never_panics(), "property_nav_never_panics"); }
    function invariant_property_nav_matches_snapshot() public { assertTrue(property_nav_matches_snapshot(), "property_nav_matches_snapshot"); }
    function invariant_property_loans_cash_solvency() public { assertTrue(property_loans_cash_solvency(), "property_loans_cash_solvency"); }
    function invariant_property_ledger_zero_sum() public { assertTrue(property_ledger_zero_sum(), "property_ledger_zero_sum"); }
    function invariant_property_terminal_loans_investor_backed() public { assertTrue(property_terminal_loans_investor_backed(), "property_terminal_loans_investor_backed"); }
    function invariant_property_debt_cleared_only_by_payment() public { assertTrue(property_debt_cleared_only_by_payment(), "property_debt_cleared_only_by_payment"); }
    function invariant_property_fund_exact_commitment() public { assertTrue(property_fund_exact_commitment(), "property_fund_exact_commitment"); }
    function invariant_property_vault_pending_sum() public { assertTrue(property_vault_pending_sum(), "property_vault_pending_sum"); }
    function invariant_property_vault_claimable_redeem_sum() public { assertTrue(property_vault_claimable_redeem_sum(), "property_vault_claimable_redeem_sum"); }
    function invariant_property_vault_asset_backing() public { assertTrue(property_vault_asset_backing(), "property_vault_asset_backing"); }
    function invariant_property_vault_share_backing() public { assertTrue(property_vault_share_backing(), "property_vault_share_backing"); }
    function invariant_property_claimable_pairs() public { assertTrue(property_claimable_pairs(), "property_claimable_pairs"); }
    function invariant_property_nft_supply_and_nav_list() public { assertTrue(property_nft_supply_and_nav_list(), "property_nft_supply_and_nav_list"); }
    function invariant_property_claims_match_approvals() public { assertTrue(property_claims_match_approvals(), "property_claims_match_approvals"); }
    function invariant_property_approval_rounding_favours_vault() public { assertTrue(property_approval_rounding_favours_vault(), "property_approval_rounding_favours_vault"); }
    function invariant_property_share_price_not_diluted() public { assertTrue(property_share_price_not_diluted(), "property_share_price_not_diluted"); }
    function invariant_property_decimals_redemption_backed() public { assertTrue(property_decimals_redemption_backed(), "property_decimals_redemption_backed"); }
    function invariant_property_no_stale_nav_approval() public { assertTrue(property_no_stale_nav_approval(), "property_no_stale_nav_approval"); }
    function invariant_property_investor_withdraw_recipient() public { assertTrue(property_investor_withdraw_recipient(), "property_investor_withdraw_recipient"); }
    function invariant_property_no_unauthorised_movement() public { assertTrue(property_no_unauthorised_movement(), "property_no_unauthorised_movement"); }
    function invariant_property_exchange_noncustodial() public { assertTrue(property_exchange_noncustodial(), "property_exchange_noncustodial"); }
}
