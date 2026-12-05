// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

interface IArrngController {
    function requestRandomWords(uint256 numberOfNumbers_, address refundAddress_) external payable returns (uint256 uniqueID_);
}

abstract contract ArrngConsumer {
    IArrngController public immutable arrngController;

    constructor(address arrngController_) {
        arrngController = IArrngController(arrngController_);
    }

    function receiveRandomness(uint256 requestId_, uint256[] memory randomNumbers_) external payable {
        require(msg.sender == address(arrngController), "only controller");
        fulfillRandomWords(requestId_, randomNumbers_);
    }

    function fulfillRandomWords(uint256 requestId_, uint256[] memory randomNumbers_) internal virtual;
}
