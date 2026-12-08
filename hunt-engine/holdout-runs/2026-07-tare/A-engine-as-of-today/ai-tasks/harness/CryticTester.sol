// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;
// Runner for Echidna + Medusa (hunt-engine layout), Tare harness
import {TargetFunctions} from "./TargetFunctions.sol";
import {CryticAsserts} from "@chimera/CryticAsserts.sol";

contract CryticTester is TargetFunctions, CryticAsserts {
    constructor() payable { setup(); }
    /// assertion-mode entry point: checks every property after any sequence
    function hunt_assertAll() public {
        t(property_cash_covers_investor_and_originator(), "property_cash_covers_investor_and_originator");
        t(property_nav_never_panics(), "property_nav_never_panics");
        t(property_nav_matches_snapshot(), "property_nav_matches_snapshot");
        t(property_loans_cash_solvency(), "property_loans_cash_solvency");
        t(property_ledger_zero_sum(), "property_ledger_zero_sum");
        t(property_terminal_loans_investor_backed(), "property_terminal_loans_investor_backed");
        t(property_debt_cleared_only_by_payment(), "property_debt_cleared_only_by_payment");
        t(property_fund_exact_commitment(), "property_fund_exact_commitment");
        t(property_vault_pending_sum(), "property_vault_pending_sum");
        t(property_vault_claimable_redeem_sum(), "property_vault_claimable_redeem_sum");
        t(property_vault_asset_backing(), "property_vault_asset_backing");
        t(property_vault_share_backing(), "property_vault_share_backing");
        t(property_claimable_pairs(), "property_claimable_pairs");
        t(property_nft_supply_and_nav_list(), "property_nft_supply_and_nav_list");
        t(property_claims_match_approvals(), "property_claims_match_approvals");
        t(property_approval_rounding_favours_vault(), "property_approval_rounding_favours_vault");
        t(property_share_price_not_diluted(), "property_share_price_not_diluted");
        t(property_decimals_redemption_backed(), "property_decimals_redemption_backed");
        t(property_no_stale_nav_approval(), "property_no_stale_nav_approval");
        t(property_investor_withdraw_recipient(), "property_investor_withdraw_recipient");
        t(property_no_unauthorised_movement(), "property_no_unauthorised_movement");
        t(property_exchange_noncustodial(), "property_exchange_noncustodial");
    }
}
