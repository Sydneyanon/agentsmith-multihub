// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// AT-ENF fixture: a test double (kind double). setPrice is an honest operation of governance only (§2.6).
contract MockOracle {
    uint256 internal price = 1e18;
    function setPrice(uint256 p) external { price = p; }
    function getPrice() external view returns (uint256) { return price; }
}
