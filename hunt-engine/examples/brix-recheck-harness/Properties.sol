// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;
// Blind AI-step properties for 2025-11-brix-money. Each property names its promise id (hunt-library) or README line.
// No knowledge of the contest findings is encoded. Rounding tolerance 0.1% (engine default since the Ramses run).
import {Asserts} from "@chimera/Asserts.sol";
import {Setup} from "./Setup.sol";
import {HuntLzProps} from "./HuntLzHarness.sol";

abstract contract Properties is Setup, Asserts, HuntLzProps {
    bool internal flagRestrictedGotShares;    // P1 parity: README "soft-restricted stakers cannot stake" on EVERY deposit path
    uint256 internal pendingRestrictedStake;  // crosschain stake composes sent by a soft-restricted actor, not yet executed
    uint256 internal pendingFreeStake;        // ... sent by an unrestricted actor
    // ghosts written by the target functions
    uint256 internal ghostCustOwed;           // DLF the issuer asked the custodian to pay out (redeem-from-custodian), not yet paid
    uint256 internal ghostStakeIn;            // iTry users put into staking (deposit/mint)
    uint256 internal ghostStakeOut;           // iTry that left staking/silo to users or fee treasury
    uint256 internal ghostRewardsIn;          // iTry rewards transferred in (+ redistributed-to-vesting)
    uint256 internal ghostMaxSharePrice;      // highest assets-per-share seen
    bool internal flagBlacklistMoved;         // README: blacklisted users cannot send/receive/mint/burn in any case
    bool internal flagWhitelistMoved;         // README: only whitelisted can send/receive/burn in WHITELIST_ENABLED
    bool internal flagDisabledMoved;          // README: nobody can send/receive in FULLY_DISABLED
    bool internal flagSharePriceDrop;         // A05: share price moves only with real yield or loss
    bool internal flagOverClaim;              // R01: an unstake pays at most what was put in cooldown
    bool internal flagFeeWrong;               // G08: fast-redeem outputs go to the right party in the right amount
    bool internal flagMaturedStuck;           // G05/V-WITHDRAW-ALL: a matured cooldown can always be unstaked
    string internal lastNote;

    function _tol(uint256 x) internal pure returns (uint256) { return x / 1000 + 1e6; }

    /// promise README "Main invariants" #1 + L01/A05: total issued iTry <= value of DLF under custody (NAV only rises in this harness)
    function property_issued_le_backing() public view returns (bool) {
        uint256 value = issuer.getCollateralUnderCustody() * oracle.price() / 1e18;
        return issuer.getTotalIssuedITry() <= value + _tol(value);
    }

    /// promise A01: the issuer's custody figure is covered by DLF actually held (vault + custodian, net of pending payouts)
    function property_custody_matches_assets() public view returns (bool) {
        uint256 held = dlf.balanceOf(address(fav)) + dlf.balanceOf(CUSTODIAN);
        held = held > ghostCustOwed ? held - ghostCustOwed : 0;
        uint256 c = issuer.getCollateralUnderCustody();
        return held + _tol(c) >= c;
    }

    /// promise A01 (issuer is the only minter here): iTry supply never exceeds what the issuer believes it issued
    function property_supply_le_issued() public view returns (bool) {
        return itry.totalSupply() <= issuer.getTotalIssuedITry();
    }

    /// promise README "Blacklisted users cannot send/receive/mint/burn iTry tokens in any case" (admin rescue excluded)
    function property_blacklist_frozen() public view returns (bool) { return !flagBlacklistMoved; }

    /// promise README "Only whitelisted user can send/receive/burn iTry tokens in a WHITELIST_ENABLED transfer state"
    function property_whitelist_mode_respected() public view returns (bool) { return !flagWhitelistMoved; }

    /// promise README "No addresses can send/receive tokens in a FULLY_DISABLED transfer state"
    function property_disabled_mode_frozen() public view returns (bool) { return !flagDisabledMoved; }

    /// promise G-SOLVENT: the silo holds at least every open cooldown; the vault holds at least totalAssets()
    function property_staking_solvent() public view returns (bool) {
        uint256 owed;
        for (uint256 i = 0; i < actors.length; i++) { (, uint152 a) = staking.cooldowns(actors[i]); owed += a; }
        (, uint152 c) = staking.cooldowns(COMPOSER); owed += c;
        if (itry.balanceOf(silo) + 1 < owed) return false;
        return itry.balanceOf(address(staking)) >= staking.totalAssets();
    }

    /// promise G-NOFREEPROFIT: everything paid out of staking <= everything put in + rewards (0.1% tolerance)
    function property_staking_no_free_profit() public view returns (bool) {
        uint256 cap = ghostStakeIn + ghostRewardsIn;
        return ghostStakeOut <= cap + _tol(cap);
    }

    /// promise A05 / V-SHARE-PRICE: share price never drops (no loss events exist in this harness)
    function property_share_price_monotonic() public view returns (bool) { return !flagSharePriceDrop; }

    /// promise R01 / R-NO-DOUBLE-CLAIM: unstake pays at most the amount put in cooldown, once
    function property_claim_once() public view returns (bool) { return !flagOverClaim; }

    /// promise G08: fast redeem pays receiver (assets - fee) and treasury fee, never more than previewRedeem
    function property_fast_redeem_split() public view returns (bool) { return !flagFeeWrong; }

    /// promise G05 / V-WITHDRAW-ALL: a non-restricted user with a matured cooldown can always unstake
    function property_matured_cooldown_withdrawable() public view returns (bool) { return !flagMaturedStuck; }

    /// P1 (generic restriction parity): a soft-restricted staker obtains no new vault shares via any path
    /// (direct deposit, proxy/composer depositAndSend, crosschain compose), only via plain transfers.
    function property_restricted_parity() public view returns (bool) { return !flagRestrictedGotShares; }
}
