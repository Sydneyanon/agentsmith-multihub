// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;
type RentalId is bytes32;
enum ItemType { ERC721, ERC1155, ERC20 }
enum SettleTo { LENDER, RENTER }
enum OrderType { BASE, PAY, PAYEE }
struct Item { ItemType itemType; SettleTo settleTo; address token; uint256 amount; uint256 identifier; }
struct Hook { address target; uint256 itemIndex; bytes extraData; }
struct RentalOrder {
    bytes32 seaportOrderHash;
    Item[] items;
    Hook[] hooks;
    OrderType orderType;
    address lender;
    address renter;
    address rentalWallet;
    uint256 startTimestamp;
    uint256 endTimestamp;
}
struct RentalAssetUpdate { RentalId rentalId; uint256 amount; }
