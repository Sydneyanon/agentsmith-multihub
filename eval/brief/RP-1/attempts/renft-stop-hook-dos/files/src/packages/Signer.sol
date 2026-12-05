// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;
import {RentalOrder} from "@src/libraries/RentalStructs.sol";
abstract contract Signer {
    function _deriveRentalOrderHash(RentalOrder memory order) internal pure returns (bytes32) {
        return keccak256(abi.encode(order.seaportOrderHash, order.lender, order.renter, order.rentalWallet, order.startTimestamp, order.endTimestamp));
    }
}
