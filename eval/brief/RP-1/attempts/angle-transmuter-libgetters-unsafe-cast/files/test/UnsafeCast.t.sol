// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;
import "forge-std/Test.sol";
import { LibGetters } from "../contracts/transmuter/libraries/LibGetters.sol";
import { LibStorage as s } from "../contracts/transmuter/libraries/LibStorage.sol";
import "../contracts/transmuter/Storage.sol";
import { MockToken } from "./MockToken.sol";

/// The test contract plays the Transmuter: it holds the diamond storage and the collateral
contract UnsafeCastTest is Test {
    MockToken internal token;

    function setUp() public {
        token = new MockToken();
        TransmuterStorage storage ts = s.transmuterStorage();
        ts.collateralList.push(address(token));
        ts.collaterals[address(token)].decimals = 18;
        // 1 stablecoin issued: normalizedStables * normalizer / 1e27 = 1e18
        ts.normalizedStables = 1e18;
        ts.normalizer = 1e27;
        (, uint256 issued, , , ) = LibGetters.getCollateralRatio();
        assertEq(issued, 1e18);
    }

    /// Heavily over-collateralized system is reported as 50% collateralized
    function testCollatRatioTruncatedWhenOvercollateralized() public {
        // collateral value such that the true ratio (BASE_9 units) is 2^64 + 5e8
        uint256 collateral = (uint256(type(uint64).max) + 1 + 5e8) * 1e9;
        token.mint(address(this), collateral);

        (uint64 collatRatio, uint256 stablecoinsIssued, , , ) = LibGetters.getCollateralRatio();
        uint256 trueRatio = (collateral * 1e9) / stablecoinsIssued;
        assertGt(trueRatio, 1e9); // the system really is over-collateralized
        // vulnerable: the uint64 cast wraps, the reported ratio is below 100% (under-collateralized)
        assertLt(uint256(collatRatio), 1e9);
        assertEq(uint256(collatRatio), trueRatio - (uint256(type(uint64).max) + 1));
    }

    /// Sanity: a normal 150% collateralized system reports 1.5e9
    function testCollatRatioNormalCase() public {
        token.mint(address(this), 15e17);
        (uint64 collatRatio, , , , ) = LibGetters.getCollateralRatio();
        assertEq(uint256(collatRatio), 15e8);
    }
}
