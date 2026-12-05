// SPDX-License-Identifier: AGPL-3.0-only
pragma solidity >=0.8.0;

library SafeTransferLib {
    function safeTransferETH(address to, uint256 amount) internal {
        payable(to).call{value: amount}("");
    }
}
