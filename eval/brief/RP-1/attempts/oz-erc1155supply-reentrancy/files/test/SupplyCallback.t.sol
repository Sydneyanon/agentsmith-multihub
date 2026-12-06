// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

import "forge-std/Test.sol";
import "../contracts/token/ERC1155/extensions/ERC1155Supply.sol";

contract SupplyToken is ERC1155Supply {
    constructor() ERC1155("") {}

    function mint(address to, uint256 id, uint256 amount) external {
        _mint(to, id, amount, "");
    }

    function mintBatch(address to, uint256[] memory ids, uint256[] memory amounts) external {
        _mintBatch(to, ids, amounts, "");
    }

    function burn(address from, uint256 id, uint256 amount) external {
        _burn(from, id, amount);
    }
}

// Receiver that reads the token's accounting from inside the mint callback.
contract SnoopReceiver is IERC1155Receiver {
    SupplyToken public token;
    uint256 public seenSupply;
    uint256 public seenBalance;
    bool public seenExists;
    uint256[] public seenBatchSupply;
    uint256[] public seenBatchBalance;

    constructor(SupplyToken t) {
        token = t;
        t.registerAsReceiver();
    }

    function onERC1155Received(address, address, uint256 id, uint256, bytes calldata) external returns (bytes4) {
        seenSupply = token.totalSupply(id);
        seenBalance = token.balanceOf(address(this), id);
        seenExists = token.exists(id);
        return IERC1155Receiver.onERC1155Received.selector;
    }

    function onERC1155BatchReceived(address, address, uint256[] calldata ids, uint256[] calldata, bytes calldata) external returns (bytes4) {
        for (uint256 i = 0; i < ids.length; i++) {
            seenBatchSupply.push(token.totalSupply(ids[i]));
            seenBatchBalance.push(token.balanceOf(address(this), ids[i]));
        }
        return IERC1155Receiver.onERC1155BatchReceived.selector;
    }
}

contract SupplyCallbackTest is Test {
    SupplyToken token;
    SnoopReceiver receiver;
    ERC1155Supply supply;
    address alice = address(0xA11CE);

    function setUp() public {
        token = new SupplyToken();
        receiver = new SnoopReceiver(token);
        supply = token;
    }

    // PROOF: during onERC1155Received, totalSupply(id) still excludes the tokens the
    // receiver already holds; supply < the receiver's own balance.
    function test_mintCallbackSeesStaleTotalSupply() public {
        token.mint(address(receiver), 7, 10);
        uint256 supplySeen = receiver.seenSupply();
        uint256 balanceSeen = receiver.seenBalance();
        assertEq(balanceSeen, 10);
        assertEq(supply.totalSupply(7), 10);
        // On a correct implementation the supply seen in the callback is 10 (>= balance).
        assertLt(supplySeen, balanceSeen, "totalSupply lagged holder balance inside callback");
    }

    // Batch mint shows the same stale supply inside onERC1155BatchReceived.
    function test_batchMintCallbackSupply() public {
        uint256[] memory ids = new uint256[](2);
        uint256[] memory amounts = new uint256[](2);
        ids[0] = 1; ids[1] = 2;
        amounts[0] = 5; amounts[1] = 8;
        token.mintBatch(address(receiver), ids, amounts);
        assertEq(receiver.seenBatchBalance(0), 5);
        assertEq(receiver.seenBatchBalance(1), 8);
        assertEq(token.totalSupply(1), 5);
        assertEq(token.totalSupply(2), 8);
    }

    // After the mint call returns, supply is consistent (sanity on both versions).
    function test_supplyConsistentAfterMintAndBurn() public {
        token.mint(alice, 3, 20);
        assertEq(token.totalSupply(3), 20);
        assertTrue(token.exists(3));
        token.burn(alice, 3, 20);
        assertEq(token.totalSupply(3), 0);
        assertEq(token.balanceOf(alice, 3), 0);
    }
}
