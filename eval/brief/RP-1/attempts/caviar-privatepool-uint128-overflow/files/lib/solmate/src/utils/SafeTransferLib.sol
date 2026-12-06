// SPDX-License-Identifier: MIT
pragma solidity >=0.8.0;

import {ERC20} from "../tokens/ERC20.sol";

/// Minimal SafeTransferLib stub (high-level calls only).
library SafeTransferLib {
    function safeTransferETH(address to, uint256 amount) internal {
        payable(to).transfer(amount);
    }

    function safeTransferFrom(ERC20 token, address from, address to, uint256 amount) internal {
        require(token.transferFrom(from, to, amount), "TRANSFER_FROM_REJECTED");
    }

    function safeTransfer(ERC20 token, address to, uint256 amount) internal {
        require(token.transfer(to, amount), "TRANSFER_REJECTED");
    }

    function safeApprove(ERC20 token, address to, uint256 amount) internal {
        require(token.approve(to, amount), "APPROVE_REJECTED");
    }
}
