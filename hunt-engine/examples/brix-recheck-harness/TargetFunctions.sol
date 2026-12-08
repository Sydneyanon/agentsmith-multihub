// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;
// Blind AI-step target functions: one clamped wrapper per user/keeper/admin entry point on the money map
// (issuer mint/redeem/yield, fast-access vault rebalance, staking deposit/cooldown/unstake/fast-redeem, iTry transfers,
// role/state admin). Every wrapper runs under `watch`, which records iTry balance changes of the watched addresses
// against the README transfer-state rules. No scripted sequences.
import {BaseTargetFunctions} from "@chimera/BaseTargetFunctions.sol";
import {vm} from "@chimera/Hevm.sol";
import {Properties} from "./Properties.sol";
import {IiTryDefinitions} from "src/token/iTRY/IiTryDefinitions.sol";
import {HuntLzTargets} from "./HuntLzHarness.sol";
import {SendParam, MessagingFee} from "@layerzerolabs/lz-evm-oapp-v2/contracts/oft/interfaces/IOFT.sol";
import {IwiTryVaultComposer} from "src/token/wiTRY/crosschain/interfaces/IwiTryVaultComposer.sol";

abstract contract TargetFunctions is BaseTargetFunctions, Properties, HuntLzTargets {
    bytes32 internal constant BL = keccak256("BLACKLISTED_ROLE");
    bytes32 internal constant WL = keccak256("WHITELISTED_ROLE");
    bytes32 internal constant FULL_R = keccak256("FULL_RESTRICTED_STAKER_ROLE");
    bytes32 internal constant SOFT_R = keccak256("SOFT_RESTRICTED_STAKER_ROLE");

    function _watched() internal view returns (address[] memory w) {
        w = new address[](9);
        w[0] = actors[0]; w[1] = actors[1]; w[2] = actors[2]; w[3] = COMPOSER; w[4] = FR_TREASURY;
        w[5] = YIELD_SINK; w[6] = address(staking); w[7] = silo; w[8] = address(this);
    }

    modifier watch(bool adminRescue) {
        address[] memory w = _watched();
        uint256[] memory b0 = new uint256[](w.length); bool[] memory bl0 = new bool[](w.length); bool[] memory wl0 = new bool[](w.length);
        for (uint256 i = 0; i < w.length; i++) { b0[i] = itry.balanceOf(w[i]); bl0[i] = itry.hasRole(BL, w[i]); wl0[i] = itry.hasRole(WL, w[i]); }
        uint8 s0 = uint8(itry.transferState());
        _;
        uint8 s1 = uint8(itry.transferState());
        for (uint256 i = 0; i < w.length; i++) {
            if (itry.balanceOf(w[i]) == b0[i] || adminRescue) continue;
            if (bl0[i] && itry.hasRole(BL, w[i])) flagBlacklistMoved = true;
            if (s0 == 1 && s1 == 1 && !wl0[i] && !itry.hasRole(WL, w[i])) flagWhitelistMoved = true;
            if (s0 == 0 && s1 == 0) flagDisabledMoved = true;
        }
        _priceCheck();
    }

    function _priceCheck() internal {
        if (staking.totalSupply() == 0) return;
        uint256 p = staking.convertToAssets(1e18);
        if (ghostMaxSharePrice > 0 && p * 1000 < ghostMaxSharePrice * 999) flagSharePriceDrop = true;
        if (p > ghostMaxSharePrice) ghostMaxSharePrice = p;
    }

    function _a() internal view returns (address) { return currentActor; }

    // ---------------- helpers ----------------
    function hunt_warp(uint256 s) public { vm.warp(block.timestamp + between(s, 1, 8 days)); vm.roll(block.number + 1); _priceCheck(); }
    function hunt_switchActor(uint256 i) public { currentActor = actors[i % actors.length]; }

    // ---------------- issuer / vault ----------------
    function issuer_mint(uint256 amt) public watch(false) /// @money
    {
        vm.prank(_a()); issuer.mintITRY(between(amt, 1e6, 1e25), 0);
    }

    function issuer_redeem(uint256 amt) public watch(false) /// @money
    {
        uint256 bal = itry.balanceOf(_a()); if (bal == 0) return;
        uint256 c0 = issuer.getCollateralUnderCustody();
        vm.prank(_a()); bool fromBuffer = issuer.redeemITRY(between(amt, 1, bal), 0);
        if (!fromBuffer) ghostCustOwed += c0 - issuer.getCollateralUnderCustody();
    }

    function vault_rebalance() public watch(false) /// @money
    {
        fav.rebalanceFunds();
    }

    function custodian_topUp(uint256 amt) public watch(false) {
        uint256 bal = dlf.balanceOf(CUSTODIAN); uint256 free = bal > ghostCustOwed ? bal - ghostCustOwed : 0; if (free == 0) return;
        vm.prank(CUSTODIAN); dlf.transfer(address(fav), between(amt, 1, free));
    }

    function custodian_payout(uint256 amt) public watch(false) {
        uint256 bal = dlf.balanceOf(CUSTODIAN); uint256 m = ghostCustOwed < bal ? ghostCustOwed : bal; if (m == 0) return;
        uint256 x = between(amt, 1, m);
        vm.prank(CUSTODIAN); dlf.transfer(TREASURY, x); ghostCustOwed -= x;
    }

    function admin_processYield() public watch(false) /// @money
    {
        issuer.processAccumulatedYield();
    }

    function admin_raiseNav(uint256 bps) public watch(false) {
        uint256 p = oracle.price(); uint256 np = p + p * between(bps, 0, 500) / 10000; if (np > 10e18) return;
        oracle.set(np);
    }

    function admin_setIssuerFees(uint256 m, uint256 r) public watch(false) {
        issuer.setMintFeeInBPS(between(m, 0, 500)); issuer.setRedemptionFeeInBPS(between(r, 0, 500));
    }

    function admin_setBuffer(uint256 bps, uint256 minBal) public watch(false) {
        fav.setTargetBufferPercentage(between(bps, 0, 10000)); fav.setMinimumBufferBalance(between(minBal, 0, 1e24));
    }

    function admin_burnExcess(uint256 amt) public watch(false) /// @money
    {
        uint256 bal = itry.balanceOf(address(this)); if (bal == 0) return;
        issuer.burnExcessITry(between(amt, 1, bal));
    }

    // ---------------- staking (wiTRY) ----------------
    function stake_deposit(uint256 amt) public watch(false) /// @money
    {
        uint256 bal = itry.balanceOf(_a()); if (bal == 0) return;
        uint256 a = between(amt, 1, bal);
        vm.prank(_a()); staking.deposit(a, _a()); ghostStakeIn += a;
    }

    function stake_mint(uint256 sh) public watch(false) /// @money
    {
        uint256 bal = itry.balanceOf(_a()); if (bal == 0) return;
        uint256 s = between(sh, 1, staking.previewDeposit(bal));
        uint256 b0 = itry.balanceOf(_a());
        vm.prank(_a()); staking.mint(s, _a()); ghostStakeIn += b0 - itry.balanceOf(_a());
    }

    function stake_cooldownShares(uint256 sh) public watch(false) /// @money
    {
        uint256 m = staking.maxRedeem(_a()); if (m == 0) return;
        vm.prank(_a()); staking.cooldownShares(between(sh, 1, m));
    }

    function stake_cooldownAssets(uint256 a) public watch(false) /// @money
    {
        uint256 m = staking.maxWithdraw(_a()); if (m == 0) return;
        vm.prank(_a()); staking.cooldownAssets(between(a, 1, m));
    }

    function stake_unstake() public watch(false) /// @money
    {
        (uint104 end, uint152 amt) = staking.cooldowns(_a());
        uint256 b0 = itry.balanceOf(_a());
        bool matured = amt > 0 && (block.timestamp >= end || staking.cooldownDuration() == 0);
        bool free = uint8(itry.transferState()) == 2 && !itry.hasRole(BL, _a());
        vm.prank(_a());
        try staking.unstake(_a()) {
            uint256 got = itry.balanceOf(_a()) - b0; ghostStakeOut += got;
            if (got > amt) flagOverClaim = true;
        } catch {
            if (matured && free) flagMaturedStuck = true;
        }
    }

    function stake_fastRedeem(uint256 sh) public watch(false) /// @money
    {
        uint256 m = staking.maxRedeem(_a()); if (m == 0) return;
        uint256 s = between(sh, 1, m);
        uint256 prev = staking.previewRedeem(s); uint256 fee = prev * staking.fastRedeemFeeInBPS() / 10000;
        uint256 r0 = itry.balanceOf(_a()); uint256 t0 = itry.balanceOf(FR_TREASURY);
        vm.prank(_a()); staking.fastRedeem(s, _a(), _a());
        uint256 r = itry.balanceOf(_a()) - r0; uint256 t = itry.balanceOf(FR_TREASURY) - t0;
        ghostStakeOut += r + t;
        if (r + t > prev + 2 || r > prev - fee + 2 || t + 2 < fee) flagFeeWrong = true;
    }

    function stake_fastWithdraw(uint256 a) public watch(false) /// @money
    {
        uint256 m = staking.maxWithdraw(_a()); if (m == 0) return;
        uint256 x = between(a, 1, m);
        uint256 fee = x * staking.fastRedeemFeeInBPS() / 10000;
        uint256 r0 = itry.balanceOf(_a()); uint256 t0 = itry.balanceOf(FR_TREASURY); uint256 s0 = staking.balanceOf(_a());
        uint256 shPrev = staking.previewWithdraw(x);
        vm.prank(_a()); staking.fastWithdraw(x, _a(), _a());
        uint256 r = itry.balanceOf(_a()) - r0; uint256 t = itry.balanceOf(FR_TREASURY) - t0;
        ghostStakeOut += r + t;
        if (r + t > x + 2 || r > x - fee + 2 || s0 - staking.balanceOf(_a()) + 2 < shPrev) flagFeeWrong = true;
    }

    function stake_redeem(uint256 sh) public watch(false) /// @money
    {
        uint256 m = staking.maxRedeem(_a()); if (m == 0) return;
        uint256 b0 = itry.balanceOf(_a());
        vm.prank(_a()); staking.redeem(between(sh, 1, m), _a(), _a());
        ghostStakeOut += itry.balanceOf(_a()) - b0;
    }

    function stake_withdraw(uint256 a) public watch(false) /// @money
    {
        uint256 m = staking.maxWithdraw(_a()); if (m == 0) return;
        uint256 b0 = itry.balanceOf(_a());
        vm.prank(_a()); staking.withdraw(between(a, 1, m), _a(), _a());
        ghostStakeOut += itry.balanceOf(_a()) - b0;
    }

    function stake_transferShares(uint256 to, uint256 sh) public watch(false) {
        uint256 bal = staking.balanceOf(_a()); if (bal == 0) return;
        vm.prank(_a()); staking.transfer(actors[to % actors.length], between(sh, 1, bal));
    }

    function rewarder_transferInRewards(uint256 amt) public watch(false) /// @money
    {
        uint256 bal = itry.balanceOf(address(this)); if (bal == 0) return;
        uint256 a = between(amt, 1, bal < 1e24 ? bal : 1e24);
        staking.transferInRewards(a); ghostRewardsIn += a;
    }

    function admin_setCooldown(uint256 d) public watch(false) { staking.setCooldownDuration(uint24(between(d, 0, 90 days))); }
    function admin_setVesting(uint256 p) public watch(false) { staking.setVestingPeriod(between(p, 1 hours, 30 days)); }
    function admin_setFastFee(uint256 f) public watch(false) { staking.setFastRedeemFee(uint16(between(f, 1, 2000))); }

    function admin_stakeRestrict(uint256 i, bool full, bool on) public watch(false) {
        address u = actors[i % actors.length];
        if (on) staking.addToBlacklist(u, full); else staking.removeFromBlacklist(u, full);
    }

    function admin_stakeRedistribute(uint256 i, uint256 j, bool burnToVest) public watch(true) /// @money
    {
        address to = burnToVest ? address(0) : actors[j % actors.length];
        staking.redistributeLockedAmount(actors[i % actors.length], to);
    }

    // composer (crosschain entry points of StakediTryCrosschain; composer holds bridged shares for users)
    function composer_receiveShares(uint256 sh) public watch(false) {
        uint256 bal = staking.balanceOf(_a()); if (bal == 0) return;
        vm.prank(_a()); staking.transfer(COMPOSER, between(sh, 1, bal));
    }

    function composer_cooldownShares(uint256 r, uint256 sh) public watch(false) /// @money
    {
        uint256 m = staking.maxRedeem(COMPOSER); if (m == 0) return;
        vm.prank(COMPOSER); staking.cooldownSharesByComposer(between(sh, 1, m), actors[r % actors.length]);
    }

    function composer_unstake(uint256 r) public watch(false) /// @money
    {
        address u = actors[r % actors.length];
        (, uint152 amt) = staking.cooldowns(u);
        uint256 b0 = itry.balanceOf(COMPOSER);
        vm.prank(COMPOSER); staking.unstakeThroughComposer(u);
        uint256 got = itry.balanceOf(COMPOSER) - b0; ghostStakeOut += got;
        if (got > amt) flagOverClaim = true;
    }

    function composer_fastRedeem(uint256 sh) public watch(false) /// @money
    {
        uint256 m = staking.maxRedeem(COMPOSER); if (m == 0) return;
        uint256 s = between(sh, 1, m);
        uint256 prev = staking.previewRedeem(s);
        uint256 r0 = itry.balanceOf(COMPOSER); uint256 t0 = itry.balanceOf(FR_TREASURY);
        vm.prank(COMPOSER); staking.fastRedeemThroughComposer(s, actors[0], COMPOSER);
        uint256 r = itry.balanceOf(COMPOSER) - r0; uint256 t = itry.balanceOf(FR_TREASURY) - t0;
        ghostStakeOut += r + t;
        if (r + t > prev + 2) flagFeeWrong = true;
    }

    // ---------------- iTry token ----------------
    function itry_transfer(uint256 to, uint256 amt) public watch(false) {
        uint256 bal = itry.balanceOf(_a()); if (bal == 0) return;
        vm.prank(_a()); itry.transfer(actors[to % actors.length], between(amt, 1, bal));
    }

    function itry_transferFrom(uint256 spender, uint256 to, uint256 amt) public watch(false) {
        uint256 bal = itry.balanceOf(_a()); if (bal == 0) return;
        address sp = actors[spender % actors.length]; uint256 x = between(amt, 1, bal);
        vm.prank(_a()); itry.approve(sp, x);
        vm.prank(sp); itry.transferFrom(_a(), actors[to % actors.length], x);
    }

    function itry_burn(uint256 amt) public watch(false) {
        uint256 bal = itry.balanceOf(_a()); if (bal == 0) return;
        vm.prank(_a()); itry.burn(between(amt, 1, bal));
    }

    function admin_itryBlacklist(uint256 i, bool on) public watch(false) {
        address[] memory u = new address[](1); u[0] = actors[i % actors.length];
        if (on) itry.addBlacklistAddress(u); else itry.removeBlacklistAddress(u);
    }

    function admin_itryWhitelist(uint256 i, bool on) public watch(false) {
        address[] memory u = new address[](1); u[0] = actors[i % actors.length];
        if (on) itry.addWhitelistAddress(u); else itry.removeWhitelistAddress(u);
    }

    function admin_setTransferState(uint8 s) public watch(false) { itry.updateTransferState(IiTryDefinitions.TransferState(s % 3)); }

    function admin_itryRedistribute(uint256 i, uint256 j) public watch(true) {
        itry.redistributeLockedAmount(actors[i % actors.length], actors[j % actors.length]);
    }

    // ================= crosschain (RECHECK, offline LZ mock) =================
    bytes internal constant OPT3 = hex"0003"; // empty type-3 options header
    function _sp(uint32 dst, address to, uint256 amt, uint256 minAmt, bytes memory compose, bytes memory cmd) internal pure returns (SendParam memory) {
        return SendParam(dst, bytes32(uint256(uint160(to))), amt, minAmt, OPT3, compose, cmd);
    }
    function _soft(address a) internal view returns (bool) { return staking.hasRole(SOFT_R, a); }

    /// hub -> spoke iTry bridge (user-style minAmount: 0.5% slippage)
    function x_bridgeITryToSpoke(uint256 amt) public watch(false) /// @money
    {
        uint256 bal = itry.balanceOf(_a()); if (bal < 1e12) return; amt = between(amt, 1e12, bal);
        vm.prank(_a()); itryAdapter.send(_sp(spokeEid, _a(), amt, amt * 995 / 1000, "", ""), MessagingFee(0, 0), _a());
        _lzTagLast(0);
    }
    function x_bridgeITryToHub(uint256 amt) public watch(false) /// @money
    {
        uint256 bal = itrySpoke.balanceOf(_a()); if (bal < 1e12) return; amt = between(amt, 1e12, bal);
        vm.prank(_a()); itrySpoke.send(_sp(hubEid, _a(), amt, amt * 995 / 1000, "", ""), MessagingFee(0, 0), _a());
        _lzTagLast(0);
    }
    function x_bridgeSharesToSpoke(uint256 sh) public watch(false) /// @money
    {
        uint256 bal = staking.balanceOf(_a()); if (bal < 1e12) return; sh = between(sh, 1e12, bal);
        vm.prank(_a()); shareAdapter.send(_sp(spokeEid, _a(), sh, sh * 995 / 1000, "", ""), MessagingFee(0, 0), _a());
        _lzTagLast(0);
    }
    function x_bridgeSharesToHub(uint256 sh) public watch(false) /// @money
    {
        uint256 bal = shareSpoke.balanceOf(_a()); if (bal < 1e12) return; sh = between(sh, 1e12, bal);
        vm.prank(_a()); shareSpoke.send(_sp(hubEid, _a(), sh, sh * 995 / 1000, "", ""), MessagingFee(0, 0), _a());
        _lzTagLast(0);
    }
    /// composer.depositAndSend called directly on the hub (dst = hub or spoke)
    function x_composerDepositAndSend(uint256 amt, bool toSpoke) public watch(false) xflow /// @money
    {
        uint256 bal = itry.balanceOf(_a()); if (bal < 1e12) return; amt = between(amt, 1e12, bal);
        bool soft = _soft(_a());
        vm.prank(_a()); composer.depositAndSend(amt, _sp(toSpoke ? spokeEid : hubEid, _a(), 0, 0, "", ""), _a());
        if (soft) flagRestrictedGotShares = true; // call succeeded: a soft-restricted staker minted shares
    }
    /// spoke iTry -> hub composer compose: deposit, shares sent back to the spoke
    function x_spokeStake(uint256 amt) public watch(false) /// @money
    {
        uint256 bal = itrySpoke.balanceOf(_a()); if (bal < 1e12) return; amt = between(amt, 1e12, bal);
        bytes memory cm = abi.encode(_sp(spokeEid, _a(), 0, 0, "", ""), uint256(0));
        vm.prank(_a()); itrySpoke.send(_sp(hubEid, address(composer), amt, 0, cm, ""), MessagingFee(0, 0), _a());
        if (_soft(_a())) pendingRestrictedStake++; else pendingFreeStake++;
        _lzTagLast(1);
    }
    /// spoke wiTRY -> hub composer: INITIATE_COOLDOWN or FAST_REDEEM (assets back to spoke)
    function x_spokeShareCmd(uint256 sh, bool fast) public watch(false) /// @money
    {
        uint256 bal = shareSpoke.balanceOf(_a()); if (bal < 1e12) return; sh = between(sh, 1e12, bal);
        _spokeShareSend(sh, fast ? bytes("FAST_REDEEM") : bytes("INITIATE_COOLDOWN"));
    }
    function _spokeShareSend(uint256 sh, bytes memory cmd) internal {
        SendParam memory sp = _sp(hubEid, address(composer), sh, 0, abi.encode(_sp(spokeEid, _a(), 0, 0, "", cmd), uint256(0)), cmd);
        vm.prank(_a()); shareSpoke.send(sp, MessagingFee(0, 0), _a());
        _lzTagLast(2);
    }
    /// spoke UnstakeMessenger.unstake -> hub composer unstakes the matured cooldown and returns iTry to the spoke
    function x_spokeUnstake(uint256 alloc) public watch(false) /// @money
    {
        alloc = between(alloc, 1, 0.01 ether);
        vm.prank(_a()); messenger.unstake{value: alloc}(alloc);
        _lzTagLast(3);
    }

    // deliveries: attribute crosschain staking flows so the restriction-parity check sees compose deposits
    // crosschain paths move iTry in/out of staking+silo outside the ghost-updating wrappers: attribute by balance delta
    modifier xflow() {
        uint256 b0 = itry.balanceOf(address(staking)) + itry.balanceOf(silo);
        _;
        uint256 b1 = itry.balanceOf(address(staking)) + itry.balanceOf(silo);
        if (b1 > b0) ghostStakeIn += b1 - b0; else ghostStakeOut += b0 - b1;
    }
    modifier lzTrack() {
        uint256 s0 = staking.totalSupply();
        _;
        if (staking.totalSupply() > s0 && pendingRestrictedStake > 0) {
            if (pendingFreeStake == 0) flagRestrictedGotShares = true;
            pendingRestrictedStake--;
        } else if (staking.totalSupply() > s0 && pendingFreeStake > 0) pendingFreeStake--;
    }
    function lz_deliver(uint256 i) public override watch(false) xflow lzTrack { _lzTracked(0, i); }
    function lz_deliverNext() public override watch(false) xflow lzTrack { _lzTracked(1, 0); }
    function lz_deliverAll() public override watch(false) xflow lzTrack { _lzTracked(2, 0); }
    function lz_deliverCompose(uint256 i) public override watch(false) xflow lzTrack { _lzTracked(3, i); }

    /// README-documented admin states that legitimately block transfers (transfer state not FULLY_ENABLED, any
    /// blacklisted/restricted actor): deliveries reverting then are not "clean" reverts
    /// user-error reverts (not protocol breaks): unstake with nothing in cooldown, or before the cooldown matured
    function _lzUserError(bytes memory err) internal view override returns (bool) {
        bytes4 s = _sel(err);
        return s == IwiTryVaultComposer.NoAssetsToUnstake.selector
            || s == bytes4(keccak256("InvalidCooldown()")); // unstake arrives before the cooldown matured (0xe8ebb09a)
    }
    /// silent failure: a FAST_REDEEM compose (flow 2) that sends wiTRY shares back to the spoke instead of iTry
    /// (VaultComposerSync try/catch refund) while fast redeem is enabled
    function _lzComposeSilentFail(uint256 i, uint256 pk0) internal view override returns (bool) {
        if (_lzComposeFlow(i) != 2 || !staking.fastRedeemEnabled()) return false;
        bytes32 sa = bytes32(uint256(uint160(address(shareAdapter))));
        for (uint256 k = pk0; k < lzHub.packetCount(); k++) if (lzHub.packetSender(k) == sa) return true;
        return false;
    }
    function _lzAdminFrozen() internal view override returns (bool) {
        if (uint8(itry.transferState()) != 2) return true;
        for (uint256 i = 0; i < actors.length; i++)
            if (itry.hasRole(BL, actors[i]) || staking.hasRole(FULL_R, actors[i]) || itrySpoke.blacklisted(actors[i]) || shareSpoke.blackList(actors[i])) return true;
        return false;
    }
}
