// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;
// shadow_ledger AI step (blind): minimal "who is owed what" reference model written from docs/natspec only:
//  - README: "rewards accrual from in range positions"; "reward accounting being accurate and not substantially inflated or deflated"
//  - IGaugeV3 natspec: rewards are notified *for a period*; "period => token => total supply"; "period => position hash => seconds in range"
//  - Reference semantics (Uniswap-v3-staker style, the documented upstream): the reward funded for period p is shared by the
//    positions that are in range during p, pro rata to liquidity x seconds; seconds with no in-range liquidity are owed to nobody.
// The model only mints FULL-RANGE positions (always in range), so it needs no price/tick math of its own.
// Nothing here is derived from reading GaugeV3/Pool implementation bodies.
import {TargetFunctions} from "../recon/TargetFunctions.sol";
import {HuntMockToken} from "../recon/HuntMockToken.sol";

interface IPeriodEarned {
    function periodEarned(uint256 period, address token, address owner, uint256 index, int24 tickLower, int24 tickUpper) external view returns (uint256);
}

abstract contract HuntShadowLedger is TargetFunctions {
    uint256 internal constant S_WEEK = 1 weeks;                  // period length from natspec ("period" = week)
    int24 internal constant S_TL = -887250; int24 internal constant S_TU = 887250;   // full range on tick spacing 50
    uint256 internal constant S_N = 3;                            // three model positions (index 0..2)

    uint128[S_N] internal sLiq;                                   // model liquidity per position
    uint256 internal sLast;                                       // last accrual timestamp
    mapping(uint256 => mapping(uint256 => uint256)) internal sShare;            // period => pos => sum(dt * L_k / L_tot) * 1e18
    mapping(uint256 => mapping(address => uint256)) internal sFunded;           // period => token => funded
    mapping(uint256 => mapping(uint256 => mapping(address => uint256))) internal sClaimed; // period => pos => token => claimed
    uint256[] internal sPeriods; mapping(uint256 => bool) internal sPeriodSeen;
    uint256 internal sStart;

    function _sMark(uint256 p) internal { if (!sPeriodSeen[p]) { sPeriodSeen[p] = true; if (sPeriods.length < 24) sPeriods.push(p); } }

    /// accrue liquidity-share-seconds from sLast to now, split at period boundaries
    function _sAccrue() internal {
        if (sLast == 0) { sLast = block.timestamp; sStart = block.timestamp; _sMark(block.timestamp / S_WEEK); return; }
        uint256 tot;
        for (uint256 k = 0; k < S_N; k++) tot += sLiq[k];
        uint256 t = sLast;
        while (t < block.timestamp) {
            uint256 p = t / S_WEEK; uint256 end = (p + 1) * S_WEEK; if (end > block.timestamp) end = block.timestamp;
            _sMark(p);
            if (tot > 0) for (uint256 k = 0; k < S_N; k++) if (sLiq[k] > 0) sShare[p][k] += (end - t) * uint256(sLiq[k]) * 1e18 / tot;
            t = end;
        }
        sLast = block.timestamp; _sMark(block.timestamp / S_WEEK);
    }

    function shadow_mint(uint256 slot, uint128 amt) public {
        _sAccrue(); uint256 k = slot % S_N;
        uint128 a = uint128(between(uint256(amt), 1e6, 1e22));
        pool.mint(address(this), k, S_TL, S_TU, a, "");
        sLiq[k] += a;
    }

    function shadow_burn(uint256 slot, uint128 amt) public {
        _sAccrue(); uint256 k = slot % S_N;
        if (sLiq[k] == 0) return;
        uint128 a = uint128(between(uint256(amt), 1, uint256(sLiq[k])));
        pool.burn(k, S_TL, S_TU, a);
        pool.collect(address(this), k, S_TL, S_TU, type(uint128).max, type(uint128).max);
        sLiq[k] -= a;
    }

    function shadow_swap(bool zeroForOne, uint256 amt) public {
        _sAccrue();
        uint256 tot; for (uint256 k = 0; k < S_N; k++) tot += sLiq[k];
        if (tot == 0) return;
        pool.swap(address(this), zeroForOne, int256(between(amt, 1, 1e20)), zeroForOne ? MIN_SQRT : MAX_SQRT, "");
    }

    function shadow_notify(uint256 tokSel, uint256 amt, bool next) public {
        _sAccrue();
        address t = rewardTokens[tokSel % rewardTokens.length];
        uint256 a = between(amt, 1e18, 1e24);
        uint256 p = block.timestamp / S_WEEK + (next ? 1 : 0);
        uint256 b0 = HuntMockToken(t).balanceOf(address(gauge));
        if (next) gauge.notifyRewardAmountNextPeriod(t, a); else gauge.notifyRewardAmount(t, a);
        sFunded[p][t] += HuntMockToken(t).balanceOf(address(gauge)) - b0;
        _sMark(p);
    }

    function shadow_claim(uint256 slot, uint256 periodSel) public {
        _sAccrue(); if (sPeriods.length == 0) return;
        uint256 k = slot % S_N; uint256 p = sPeriods[periodSel % sPeriods.length];
        uint256[] memory b0 = _bal();
        gauge.getPeriodReward(p, rewardTokens, address(this), k, S_TL, S_TU, address(this));
        uint256[] memory b1 = _bal();
        for (uint256 j = 0; j < rewardTokens.length; j++) sClaimed[p][k][rewardTokens[j]] += b1[j] - b0[j];
    }

    function shadow_advancePeriod() public { _sAccrue(); pool._advancePeriod(); }

    /// differential check: for every closed period, real (earned + already claimed) == model owed, within 1% of the period's funding
    function property_shadow_owed_matches() public view returns (bool) {
        uint256 cur = block.timestamp / S_WEEK;
        for (uint256 i = 0; i < sPeriods.length; i++) {
            uint256 p = sPeriods[i];
            if (p >= cur || p * S_WEEK < sStart) continue;          // closed periods the model saw from their start
            if (sLast < (p + 1) * S_WEEK) continue;                 // model not yet accrued to the end of p
            for (uint256 j = 0; j < rewardTokens.length; j++) {
                address t = rewardTokens[j]; uint256 f = sFunded[p][t];
                for (uint256 k = 0; k < S_N; k++) {
                    uint256 real = sClaimed[p][k][t];
                    try IPeriodEarned(address(gauge)).periodEarned(p, t, address(this), k, S_TL, S_TU) returns (uint256 e) { real += e; } catch { continue; }
                    uint256 model = f * sShare[p][k] / (S_WEEK * 1e18);
                    uint256 d = real > model ? real - model : model - real;
                    if (d > f / 100 + 1e6) return false;
                }
            }
        }
        return true;
    }

    /// the model never owes more than funded; the real system must not pay out more than funded either (sum over model positions)
    function property_shadow_period_total_le_funded() public view returns (bool) {
        uint256 cur = block.timestamp / S_WEEK;
        for (uint256 i = 0; i < sPeriods.length; i++) {
            uint256 p = sPeriods[i]; if (p >= cur) continue;
            for (uint256 j = 0; j < rewardTokens.length; j++) {
                address t = rewardTokens[j]; uint256 real;
                for (uint256 k = 0; k < S_N; k++) {
                    real += sClaimed[p][k][t];
                    try IPeriodEarned(address(gauge)).periodEarned(p, t, address(this), k, S_TL, S_TU) returns (uint256 e) { real += e; } catch {}
                }
                if (real > sFunded[p][t] + sFunded[p][t] / 1000 + 1e6) return false;
            }
        }
        return true;
    }
}
