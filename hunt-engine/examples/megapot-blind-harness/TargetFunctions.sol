// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;
// Blind AI-step target functions: one clamped wrapper per user / LP / keeper / bridge / admin entry point.
// Ticket numbers are generated valid (5 distinct normals in [1, ballMax], bonusball in [1, bonusballMax]) from a seed,
// with an option to repeat the previous ticket (duplicates are a documented feature). No scripted sequences.
import {BaseTargetFunctions} from "@chimera/BaseTargetFunctions.sol";
import {vm} from "@chimera/Hevm.sol";
import {Properties} from "./Properties.sol";
import {IJackpot} from "contracts/interfaces/IJackpot.sol";
import {Jackpot} from "contracts/Jackpot.sol";
import {JackpotBridgeManager} from "contracts/JackpotBridgeManager.sol";
import {JackpotLPManager} from "contracts/JackpotLPManager.sol";
import {IJackpotTicketNFT} from "contracts/interfaces/IJackpotTicketNFT.sol";
import {IERC721} from "@openzeppelin/contracts/token/ERC721/IERC721.sol";

abstract contract TargetFunctions is BaseTargetFunctions, Properties {
    bytes4 internal constant ERC20_INSUFFICIENT = 0xe450d38c; // ERC20InsufficientBalance(address,uint256,uint256)
    uint8[5] internal lastNormals; uint8 internal lastBonus;

    function _a() internal view returns (address) { return currentActor; }
    function _k() internal view returns (uint256) { for (uint256 i = 0; i < actors.length; i++) if (actors[i] == currentActor) return actorKeys[i]; return actorKeys[0]; }
    function _noteRevert(bytes memory err) internal { if (err.length >= 4 && bytes4(err) == ERC20_INSUFFICIENT) flagInsolvent = true; }

    function _tickets(uint256 seed, uint256 n, bool dup) internal returns (IJackpot.Ticket[] memory t) {
        Jackpot.DrawingState memory d = jackpot.getDrawingState(jackpot.currentDrawingId());
        t = new IJackpot.Ticket[](n);
        for (uint256 j = 0; j < n; j++) {
            uint8[] memory nm = new uint8[](5);
            if (dup && lastBonus != 0 && lastBonus <= d.bonusballMax && lastNormals[4] <= d.ballMax) {
                for (uint256 q = 0; q < 5; q++) nm[q] = lastNormals[q];
                t[j] = IJackpot.Ticket(nm, lastBonus); continue;
            }
            uint256 bm = d.ballMax; uint256 used; uint256 s = uint256(keccak256(abi.encode(seed, j)));
            for (uint256 q = 0; q < 5; q++) {
                uint256 x = (s >> (q * 16)) % bm + 1;
                while (used & (1 << x) != 0) x = x % bm + 1;
                used |= 1 << x;
            }
            uint256 c;
            for (uint256 x = 1; x <= bm && c < 5; x++) if (used & (1 << x) != 0) nm[c++] = uint8(x);
            uint8 bb = uint8((s >> 100) % d.bonusballMax + 1);
            t[j] = IJackpot.Ticket(nm, bb);
            for (uint256 q = 0; q < 5; q++) lastNormals[q] = nm[q]; lastBonus = bb;
        }
    }
    function _refs(uint256 mode) internal view returns (address[] memory r, uint256[] memory sp) {
        if (mode % 3 == 0) return (r, sp);
        if (mode % 3 == 1) { r = new address[](1); sp = new uint256[](1); r[0] = referrers[0]; sp[0] = 1e18; return (r, sp); }
        r = new address[](2); sp = new uint256[](2); r[0] = referrers[0]; r[1] = referrers[1]; sp[0] = 0.3e18; sp[1] = 0.7e18;
    }
    function _record(uint256[] memory ids, bool bridged, uint256 refMode) internal {
        uint256 price = jackpot.getDrawingState(jackpot.currentDrawingId()).ticketPrice;
        uint256 net = refMode % 3 == 0 ? price : price - price * jackpot.referralFee() / 1e18;
        for (uint256 i = 0; i < ids.length; i++) { ticketIds.push(ids[i]); paidNet[ids[i]] = net; viaBridge[ids[i]] = bridged; }
    }

    // ---------------- helpers ----------------
    function hunt_switchActor(uint256 i) public { currentActor = actors[i % actors.length]; }
    function hunt_warp(uint256 s) public { vm.warp(block.timestamp + between(s, 1, 3 days)); vm.roll(block.number + 1); }

    // ---------------- players ----------------
    function player_buy(uint256 seed, uint256 n, uint256 refMode, bool dup, uint256 to) public /// @money
    {
        n = between(n, 1, 4);
        IJackpot.Ticket[] memory t = _tickets(seed, n, dup);
        (address[] memory r, uint256[] memory sp) = _refs(refMode);
        vm.prank(_a());
        uint256[] memory ids = jackpot.buyTickets(t, actors[to % actors.length], r, sp, bytes32("hunt"));
        _record(ids, false, refMode);
    }
    function player_claim(uint256 k, uint256 n) public /// @money
    {
        uint256 cur = jackpot.currentDrawingId(); uint256[] memory pick = new uint256[](between(n, 1, 4)); uint256 c;
        for (uint256 i = 0; i < ticketIds.length && c < pick.length; i++) {
            uint256 id = ticketIds[(i + k) % ticketIds.length];
            if (viaBridge[id] || nft.getTicketInfo(id).drawingId >= cur) continue;
            try IERC721(address(nft)).ownerOf(id) returns (address o) { if (o != _a()) continue; } catch { if (claimed[id]) { flagDoubleClaimProbe(id); } continue; }
            pick[c++] = id;
        }
        if (c == 0) return;
        assembly { mstore(pick, c) }
        uint256 owed;
        for (uint256 i = 0; i < c; i++) { uint256[] memory one = new uint256[](1); one[0] = pick[i];
            owed += calc.getTierPayout(nft.getTicketInfo(pick[i]).drawingId, jackpot.getTicketTierIds(one)[0]); }
        uint256 b0 = usdc.balanceOf(_a());
        vm.prank(_a());
        try jackpot.claimWinnings(pick) {
            for (uint256 i = 0; i < c; i++) { if (claimed[pick[i]]) flagDoubleClaim = true; claimed[pick[i]] = true; }
            if (usdc.balanceOf(_a()) - b0 > owed + 1) flagDoubleClaim = true;
        } catch (bytes memory err) { _noteRevert(err); }
    }
    function flagDoubleClaimProbe(uint256 id) internal { uint256[] memory one = new uint256[](1); one[0] = id;
        vm.prank(_a()); try jackpot.claimWinnings(one) { flagDoubleClaim = true; } catch {} }
    function player_transferTicket(uint256 k, uint256 to) public {
        if (ticketIds.length == 0) return; uint256 id = ticketIds[k % ticketIds.length];
        try IERC721(address(nft)).ownerOf(id) returns (address o) { if (o != _a()) return; } catch { return; }
        vm.prank(_a()); IERC721(address(nft)).transferFrom(_a(), actors[to % actors.length], id);
    }
    function referrer_claim(uint256 i) public /// @money
    {
        address r = i % 2 == 0 ? referrers[i / 2 % 2] : actors[i % actors.length];
        if (jackpot.referralFees(r) == 0) return;
        vm.prank(r); try jackpot.claimReferralFees() {} catch (bytes memory err) { _noteRevert(err); }
    }
    function player_emergencyRefund(uint256 k, uint256 n) public /// @money
    {
        uint256 cur = jackpot.currentDrawingId(); uint256[] memory pick = new uint256[](between(n, 1, 4)); uint256 c; uint256 paid;
        for (uint256 i = 0; i < ticketIds.length && c < pick.length; i++) {
            uint256 id = ticketIds[(i + k) % ticketIds.length];
            if (claimed[id] || viaBridge[id] || nft.getTicketInfo(id).drawingId != cur) continue;
            try IERC721(address(nft)).ownerOf(id) returns (address o) { if (o != _a()) continue; } catch { continue; }
            pick[c++] = id; paid += paidNet[id];
        }
        if (c == 0) return; assembly { mstore(pick, c) }
        uint256 b0 = usdc.balanceOf(_a());
        vm.prank(_a());
        try jackpot.emergencyRefundTickets(pick) {
            for (uint256 i = 0; i < c; i++) claimed[pick[i]] = true;
            if (usdc.balanceOf(_a()) - b0 > paid + 1) flagRefundTooBig = true;
        } catch (bytes memory err) { _noteRevert(err); }
    }

    // ---------------- LPs ----------------
    function lp_deposit(uint256 amt) public /// @money
    {
        vm.prank(_a()); jackpot.lpDeposit(between(amt, 1, 200_000 * USDC1));
    }
    function lp_initiateWithdraw(uint256 sh) public /// @money
    {
        JackpotLPManager.LP memory l = lpm.getLpInfo(_a());
        uint256 maxSh = l.consolidatedShares;
        if (l.lastDeposit.amount > 0 && l.lastDeposit.drawingId < jackpot.currentDrawingId())
            maxSh += l.lastDeposit.amount * 1e18 / lpm.getDrawingAccumulator(l.lastDeposit.drawingId);
        if (maxSh == 0) return;
        vm.prank(_a()); jackpot.initiateWithdraw(between(sh, 1, maxSh));
    }
    function lp_finalizeWithdraw() public /// @money
    {
        uint256 v = _lpValue(_a()); JackpotLPManager.LPValueBreakdown memory b = lpm.getLPValueBreakdown(_a());
        uint256 b0 = usdc.balanceOf(_a());
        vm.prank(_a());
        try jackpot.finalizeWithdraw() { if (usdc.balanceOf(_a()) - b0 > b.claimableWithdrawals + _tol(b.claimableWithdrawals)) flagLpOverpaid = true; v; }
        catch (bytes memory err) { _noteRevert(err); }
    }
    function lp_emergencyWithdraw() public /// @money
    {
        uint256 v = _lpValue(_a()); uint256 b0 = usdc.balanceOf(_a());
        vm.prank(_a());
        try jackpot.emergencyWithdrawLP() { if (usdc.balanceOf(_a()) - b0 > v + _tol(v)) flagLpOverpaid = true; }
        catch (bytes memory err) { _noteRevert(err); }
    }

    // ---------------- keeper / entropy ----------------
    function keeper_runJackpot(uint256 extra) public /// @money
    {
        Jackpot.DrawingState memory d = jackpot.getDrawingState(jackpot.currentDrawingId());
        if (d.jackpotLock || jackpot.emergencyMode()) return;
        if (block.timestamp <= d.drawingTime) vm.warp(d.drawingTime + 1);
        uint256 fee = jackpot.getEntropyCallbackFee();
        try jackpot.runJackpot{value: fee + between(extra, 0, 1e15)}() { pythSeq++; }
        catch { flagSettleStuck = true; }
    }
    function keeper_reveal(uint256 seed) public /// @money
    {
        Jackpot.DrawingState memory d = jackpot.getDrawingState(jackpot.currentDrawingId());
        if (!d.jackpotLock || pythSeq == 0 || jackpot.emergencyMode()) return;
        uint256 id0 = jackpot.currentDrawingId();
        try pyth.triggerCallback(uint64(pythSeq), PYTH_PROVIDER, bytes32(seed)) {
            if (jackpot.currentDrawingId() != id0 + 1) flagSettleStuck = true;
        } catch { flagSettleStuck = true; }
    }

    // ---------------- bridge manager (relay-based cross-chain claims) ----------------
    function bridge_buy(uint256 seed, uint256 n, uint256 refMode, uint256 forActor) public /// @money
    {
        n = between(n, 1, 3);
        IJackpot.Ticket[] memory t = _tickets(seed, n, false);
        (address[] memory r, uint256[] memory sp) = _refs(refMode);
        address rec = actors[forActor % actors.length];
        vm.prank(_a()); uint256[] memory ids = bridge.buyTickets(t, rec, r, sp, bytes32("bridge"));
        _record(ids, true, refMode);
    }
    function _bridgeTickets(uint256 k, uint256 n, bool settledOnly, bool anyOwner) internal view returns (uint256[] memory pick) {
        uint256 cur = jackpot.currentDrawingId(); pick = new uint256[](n); uint256 c;
        for (uint256 i = 0; i < ticketIds.length && c < n; i++) {
            uint256 id = ticketIds[(i + k) % ticketIds.length];
            if (!viaBridge[id] || claimed[id]) continue;
            if (settledOnly && nft.getTicketInfo(id).drawingId >= cur) continue;
            if (!anyOwner && bridge.ticketOwner(id) != _a()) continue;
            pick[c++] = id;
        }
        assembly { mstore(pick, c) }
    }
    function _sig(bytes32 h) internal returns (bytes memory) { (uint8 v, bytes32 r, bytes32 s) = vm.sign(_k(), h); return abi.encodePacked(r, s, v); }
    function bridge_claimTickets(uint256 k, uint256 n, uint256 to, bool anyOwner) public /// @money
    {
        uint256[] memory ids = _bridgeTickets(k, between(n, 1, 3), false, anyOwner); if (ids.length == 0) return;
        address rec = actors[to % actors.length];
        bytes memory sg = _sig(bridge.createClaimTicketEIP712Hash(ids, rec));
        vm.prank(_a());
        try bridge.claimTickets(ids, rec, sg) {
            for (uint256 i = 0; i < ids.length; i++) { viaBridge[ids[i]] = false; }
            if (anyOwner) for (uint256 i = 0; i < ids.length; i++) if (bridge.ticketOwner(ids[i]) != address(0)) flagForeignTicket = true;
        } catch {}
    }
    function bridge_claimWinnings(uint256 k, uint256 n, bool anyOwner) public /// @money
    {
        uint256[] memory ids = _bridgeTickets(k, between(n, 1, 3), true, anyOwner); if (ids.length == 0) return;
        uint256 owed;
        for (uint256 i = 0; i < ids.length; i++) { uint256[] memory one = new uint256[](1); one[0] = ids[i];
            owed += calc.getTierPayout(nft.getTicketInfo(ids[i]).drawingId, jackpot.getTicketTierIds(one)[0]); }
        if (owed == 0) return;
        // relay: approve the depository, which pulls exactly the claimed amount (net of referrer share) for the signer
        uint256 net = owed - owed * jackpot.getDrawingState(nft.getTicketInfo(ids[0]).drawingId).referralWinShare / 1e18;
        JackpotBridgeManager.RelayTxData memory rd = JackpotBridgeManager.RelayTxData(address(depository), address(depository),
            abi.encodeCall(depository.depositErc20, (address(bridge), address(usdc), net, bytes32(0))));
        bytes memory sg = _sig(bridge.createClaimWinningsEIP712Hash(ids, rd));
        uint256 d0 = usdc.balanceOf(address(depository)); bool foreign;
        for (uint256 i = 0; i < ids.length; i++) if (bridge.ticketOwner(ids[i]) != _a()) foreign = true;
        vm.prank(_a());
        try bridge.claimWinnings(ids, rd, sg) {
            for (uint256 i = 0; i < ids.length; i++) claimed[ids[i]] = true;
            if (foreign) flagForeignTicket = true;
            if (usdc.balanceOf(address(bridge)) > 0 && usdc.balanceOf(address(depository)) - d0 < net) flagBridgeLeak = true;
        } catch (bytes memory err) { _noteRevert(err); }
    }

    // ---------------- admin (owner = harness) ----------------
    function admin_setTicketPrice(uint256 p) public { jackpot.setTicketPrice(between(p, USDC1 / 2, 5 * USDC1)); }
    function admin_setNormalBallMax(uint256 m) public { jackpot.setNormalBallMax(uint8(between(m, 10, 40))); }
    function admin_setBonusballMin(uint256 m) public { jackpot.setBonusballMin(uint8(between(m, 1, 20))); }
    function admin_setLpEdgeTarget(uint256 e) public { jackpot.setLpEdgeTarget(between(e, 0.05e18, 0.6e18)); }
    function admin_setReserveRatio(uint256 r) public { jackpot.setReserveRatio(between(r, 0, 0.5e18)); }
    function admin_setReferralFee(uint256 f) public { jackpot.setReferralFee(between(f, 0, 0.2e18)); }
    function admin_setReferralWinShare(uint256 f) public { jackpot.setReferralWinShare(between(f, 0, 0.2e18)); }
    function admin_setProtocolFee(uint256 f) public { jackpot.setProtocolFee(between(f, 0, 0.25e18)); }
    function admin_setGovernancePoolCap(uint256 c) public { jackpot.setGovernancePoolCap(between(c, 1_000_000 * USDC1, 20_000_000 * USDC1)); }
    function admin_setDrawingDuration(uint256 s) public { jackpot.setDrawingDurationInSeconds(between(s, 1 hours, 7 days)); }
    function admin_emergency(bool on) public { if (on) jackpot.enableEmergencyMode(); else jackpot.disableEmergencyMode(); }
    function admin_lock(bool on) public { if (on) jackpot.lockJackpot(); else jackpot.unlockJackpot(); }
    function admin_purchases(bool on) public { if (on) jackpot.enableTicketPurchases(); else jackpot.disableTicketPurchases(); }
    function admin_minPayout(uint256 m) public { calc.setMinimumPayout(between(m, 0, 5 * USDC1)); }
}
