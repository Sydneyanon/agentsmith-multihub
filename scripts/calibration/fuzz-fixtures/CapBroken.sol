// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// FUZZ-TOOLS smoke fixture (synthetic, written for the smoke test; no external data).
/// The cap is NOT enforced: one `add` with `by` above 10, or a few smaller ones, breaks the invariant `count <= CAP`.
/// Expected: Medusa and Echidna both report the invariant as FAILED.
contract CapBroken {
    uint256 public constant CAP = 10;
    uint256 public count;

    function add(uint8 by) external {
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
