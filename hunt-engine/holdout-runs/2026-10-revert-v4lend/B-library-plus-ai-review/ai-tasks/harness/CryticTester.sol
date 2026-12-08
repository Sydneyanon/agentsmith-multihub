// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;
// Echidna + Medusa runner (AI harness, reviewer A)
import {TargetFunctions} from "./TargetFunctions.sol";
import {CryticAsserts} from "@chimera/CryticAsserts.sol";

contract CryticTester is TargetFunctions, CryticAsserts {
    constructor() payable { setup(); }
    /// assertion-mode entry point: checks every property after any sequence
    function hunt_assertAll() public {
        t(property_A01_vault_balance_plus_debt_covers_lent(), "property_A01_vault_balance_plus_debt_covers_lent");
        t(property_A06_totalAssets_backed(), "property_A06_totalAssets_backed");
        t(property_X03_loan_debts_sum_le_global(), "property_X03_loan_debts_sum_le_global");
        t(property_A03_one_record_per_position(), "property_A03_one_record_per_position");
        t(property_G04_global_caps(), "property_G04_global_caps");
        t(property_L01_borrow_keeps_health(), "property_L01_borrow_keeps_health");
        t(property_L06_debt_only_reduced_by_payment(), "property_L06_debt_only_reduced_by_payment");
        t(property_L02_unhealthy_liquidatable(), "property_L02_unhealthy_liquidatable");
        t(property_L02_healthy_not_liquidated(), "property_L02_healthy_not_liquidated");
        t(property_A02_lend_rate_monotone(), "property_A02_lend_rate_monotone");
        t(property_G01_admin_only(), "property_G01_admin_only");
        t(property_G08_payouts_exact(), "property_G08_payouts_exact");
        t(property_A01_escrow_covers_claimable(), "property_A01_escrow_covers_claimable");
        t(property_O01_stale_price_rejected(), "property_O01_stale_price_rejected");
        t(property_O01_guard_open_valuation_succeeds(), "property_O01_guard_open_valuation_succeeds");
        t(property_A01_lease_escrow_solvent(), "property_A01_lease_escrow_solvent");
        t(property_lease_min_rent_le_balance(), "property_lease_min_rent_le_balance");
        t(property_G11_gas_and_zero_actions(), "property_G11_gas_and_zero_actions");
    }
}
