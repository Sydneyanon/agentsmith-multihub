// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import { IERC20 } from "oz/token/ERC20/IERC20.sol";

library SafeERC20 {
    function safeTransfer(IERC20 token, address to, uint256 value) internal {
        token.transfer(to, value);
    }

    function safeTransferFrom(IERC20 token, address from, address to, uint256 value) internal {
        token.transferFrom(from, to, value);
    }
}
