// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;
// Blind AI-step properties for 2025-11-megapot. Each names its hunt-library promise id or the README/DOCUMENTATION
// statement it encodes. No knowledge of the contest findings. Rounding tolerance 0.1% (engine default).
import {Asserts} from "@chimera/Asserts.sol";
import {Setup} from "./Setup.sol";
import {Jackpot} from "contracts/Jackpot.sol";
import {JackpotLPManager} from "contracts/JackpotLPManager.sol";
import {IJackpotTicketNFT} from "contracts/interfaces/IJackpotTicketNFT.sol";

abstract contract Properties is Setup, Asserts {
    // every ticket the harness ever bought (all tickets in the system are harness-bought)
    uint256[] internal ticketIds;
    mapping(uint256 => uint256) internal paidNet;      // USDC that entered the pool for this ticket (price - referral fee)
    mapping(uint256 => bool) internal viaBridge;
    uint256 internal pythSeq;                          // last Pyth sequence requested
    bool internal flagInsolvent;        // G-SOLVENT: a claim/withdraw reverted for lack of USDC
    bool internal flagDoubleClaim;      // R02 claim-once: a burned/claimed ticket paid again
    bool internal flagRefundTooBig;     // emergency refund returns more than the ticket put in
    bool internal flagForeignTicket;    // bridge: someone other than the recorded owner moved/claimed a bridge ticket
    bool internal flagBridgeLeak;       // bridge: claimed winnings not fully forwarded to the relay for the signer
    bool internal flagSettleStuck;      // G05 liveness: a due drawing could not be run / revealed with valid inputs
    bool internal flagLpOverpaid;       // LP: finalize/emergency withdraw paid more than the LP's recorded value
    mapping(uint256 => bool) internal claimed;

    function _tol(uint256 x) internal pure returns (uint256) { return x / 1000 + 10; }

    /// G-SOLVENT: USDC held >= referral fees owed + LP value (all components) + unclaimed winnings of settled tickets
    function property_solvent() public view returns (bool) {
        uint256 owed;
        for (uint256 i = 0; i < referrers.length; i++) owed += jackpot.referralFees(referrers[i]);
        for (uint256 i = 0; i < actors.length; i++) owed += jackpot.referralFees(actors[i]) + _lpValue(actors[i]);
        owed += _lpValue(address(this));
        owed += unclaimedWinnings();
        uint256 bal = usdc.balanceOf(address(jackpot));
        return bal + _tol(owed) >= owed;
    }
    function _lpValue(address a) internal view returns (uint256) {
        if (jackpot.currentDrawingId() == 0) return 0;
        JackpotLPManager.LPValueBreakdown memory b = lpm.getLPValueBreakdown(a);
        return b.activeDeposits + b.pendingDeposits + b.pendingWithdrawals + b.claimableWithdrawals;
    }
    function unclaimedWinnings() public view returns (uint256 s) {
        uint256 cur = jackpot.currentDrawingId();
        for (uint256 i = 0; i < ticketIds.length; i++) {
            if (claimed[ticketIds[i]]) continue;
            IJackpotTicketNFT.TrackedTicket memory t = nft.getTicketInfo(ticketIds[i]);
            if (t.drawingId == 0 || t.drawingId >= cur) continue;
            uint256[] memory one = new uint256[](1); one[0] = ticketIds[i];
            s += calc.getTierPayout(t.drawingId, jackpot.getTicketTierIds(one)[0]);
        }
    }

    /// A-NOOVERALLOC: the payouts owed to a settled drawing's tickets never exceed that drawing's prize pool
    function property_payouts_le_prize_pool() public view returns (bool) {
        uint256 cur = jackpot.currentDrawingId();
        for (uint256 d = 1; d < cur && d < 12; d++) {
            uint256 s;
            for (uint256 i = 0; i < ticketIds.length; i++) {
                IJackpotTicketNFT.TrackedTicket memory t = nft.getTicketInfo(ticketIds[i]);
                if (t.drawingId != d) continue;
                uint256[] memory one = new uint256[](1); one[0] = ticketIds[i];
                s += calc.getTierPayout(d, jackpot.getTicketTierIds(one)[0]);
            }
            uint256 pool = jackpot.getDrawingState(d).prizePool;
            if (s > pool + _tol(pool)) return false;
        }
        return true;
    }

    function property_solvent_on_claims() public view returns (bool) { return !flagInsolvent; }
    function property_claim_once() public view returns (bool) { return !flagDoubleClaim; }
    function property_refund_le_paid() public view returns (bool) { return !flagRefundTooBig; }
    function property_bridge_ticket_owner_only() public view returns (bool) { return !flagForeignTicket; }
    function property_bridge_forwards_all() public view returns (bool) { return !flagBridgeLeak; }
    /// G05: a due drawing can always be run and settled with valid randomness (no stuck jackpot)
    function property_drawing_liveness() public view returns (bool) { return !flagSettleStuck; }
    function property_lp_not_overpaid() public view returns (bool) { return !flagLpOverpaid; }
}
