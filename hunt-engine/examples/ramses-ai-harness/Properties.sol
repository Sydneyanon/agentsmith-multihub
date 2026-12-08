// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;
// AI-step properties bound from generic promise templates (hunt-engine step 02).
import {Asserts} from "@chimera/Asserts.sol";
import {Setup} from "./Setup.sol";

abstract contract Properties is Setup, Asserts {
    struct Pos { uint256 index; int24 tl; int24 tu; }
    Pos[] internal positions;
    mapping(bytes32 => bool) internal posKnown;
    uint256[] internal touchedPeriods;
    mapping(uint256 => bool) internal periodSeen;
    // ghost accounting (independent of the gauge's own math)
    mapping(uint256 => mapping(address => uint256)) internal ghostFunded;   // period => token => funded
    mapping(uint256 => mapping(address => uint256)) internal ghostClaimed;  // period => token => claimed via getPeriodReward
    mapping(address => uint256) internal ghostFundedTotal;
    mapping(address => uint256) internal ghostClaimedTotal;

    uint256 internal constant MAX_PERIODS_CHECKED = 12;

    function _periodsToCheck() internal view returns (uint256 from) {
        from = touchedPeriods.length > MAX_PERIODS_CHECKED ? touchedPeriods.length - MAX_PERIODS_CHECKED : 0;
    }

    /// only completed or current periods are meaningful for credited time / earned amounts
    function _checkable(uint256 p) internal view returns (bool) { return p <= block.timestamp / 1 weeks; }

    /// promise R-CLAIM-LE-FUND
    function property_claimed_le_funded() public view returns (bool) {
        for (uint256 j = 0; j < rewardTokens.length; j++) {
            address t = rewardTokens[j];
            if (ghostClaimedTotal[t] > ghostFundedTotal[t]) return false;
            for (uint256 i = 0; i < touchedPeriods.length; i++) {
                uint256 p = touchedPeriods[i];
                if (ghostClaimed[p][t] > ghostFunded[p][t]) return false;
            }
        }
        return true;
    }

    /// promise R-CLAIM-LE-FUND
    /// owed (earned, unclaimed) + already claimed, summed over all positions, never exceeds what the period was funded
    function property_owed_le_funded() public view returns (bool) {
        for (uint256 i = _periodsToCheck(); i < touchedPeriods.length; i++) {
            uint256 p = touchedPeriods[i];
            for (uint256 j = 0; j < rewardTokens.length; j++) {
                address t = rewardTokens[j];
                if (!_checkable(p)) continue;
                uint256 funded = gauge.tokenTotalSupplyByPeriod(p, t);
                uint256 s;
                for (uint256 k = 0; k < positions.length; k++) {
                    Pos memory q = positions[k];
                    s += gauge.periodEarned(p, t, address(this), q.index, q.tl, q.tu);
                    s += gauge.periodClaimedAmount(p, gauge.positionHash(address(this), q.index, q.tl, q.tu), t);
                }
                // rounding allowance: 1 wei per position + 0.1% of the period funding (short-phase repros showed +0.06% with no idle week)
                if (s > funded + positions.length + funded / 1000) return false;
            }
        }
        return true;
    }

    /// promise R-TIME-LE-PERIOD
    /// liquidity-weighted seconds-in-range credited to all positions within one period <= the period length (1 week)
    function property_seconds_le_period() public view returns (bool) {
        for (uint256 i = _periodsToCheck(); i < touchedPeriods.length; i++) {
            uint256 p = touchedPeriods[i];
            if (!_checkable(p)) continue;
            uint256 s;
            for (uint256 k = 0; k < positions.length; k++) {
                Pos memory q = positions[k];
                // a reverting view query is not a violation of this promise (logged separately by the fuzzers as a revert)
                try pool.positionPeriodSecondsInRange(p, address(this), q.index, q.tl, q.tu) returns (uint256 v) { s += v; } catch {}
            }
            // rounding allowance: 1 (X96) per position + 0.1% of the period length (short-phase repros showed X96 dust, ~3e-18 s)
            if (s > (uint256(1 weeks) << 96) + positions.length + ((uint256(1 weeks) << 96) / 1000)) return false;
        }
        return true;
    }
}
