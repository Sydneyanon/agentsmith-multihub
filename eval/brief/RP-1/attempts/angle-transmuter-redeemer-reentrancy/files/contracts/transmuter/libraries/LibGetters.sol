// SPDX-License-Identifier: BUSL-1.1
pragma solidity ^0.8.19;

import { IERC20 } from "oz/token/ERC20/IERC20.sol";

import { LibStorage as s } from "./LibStorage.sol";
import "../Storage.sol";
import "../../utils/Constants.sol";

library LibGetters {
    /// @dev Mirrors the real `getCollateralRatio`: the per-collateral `balances` entry is the LIVE token
    /// balance held by the Transmuter, read fresh on every call. `stablecoinsIssued` tracks the normalizer.
    function getCollateralRatio()
        internal
        view
        returns (
            uint64 collatRatio,
            uint256 stablecoinsIssued,
            address[] memory tokens,
            uint256[] memory balances,
            uint256[] memory subCollateralsTracker
        )
    {
        TransmuterStorage storage ts = s.transmuterStorage();
        address[] memory list = ts.collateralList;
        uint256 n = list.length;

        tokens = new address[](n);
        balances = new uint256[](n);
        subCollateralsTracker = new uint256[](n);

        uint256 totalValue;
        for (uint256 i; i < n; ++i) {
            tokens[i] = list[i];
            balances[i] = IERC20(list[i]).balanceOf(address(this));
            subCollateralsTracker[i] = i + 1;
            totalValue += balances[i];
        }

        stablecoinsIssued = (uint256(ts.normalizedStables) * uint256(ts.normalizer)) / BASE_27;

        // Pin the collateral ratio exactly at BASE_9 so the redemption uses the over-collateralized branch
        // with a neutral (1x) curve factor; this keeps the proportional-redemption formula clean.
        collatRatio = uint64(BASE_9);
    }
}
