// SPDX-License-Identifier: BUSL-1.1
pragma solidity ^0.8.19;

import { IERC20 } from "oz/token/ERC20/IERC20.sol";
import { SafeERC20 } from "oz/token/ERC20/utils/SafeERC20.sol";

library LibManager {
    using SafeERC20 for IERC20;

    function release(address token, address to, uint256 amount, bytes memory) internal {
        IERC20(token).safeTransfer(to, amount);
    }

    function transferRecognizedAssets(bytes memory) internal pure returns (uint256) {
        return 0;
    }
}
