// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// FUZZ-TOOLS smoke fixture (synthetic, written for the smoke test; no external data).
/// The same counter, with the cap enforced: no call sequence can make `count` exceed CAP.
/// Expected: Medusa and Echidna both report the invariant as PASSED (holds for the whole campaign).
contract CapHolds {
    uint256 public constant CAP = 10;
    uint256 public count;

    function add(uint8 by) external {
        if (count + by > CAP) return; // the cap is enforced: over-cap additions are ignored
        count += by;
    }

    function reset() external {
        count = 0;
    }

    /// Echidna property (prefix echidna_)
    function echidna_count_within_cap() external view returns (bool) {
        return count <= CAP;
    }

    /// Medusa property (prefix property_)
    function property_count_within_cap() external view returns (bool) {
        return count <= CAP;
    }
}
