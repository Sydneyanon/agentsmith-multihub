// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;
import {Enum} from "@safe-contracts/common/Enum.sol";
import {RentalOrder, ItemType} from "@src/libraries/RentalStructs.sol";

contract MockNFT {
    mapping(uint256 => address) public ownerOf;
    function mint(address to, uint256 id) external { ownerOf[id] = to; }
    function transferFrom(address from, address to, uint256 id) external {
        require(ownerOf[id] == from, "not owner");
        require(msg.sender == from, "not authorized");
        ownerOf[id] = to;
    }
}

// Rental safe stub: when the stop policy (an enabled module) asks it to reclaim,
// it returns the rented ERC721 items of the order to the lender.
contract MockSafe {
    address public module;
    constructor(address module_) { module = module_; }
    function execTransactionFromModule(address, uint256, bytes calldata data, Enum.Operation) external returns (bool) {
        require(msg.sender == module, "not module");
        RentalOrder memory order = abi.decode(data[4:], (RentalOrder));
        for (uint256 i; i < order.items.length; ++i) {
            if (order.items[i].itemType == ItemType.ERC721) {
                MockNFT(order.items[i].token).transferFrom(address(this), order.lender, order.items[i].identifier);
            }
        }
        return true;
    }
}

// An approved hook whose onStop always reverts (e.g. paused / broken integration).
contract RevertingHook {
    function onStop(address, address, uint256, uint256, bytes calldata) external pure {
        revert("hook paused");
    }
}

interface IStopper { function stopRent(RentalOrder calldata order) external; }

// Lender-side helper: holds a rental order to stop; any ping (plain ether transfer)
// makes it attempt to stop that rental.
contract Lender {
    IStopper public stop;
    bytes public pending;
    uint256 public attempts;
    function setOrder(IStopper stop_, RentalOrder calldata order) external {
        stop = stop_;
        pending = abi.encode(order);
    }
    receive() external payable {
        attempts += 1;
        RentalOrder memory order = abi.decode(pending, (RentalOrder));
        stop.stopRent(order);
    }
}
