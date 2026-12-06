// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;
import {RentalOrder} from "@src/libraries/RentalStructs.sol";
contract PaymentEscrow {
    uint256 public settled;
    function settlePayment(RentalOrder calldata) external { settled += 1; }
    function settlePaymentBatch(RentalOrder[] calldata orders) external { settled += orders.length; }
}
