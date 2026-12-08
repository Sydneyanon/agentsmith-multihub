// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;
// Blind AI-step properties. Source of each property: hunt-library promises (AMM/DEX + staking/rewards/gauges)
// and the contest README "Main invariants" / "Attack ideas". No knowledge of specific bugs is encoded here.
import {Asserts} from "@chimera/Asserts.sol";
import {Setup} from "./Setup.sol";
import {HuntMockToken} from "./HuntMockToken.sol";

abstract contract Properties is Setup, Asserts {
    struct Pos { uint256 index; int24 tl; int24 tu; }
    Pos[] internal positions;
    mapping(bytes32 => bool) internal posKnown;
    uint256[] internal touchedPeriods;
    mapping(uint256 => bool) internal periodSeen;
    mapping(uint256 => mapping(address => uint256)) internal ghostFunded;
    mapping(uint256 => mapping(address => uint256)) internal ghostClaimed;
    mapping(address => uint256) internal ghostFundedTotal;
    mapping(address => uint256) internal ghostClaimedTotal;
    // fee-split observations (basis points of the fee that went to the protocol)
    bool internal sawSwapFee; uint256 internal swapShareBps;
    bool internal sawFlashFee; uint256 internal flashShareBps;
    bool internal protocolTookMoreThanFee;
    uint256 internal secondClaimPaid;

    uint256 internal constant PERIOD = 1 weeks;      // GaugeV3 / pool period length
    uint256 internal constant MAX_PERIODS_CHECKED = 12;

    function _from() internal view returns (uint256) {
        return touchedPeriods.length > MAX_PERIODS_CHECKED ? touchedPeriods.length - MAX_PERIODS_CHECKED : 0;
    }
    function _closedOrCurrent(uint256 p) internal view returns (bool) { return p <= block.timestamp / PERIOD; }

    /// promise R05 (Reward conservation): claims for a period never exceed the rewards funded for that period
    function property_period_rewards_le_funded() public view returns (bool) {
        for (uint256 i = _from(); i < touchedPeriods.length; i++) {
            uint256 p = touchedPeriods[i];
            if (!_closedOrCurrent(p)) continue;
            for (uint256 j = 0; j < rewardTokens.length; j++) {
                address t = rewardTokens[j];
                uint256 funded = gauge.tokenTotalSupplyByPeriod(p, t);
                uint256 s;
                for (uint256 k = 0; k < positions.length; k++) {
                    Pos memory q = positions[k];
                    try gauge.periodEarned(p, t, address(this), q.index, q.tl, q.tu) returns (uint256 e) { s += e; } catch {}
                    s += gauge.periodClaimedAmount(p, gauge.positionHash(address(this), q.index, q.tl, q.tu), t);
                }
                if (s > funded + funded / 1000 + positions.length) return false;   // 0.1% rounding allowance
            }
        }
        return true;
    }

    /// promise A01/R05 (Accounting conservation): tokens paid out by the gauge never exceed tokens funded into it
    function property_claims_le_funding() public view returns (bool) {
        for (uint256 j = 0; j < rewardTokens.length; j++) {
            address t = rewardTokens[j];
            if (ghostClaimedTotal[t] > ghostFundedTotal[t] + ghostFundedTotal[t] / 1000) return false;
        }
        return true;
    }

    /// promise R04/S02 (Proportional accrual, emissions as specified): time-weighted credit for one period
    /// (sum of positions' seconds-in-range, liquidity-normalised by the pool) cannot exceed the period's length
    function property_time_credit_le_elapsed() public view returns (bool) {
        for (uint256 i = _from(); i < touchedPeriods.length; i++) {
            uint256 p = touchedPeriods[i];
            if (!_closedOrCurrent(p)) continue;
            uint256 s;
            for (uint256 k = 0; k < positions.length; k++) {
                Pos memory q = positions[k];
                try pool.positionPeriodSecondsInRange(p, address(this), q.index, q.tl, q.tu) returns (uint256 v) { s += v; } catch {}
            }
            uint256 lim = PERIOD << 96;
            if (s > lim + lim / 1000 + positions.length) return false;
        }
        return true;
    }

    /// promise A01 (Accounting conservation) + README "pool integrity and safety of user deposits":
    /// the pool holds at least what it owes as protocol fees and as collectable tokens of known positions
    function property_pool_solvent() public view returns (bool) {
        (uint128 pf0, uint128 pf1) = pool.protocolFees();
        uint256 owe0 = pf0; uint256 owe1 = pf1;
        for (uint256 k = 0; k < positions.length; k++) {
            Pos memory q = positions[k];
            (, , , uint128 o0, uint128 o1) = pool.positions(keccak256(abi.encodePacked(address(this), q.index, q.tl, q.tu)));
            owe0 += o0; owe1 += o1;
        }
        return HuntMockToken(token0).balanceOf(address(pool)) >= owe0 && HuntMockToken(token1).balanceOf(address(pool)) >= owe1;
    }

    /// promise G08 (Correct amounts) + README "swap fee splits between LPers and voters" (restricted, configured split):
    /// every fee-charging path applies the same configured protocol split, and the protocol never takes more than the fee
    function property_fee_split_consistent() public view returns (bool) {
        if (protocolTookMoreThanFee) return false;
        if (sawSwapFee && sawFlashFee) {
            uint256 d = swapShareBps > flashShareBps ? swapShareBps - flashShareBps : flashShareBps - swapShareBps;
            if (d > 200) return false;   // 2 percentage points allowance for rounding
        }
        return true;
    }

    /// promise R01 (Claim-once): an immediate second claim of the same period/position pays nothing
    function property_claim_once() public view returns (bool) { return secondClaimPaid == 0; }
}
