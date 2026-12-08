// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;
/// hunt-engine: mixin for Chimera harnesses that need cross-chain flows offline. Usage in an AI harness:
///   Setup:            contract Setup is BaseSetup, HuntLzBase { ... _lzInit(2); hubEp = lzEp[0]; spokeEp = lzEp[1]; ...
///                     deploy each OApp/OFT with address(lzEp[k]) as its endpoint, then setPeer both ways }
///   TargetFunctions:  inherit HuntLzTargets to get lz_* wrappers (deliver / reorder / delay / fail / compose)
///   Properties:       HuntLzProps gives property_lz_no_natural_revert (a message or compose that reverted while no
///                     failure was injected = funds/state stuck by application logic, e.g. minAmount==amount dust revert)
import {vm} from "@chimera/Hevm.sol";
import {HuntLzHub, HuntLzEndpoint} from "./HuntLzMock.sol";

abstract contract HuntLzBase {
    HuntLzHub internal lzHub;
    HuntLzEndpoint[] internal lzEp;
    uint32 internal constant LZ_EID0 = 30101;
    function _lzInit(uint256 chains) internal {
        lzHub = new HuntLzHub();
        for (uint256 i = 0; i < chains; i++) {
            lzEp.push(new HuntLzEndpoint(uint32(LZ_EID0 + i), lzHub));
            vm.deal(address(lzEp[i]), 1000 ether);     // executor float for lzReceive / lzCompose values
        }
    }
    function _b32(address a) internal pure returns (bytes32) { return bytes32(uint256(uint160(a))); }
    uint256 internal lzCleanReverts; bytes internal lzLastCleanRevert;
    /// override: true while the system is in a documented admin-paused / frozen / blacklist state
    function _lzAdminFrozen() internal view virtual returns (bool) { return false; }
    /// override: true when `err` is a DOCUMENTED user-precondition revert (e.g. NoAssetsToUnstake: the user sent an
    /// unstake with no matured cooldown). Classify by selector against the in-scope error list only; never list a
    /// slippage/min-amount/accounting error here. Such reverts are counted in lzUserErrorReverts and never break the
    /// clean properties, so user-error noise cannot mask a real stuck-message bug (HANDOFF 13.1).
    function _lzUserError(bytes memory err) internal view virtual returns (bool) { err; return false; }
    /// override: true when compose i was delivered without reverting but the app refunded / failed silently (e.g. a new
    /// packet from index pk0 on sends the input token back to the source chain); default: no silent-failure signal
    function _lzComposeSilentFail(uint256 i, uint256 pk0) internal view virtual returns (bool) { i; pk0; return false; }
    uint256 internal lzSilentFails;
    uint256 internal lzUserErrorReverts;
    /// per-selector revert counts (reporting: which errors the fuzzer saw), and flow-scoped clean reverts
    mapping(bytes4 => uint256) internal lzRevertsBySel; bytes4[] internal lzRevertSels;
    uint8 internal constant LZ_FLOWS = 4;
    uint256[4] internal lzFlowCleanReverts;
    mapping(uint256 => uint8) internal lzFlowOfPacket; mapping(uint256 => uint8) internal lzFlowOfCompose;
    /// call right after a wrapper's send: tags the newest packet (and its future composes) with a flow id 0..3 so a
    /// revert in one flow breaks only that flow's property (one broken global property masks all its other causes)
    function _lzTagLast(uint8 flow) internal {
        uint256 n = lzHub.packetCount(); if (n > 0) lzFlowOfPacket[n - 1] = flow % LZ_FLOWS;
    }
    function _lzTagCompose(uint256 i, uint8 flow) internal { lzFlowOfCompose[i] = flow % LZ_FLOWS; }
    /// a compose inherits its packet's flow unless the harness tagged it
    function _lzComposeFlow(uint256 i) internal view returns (uint8) {
        if (lzFlowOfCompose[i] != 0) return lzFlowOfCompose[i];
        bytes32 g = lzHub.composeGuid(i);
        for (uint256 k = lzHub.packetCount(); k > 0; k--) { (,,, bytes32 pg,,) = lzHub.packetInfo(k - 1); if (pg == g) return lzFlowOfPacket[k - 1]; }
        return 0;
    }
    function _sel(bytes memory err) internal pure returns (bytes4 s) { if (err.length >= 4) assembly { s := mload(add(err, 32)) } }
}

abstract contract HuntLzTargets is HuntLzBase {
    // virtual so a harness can wrap deliveries with its own ghost-tracking modifiers; call _lzTracked(...) inside
    function lz_deliver(uint256 i) public virtual { _lzTracked(0, i); }
    function lz_deliverNext() public virtual { _lzTracked(1, 0); }
    function lz_deliverAll() public virtual { _lzTracked(2, 0); }
    function lz_deliverCompose(uint256 i) public virtual { _lzTracked(3, i); }
    function lz_setDelay(uint256 d) public { lzHub.setDelay(d % 2 days); }
    function lz_injectFailure(uint8 n) public { lzHub.setFailNext(n % 3); }

    /// delivery + attribution: a natural revert that happens while the harness says the system is NOT in a documented
    /// paused/frozen/restricted admin state counts as "clean" (one root cause can't mask another behind admin noise)
    /// kind 2 (deliver all) is delivered one item at a time so each revert is attributed to its own packet/compose
    function _lzTracked(uint8 kind, uint256 i) internal {
        if (kind == 2) {
            uint256 m = 8; uint256 n = lzHub.packetCount();
            for (uint256 k = 0; k < n && m > 0; k++) { (,,,,, bool done) = lzHub.packetInfo(k); if (!done) { _lzOne(0, k); m--; } }
            m = 8; n = lzHub.composeCount();
            for (uint256 k = 0; k < n && m > 0; k++) { _lzOne(3, k); m--; }
        } else _lzOne(kind, i);
    }
    function _lzOne(uint8 kind, uint256 i) internal {
        uint256 n0 = lzHub.naturalReverts(); uint256 pk0 = lzHub.packetCount();
        if (kind == 0) lzHub.deliver(i);
        else if (kind == 1) lzHub.deliverNext();
        else lzHub.deliverCompose(i);
        if (lzHub.naturalReverts() == n0) {
            // composers that try/catch and refund (LZ VaultComposerSync) never revert: the harness names a silent failure
            if (kind == 3 && !_lzAdminFrozen() && _lzComposeSilentFail(i, pk0)) {
                lzSilentFails++; lzCleanReverts++; lzFlowCleanReverts[_lzComposeFlow(i) % LZ_FLOWS]++;
            }
            return;
        }
        bytes memory err = lzHub.lastRevert();
        bytes4 s = _sel(err);
        if (lzRevertsBySel[s] == 0) lzRevertSels.push(s);
        lzRevertsBySel[s]++;
        if (_lzAdminFrozen()) return;
        if (_lzUserError(err)) { lzUserErrorReverts++; return; }
        lzCleanReverts++; lzLastCleanRevert = err;
        uint256 idx = lzHub.lastRevertPacket();
        uint8 f = lzHub.lastRevertWasCompose() ? _lzComposeFlow(idx) : lzFlowOfPacket[idx];
        lzFlowCleanReverts[f % LZ_FLOWS]++;
    }
}

abstract contract HuntLzProps is HuntLzBase {
    /// promise B05/G05: with no injected failure, every cross-chain message and compose executes (nothing stuck by app logic)
    function property_lz_no_natural_revert() public view returns (bool) { return address(lzHub) == address(0) || lzHub.naturalReverts() == 0; }
    /// same, ignoring reverts while the harness reports a documented admin pause/freeze/blacklist state (_lzAdminFrozen)
    /// and ignoring documented user-precondition reverts (_lzUserError)
    function property_lz_no_clean_revert() public view returns (bool) { return lzCleanReverts == 0; }
    /// flow-scoped copies: tag sends with _lzTagLast(flow); untagged messages are flow 0
    function property_lz_flow0_no_clean_revert() public view returns (bool) { return lzFlowCleanReverts[0] == 0; }
    function property_lz_flow1_no_clean_revert() public view returns (bool) { return lzFlowCleanReverts[1] == 0; }
    function property_lz_flow2_no_clean_revert() public view returns (bool) { return lzFlowCleanReverts[2] == 0; }
    function property_lz_flow3_no_clean_revert() public view returns (bool) { return lzFlowCleanReverts[3] == 0; }
}
