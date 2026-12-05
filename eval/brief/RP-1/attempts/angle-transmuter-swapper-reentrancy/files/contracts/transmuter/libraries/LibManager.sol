// SPDX-License-Identifier: BUSL-1.1
pragma solidity ^0.8.19;

import { IERC20 } from "oz/token/ERC20/IERC20.sol";

library LibManager {
    function transferRecipient(bytes memory) internal view returns (address) {
        return address(this);
    }

    function invest(uint256, bytes memory) internal {}

    function release(address token, address to, uint256 amount, bytes memory) internal {
        IERC20(token).transfer(to, amount);
    }

    function maxAvailable(bytes memory) internal pure returns (uint256) {
        return type(uint256).max;
    }
}
