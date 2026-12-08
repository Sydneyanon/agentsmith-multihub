// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;
// one symbolic check per single money-function wrapper, from post-setup state (forge --symbolic + Halmos)
import {Test} from "forge-std/Test.sol";
import {TargetFunctions} from "./TargetFunctions.sol";
import {FoundryAsserts} from "@chimera/FoundryAsserts.sol";

interface IHuntEtch { function etch(address, bytes calldata) external; }

contract HuntHalmos is Test, TargetFunctions, FoundryAsserts {
    function setUp() public {
        setup();
    }
    function check_pool_swap(bool zeroForOne, uint256 amt, bool leasePool) public {
        pool_swap(zeroForOne, amt, leasePool);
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
    function check_pos_mint(uint256 liq, int24 lo, int24 width) public {
        pos_mint(liq, lo, width);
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
    function check_vault_deposit(uint256 assets) public {
        vault_deposit(assets);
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
    function check_vault_mint(uint256 shares) public {
        vault_mint(shares);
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
    function check_vault_withdraw(uint256 assets, uint256 r) public {
        vault_withdraw(assets, r);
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
    function check_vault_redeem(uint256 shares, uint256 r) public {
        vault_redeem(shares, r);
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
    function check_vault_roundTrip(uint256 assets) public {
        vault_roundTrip(assets);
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
    function check_vault_create(uint256 seed) public {
        vault_create(seed);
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
