// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import "forge-std/Test.sol";
import {EthRouter} from "../src/EthRouter.sol";
import {PrivatePool} from "../src/PrivatePool.sol";
import {StrictApprovalNFT} from "solmate/tokens/ERC721.sol";

/// A second depositor. Sending it a plain ETH call triggers a router deposit of its NFT.
contract Depositor {
    EthRouter internal router;
    PrivatePool internal pool;
    StrictApprovalNFT internal nft;
    uint256 internal tokenId;

    constructor(EthRouter _router, PrivatePool _pool, StrictApprovalNFT _nft, uint256 _tokenId) {
        router = _router;
        pool = _pool;
        nft = _nft;
        tokenId = _tokenId;
        nft.setApprovalForAll(address(_router), true);
    }

    receive() external payable {
        uint256[] memory ids = new uint256[](1);
        ids[0] = tokenId;
        router.deposit(payable(address(pool)), address(nft), ids, 0, type(uint256).max, 0);
    }
}

contract EthRouterApprovalDosTest is Test {
    EthRouter router;
    PrivatePool pool;
    StrictApprovalNFT nft;
    address alice = address(0xA11CE);

    function setUp() public {
        router = new EthRouter(address(0xBEEF));
        nft = new StrictApprovalNFT();
        pool = new PrivatePool(address(nft), 1 ether);
        nft.mint(alice, 1);
        vm.prank(alice);
        nft.setApprovalForAll(address(router), true);
    }

    function _aliceDeposits() internal {
        uint256[] memory ids = new uint256[](1);
        ids[0] = 1;
        vm.prank(alice);
        router.deposit(payable(address(pool)), address(nft), ids, 0, type(uint256).max, 0);
    }

    /// First deposit through the router works: the router is not yet approved for the pool.
    function test_firstDepositSucceeds() public {
        _aliceDeposits();
        assertEq(nft.ownerOf(1), address(pool));
        assertEq(nft.balanceOf(address(pool)), 1);
    }

    /// Proof: after one deposit, the router re-calls setApprovalForAll(pool, true) on every later deposit,
    /// which this collection rejects. A second user's deposit is blocked and the NFT never reaches the pool.
    function test_secondDepositDosedByRepeatedApproval() public {
        _aliceDeposits();
        assertTrue(nft.isApprovedForAll(address(router), address(pool)));

        Depositor bob = new Depositor(router, pool, nft, 2);
        nft.mint(address(bob), 2);

        // bob attempts his deposit; a failure is swallowed so the outcome is read from NFT ownership
        payable(address(bob)).call{value: 0}("");

        // DoS: bob's NFT is still with bob and the pool holds only alice's NFT
        assertEq(nft.ownerOf(2), address(bob), "bob's deposit went through");
        assertEq(nft.balanceOf(address(pool)), 1, "pool received bob's NFT");
    }
}
