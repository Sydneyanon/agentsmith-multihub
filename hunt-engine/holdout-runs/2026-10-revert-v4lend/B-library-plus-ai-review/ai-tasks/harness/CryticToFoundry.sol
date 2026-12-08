// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;
// Foundry invariant runner (AI harness, reviewer A)
import {Test} from "forge-std/Test.sol";
import {TargetFunctions} from "./TargetFunctions.sol";
import {FoundryAsserts} from "@chimera/FoundryAsserts.sol";

contract CryticToFoundry is Test, TargetFunctions, FoundryAsserts {
    function setUp() public {
        setup();
        targetContract(address(this));
        bytes4[] memory s = new bytes4[](39);
        s[0] = this.hunt_switchActor.selector;
        s[1] = this.hunt_warp.selector;
        s[2] = this.feed_setPrice.selector;
        s[3] = this.market_arbToFeed.selector;
        s[4] = this.market_shock.selector;
        s[5] = this.admin_oracle_swapFeed.selector;
        s[6] = this.oracle_probeStale.selector;
        s[7] = this.pool_swap.selector;
        s[8] = this.pos_mint.selector;
        s[9] = this.vault_deposit.selector;
        s[10] = this.vault_mint.selector;
        s[11] = this.vault_withdraw.selector;
        s[12] = this.vault_redeem.selector;
        s[13] = this.vault_roundTrip.selector;
        s[14] = this.vault_create.selector;
        s[15] = this.vault_borrow.selector;
        s[16] = this.vault_repay.selector;
        s[17] = this.vault_liquidate.selector;
        s[18] = this.vault_decreaseLiquidityAndCollect.selector;
        s[19] = this.vault_remove.selector;
        s[20] = this.vault_transferLoan.selector;
        s[21] = this.escrow_claim.selector;
        s[22] = this.admin_vault_setLimits.selector;
        s[23] = this.admin_vault_setTokenConfig.selector;
        s[24] = this.admin_vault_withdrawReserves.selector;
        s[25] = this.admin_vault_setReserveFactor.selector;
        s[26] = this.admin_lease_setLeasingEnabled.selector;
        s[27] = this.admin_lease_sweepPendingDonation.selector;
        s[28] = this.attacker_adminCalls.selector;
        s[29] = this.lease_startLease.selector;
        s[30] = this.lease_buyout.selector;
        s[31] = this.lease_fundRent.selector;
        s[32] = this.lease_setPrice.selector;
        s[33] = this.lease_exitLease.selector;
        s[34] = this.lease_evictLease.selector;
        s[35] = this.lease_drip.selector;
        s[36] = this.lease_hookBeforeLiquidityChange.selector;
        s[37] = this.lease_claimRefund.selector;
        s[38] = this.lease_claimProtocolFees.selector;
        targetSelector(FuzzSelector({addr: address(this), selectors: s}));
    }
    function invariant_property_A01_vault_balance_plus_debt_covers_lent() public { assertTrue(property_A01_vault_balance_plus_debt_covers_lent(), "property_A01_vault_balance_plus_debt_covers_lent"); }
    function invariant_property_A06_totalAssets_backed() public { assertTrue(property_A06_totalAssets_backed(), "property_A06_totalAssets_backed"); }
    function invariant_property_X03_loan_debts_sum_le_global() public { assertTrue(property_X03_loan_debts_sum_le_global(), "property_X03_loan_debts_sum_le_global"); }
    function invariant_property_A03_one_record_per_position() public { assertTrue(property_A03_one_record_per_position(), "property_A03_one_record_per_position"); }
    function invariant_property_G04_global_caps() public { assertTrue(property_G04_global_caps(), "property_G04_global_caps"); }
    function invariant_property_L01_borrow_keeps_health() public { assertTrue(property_L01_borrow_keeps_health(), "property_L01_borrow_keeps_health"); }
    function invariant_property_L06_debt_only_reduced_by_payment() public { assertTrue(property_L06_debt_only_reduced_by_payment(), "property_L06_debt_only_reduced_by_payment"); }
    function invariant_property_L02_unhealthy_liquidatable() public { assertTrue(property_L02_unhealthy_liquidatable(), "property_L02_unhealthy_liquidatable"); }
    function invariant_property_L02_healthy_not_liquidated() public { assertTrue(property_L02_healthy_not_liquidated(), "property_L02_healthy_not_liquidated"); }
    function invariant_property_A02_lend_rate_monotone() public { assertTrue(property_A02_lend_rate_monotone(), "property_A02_lend_rate_monotone"); }
    function invariant_property_G01_admin_only() public { assertTrue(property_G01_admin_only(), "property_G01_admin_only"); }
    function invariant_property_G08_payouts_exact() public { assertTrue(property_G08_payouts_exact(), "property_G08_payouts_exact"); }
    function invariant_property_A01_escrow_covers_claimable() public { assertTrue(property_A01_escrow_covers_claimable(), "property_A01_escrow_covers_claimable"); }
    function invariant_property_O01_stale_price_rejected() public { assertTrue(property_O01_stale_price_rejected(), "property_O01_stale_price_rejected"); }
    function invariant_property_O01_guard_open_valuation_succeeds() public { assertTrue(property_O01_guard_open_valuation_succeeds(), "property_O01_guard_open_valuation_succeeds"); }
    function invariant_property_A01_lease_escrow_solvent() public { assertTrue(property_A01_lease_escrow_solvent(), "property_A01_lease_escrow_solvent"); }
    function invariant_property_lease_min_rent_le_balance() public { assertTrue(property_lease_min_rent_le_balance(), "property_lease_min_rent_le_balance"); }
    function invariant_property_G11_gas_and_zero_actions() public { assertTrue(property_G11_gas_and_zero_actions(), "property_G11_gas_and_zero_actions"); }
}
