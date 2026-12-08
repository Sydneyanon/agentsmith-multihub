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
    function _lzTracked(uint8 kind, uint256 i) internal {
        uint256 n0 = lzHub.naturalReverts();
        if (kind == 0) lzHub.deliver(i);
        else if (kind == 1) lzHub.deliverNext();
        else if (kind == 2) { lzHub.deliverAll(8); lzHub.deliverAllCompose(8); }
        else lzHub.deliverCompose(i);
        if (lzHub.naturalReverts() > n0 && !_lzAdminFrozen()) { lzCleanReverts++; lzLastCleanRevert = lzHub.lastRevert(); }
    }
}

abstract contract HuntLzProps is HuntLzBase {
    /// promise B05/G05: with no injected failure, every cross-chain message and compose executes (nothing stuck by app logic)
    function property_lz_no_natural_revert() public view returns (bool) { return address(lzHub) == address(0) || lzHub.naturalReverts() == 0; }
    /// same, ignoring reverts while the harness reports a documented admin pause/freeze/blacklist state (_lzAdminFrozen)
    function property_lz_no_clean_revert() public view returns (bool) { return lzCleanReverts == 0; }
}
