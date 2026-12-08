// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;
// shadow_ledger AI step (blind): minimal "who is owed what" reference model of the wiTRY staking vault, written from the
// README / natspec level description only (ERC4626 vault over iTry; rewards are transferred in and VEST LINEARLY over the
// vesting period; withdrawals go through a cooldown escrow (silo) and are paid 1:1 after the cooldown; fast redeem pays
// assets minus a fee to the fee treasury). The model does not read implementation bodies.
import {TargetFunctions} from "../recon/TargetFunctions.sol";

abstract contract HuntShadowLedger is TargetFunctions {
    uint256 internal mAssets;        // model: assets owned by shareholders, excluding unvested rewards and escrow
    uint256 internal mVestAmt; uint256 internal mVestStart; uint256 internal mVestLen = 1 hours;
    uint256 internal mEscrow;        // model: iTry owed to the harness from cooldowns
    uint256 internal mReleased;      // model: vested part already moved into mAssets
    bool internal shadowInit;
    bool internal sPaidWrong;

    function _mSync() internal {
        if (!shadowInit) { shadowInit = true; mAssets = staking.totalAssets(); }   // start from the deployed state
        if (mVestAmt == 0) return;
        uint256 dt = block.timestamp - mVestStart; uint256 v = dt >= mVestLen ? mVestAmt : mVestAmt * dt / mVestLen;
        if (v > mReleased) { mAssets += v - mReleased; mReleased = v; }
    }

    function shadow_deposit(uint256 amt) public {
        _mSync();
        uint256 bal = itry.balanceOf(address(this)); if (bal < 2) return;
        uint256 a = between(amt, 1, bal / 2);
        staking.deposit(a, address(this)); mAssets += a;
    }

    function shadow_cooldown(uint256 sh) public {
        _mSync();
        uint256 m = staking.maxRedeem(address(this)); if (m == 0) return;
        uint256 s = between(sh, 1, m);
        uint256 owed = s * mAssets / staking.totalSupply();          // pro-rata claim on the model's assets
        staking.cooldownShares(s); mAssets -= owed; mEscrow += owed;
    }

    function shadow_unstake() public {
        _mSync();
        uint256 b0 = itry.balanceOf(address(this));
        try staking.unstake(address(this)) {
            uint256 got = itry.balanceOf(address(this)) - b0;
            if (got > 0) { if (got > mEscrow + _tol(mEscrow)) sPaidWrong = true; mEscrow = 0; }
        } catch {}
    }

    function shadow_fastRedeem(uint256 sh) public {
        _mSync();
        uint256 m = staking.maxRedeem(address(this)); if (m == 0) return;
        uint256 s = between(sh, 1, m);
        uint256 owed = s * mAssets / staking.totalSupply();
        uint256 fee = owed * staking.fastRedeemFeeInBPS() / 10000;
        uint256 b0 = itry.balanceOf(address(this));
        staking.fastRedeem(s, address(this), address(this));
        uint256 got = itry.balanceOf(address(this)) - b0;
        if (got > owed - fee + _tol(owed)) sPaidWrong = true;
        mAssets -= owed;
    }

    function shadow_reward(uint256 amt) public {
        _mSync();
        uint256 bal = itry.balanceOf(address(this)); if (bal < 2) return;
        uint256 a = between(amt, 1e6, bal / 4 + 1e6); if (a > bal) return;
        staking.transferInRewards(a);
        mAssets += mVestAmt - mReleased;                 // a new distribution only starts after the old one fully vested
        mVestAmt = a; mVestStart = block.timestamp; mReleased = 0; mVestLen = staking.getVestingPeriod();
    }

    /// differential: real totalAssets() equals the model's shareholder assets (0.1% + dust)
    function property_shadow_total_assets_match() public view returns (bool) {
        if (!shadowInit) return true;
        uint256 v = mVestAmt == 0 ? 0 : ((block.timestamp - mVestStart) >= mVestLen ? mVestAmt : mVestAmt * (block.timestamp - mVestStart) / mVestLen);
        uint256 model = mAssets + (v > mReleased ? v - mReleased : 0);
        uint256 real = staking.totalAssets();
        uint256 d = real > model ? real - model : model - real;
        return d <= _tol(model);
    }

    /// the harness is never paid more than the model owes it (cooldown escrow / fast redeem)
    function property_shadow_paid_le_owed() public view returns (bool) { return !sPaidWrong; }
}
