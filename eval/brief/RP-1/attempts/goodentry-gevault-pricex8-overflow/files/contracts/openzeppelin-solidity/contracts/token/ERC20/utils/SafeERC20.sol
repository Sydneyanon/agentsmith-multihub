// SPDX-License-Identifier: MIT
pragma solidity 0.8.19;

import "../ERC20.sol";

/// @dev Minimal SafeERC20 stub. Not exercised by poolMatchesOracle.
library SafeERC20 {
    function safeTransfer(ERC20 token, address to, uint256 value) internal {
        token.transfer(to, value);
    }

    function safeTransferFrom(ERC20 token, address from, address to, uint256 value) internal {
        token.transferFrom(from, to, value);
    }

    function safeIncreaseAllowance(ERC20 token, address spender, uint256 value) internal {
        token.approve(spender, token.allowance(address(this), spender) + value);
    }
}
