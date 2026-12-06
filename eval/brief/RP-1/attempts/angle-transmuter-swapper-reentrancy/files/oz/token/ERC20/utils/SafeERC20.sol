// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import { IERC20 } from "oz/token/ERC20/IERC20.sol";

library SafeERC20 {
    function safeTransfer(IERC20 token, address to, uint256 value) internal {
        bool ok = token.transfer(to, value);
        require(ok);
    }

    function safeTransferFrom(IERC20 token, address from, address to, uint256 value) internal {
        bool ok = token.transferFrom(from, to, value);
        require(ok);
    }

    function safeApprove(IERC20 token, address spender, uint256 value) internal {
        bool ok = token.approve(spender, value);
        require(ok);
    }
}
