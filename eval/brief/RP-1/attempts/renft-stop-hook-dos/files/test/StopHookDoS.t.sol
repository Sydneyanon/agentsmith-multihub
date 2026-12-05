// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;
import "forge-std/Test.sol";
import {Stop} from "src/policies/Stop.sol";
import {Kernel} from "@src/Kernel.sol";
import {Storage} from "@src/modules/Storage.sol";
import {PaymentEscrow} from "@src/modules/PaymentEscrow.sol";
import {MockNFT, MockSafe, RevertingHook, Lender, IStopper} from "@src/mocks/Mocks.sol";
import {RentalOrder, Item, Hook, ItemType, SettleTo, OrderType} from "@src/libraries/RentalStructs.sol";

contract StopHookDoSTest is Test {
    Kernel kernel;
    Storage store;
    PaymentEscrow escrow;
    Stop stop;
    MockNFT nft;
    MockSafe safe;
    RevertingHook hook;
    Lender lender;
    address renter = address(0xBEEF);

    function setUp() public {
        kernel = new Kernel();
        store = new Storage();
        escrow = new PaymentEscrow();
        kernel.installModule("STORE", address(store));
        kernel.installModule("ESCRW", address(escrow));
        stop = new Stop(kernel);
        kernel.activatePolicy(stop);
        nft = new MockNFT();
        safe = new MockSafe(address(stop));
        hook = new RevertingHook();
        lender = new Lender();
        nft.mint(address(safe), 1);
    }

    function _order(bool withHook) internal view returns (RentalOrder memory order) {
        order.seaportOrderHash = keccak256("order-1");
        order.items = new Item[](1);
        order.items[0] = Item(ItemType.ERC721, SettleTo.LENDER, address(nft), 1, 1);
        if (withHook) {
            order.hooks = new Hook[](1);
            order.hooks[0] = Hook(address(hook), 0, "");
        } else {
            order.hooks = new Hook[](0);
        }
        order.orderType = OrderType.BASE;
        order.lender = address(lender);
        order.renter = renter;
        order.rentalWallet = address(safe);
        order.startTimestamp = block.timestamp;
        order.endTimestamp = block.timestamp + 1 days;
    }

    function _hash(RentalOrder memory o) internal pure returns (bytes32) {
        return keccak256(abi.encode(o.seaportOrderHash, o.lender, o.renter, o.rentalWallet, o.startTimestamp, o.endTimestamp));
    }

    // Proof: a rental carrying a hook whose stop status is no longer enabled (and whose
    // onStop reverts) can never be stopped: the lender's NFT stays locked in the renter's safe
    // and the rental is never removed from storage, even long after it expired.
    function test_hookBlocksStopRent_assetsLocked() public {
        store.setHookOnStop(address(hook), true);
        RentalOrder memory order = _order(true);
        bytes32 h = _hash(order);
        store.addRentals(h);

        // Hook later loses its onStop approval (admin disables it / hook breaks).
        store.setHookOnStop(address(hook), false);

        vm.warp(order.endTimestamp + 30 days);
        lender.setOrder(IStopper(address(stop)), order);
        payable(address(lender)).call{value: 0}("");
        payable(address(lender)).call{value: 0}("");

        assertEq(nft.ownerOf(1), address(safe), "NFT still locked in rental safe");
        assertTrue(store.orders(h), "rental never removed from storage");
        assertEq(escrow.settled(), 0, "payment never settled");
    }

    // Control: the same rental without the hook stops normally and returns the NFT.
    function test_control_stopWithoutHook() public {
        RentalOrder memory order = _order(false);
        bytes32 h = _hash(order);
        store.addRentals(h);
        vm.warp(order.endTimestamp + 1);
        lender.setOrder(IStopper(address(stop)), order);
        payable(address(lender)).call{value: 0}("");
        assertEq(nft.ownerOf(1), address(lender));
        assertEq(store.orders(h), false);
        assertEq(escrow.settled(), 1);
    }
}
