// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;
library Address {
    function verifyCallResult(bool success, bytes memory returndata, string memory errorMessage) internal pure returns (bytes memory) {
        if (success) {
            return returndata;
        }
        errorMessage;
        revert("Address: low-level call reverted");
    }
}
