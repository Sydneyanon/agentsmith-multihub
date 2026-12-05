// SPDX-License-Identifier: MIT
pragma solidity 0.8.19;

import "../ERC20.sol";

library SafeERC20 {
    function safeTransfer(ERC20 token, address to, uint256 value) internal {
        require(token.transfer(to, value), "SafeERC20 transfer");
    }

    function safeTransferFrom(ERC20 token, address from, address to, uint256 value) internal {
        require(token.transferFrom(from, to, value), "SafeERC20 transferFrom");
    }

    function safeApprove(ERC20 token, address spender, uint256 value) internal {
        require(token.approve(spender, value), "SafeERC20 approve");
    }
}
