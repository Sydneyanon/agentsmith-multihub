// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

library SafeTransferLib {
    function safeTransferETH(address to, uint256 amount) internal {
        payable(to).transfer(amount);
    }
}
