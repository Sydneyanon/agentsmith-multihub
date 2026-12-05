// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import "forge-std/Test.sol";
import {ERC20} from "solmate/tokens/ERC20.sol";
import {ERC721} from "solmate/tokens/ERC721.sol";
import {PrivatePool} from "../src/PrivatePool.sol";
import {Factory} from "../src/Factory.sol";
import {IStolenNftOracle} from "../src/interfaces/IStolenNftOracle.sol";

contract MockToken is ERC20 {
    constructor() ERC20("Mock", "MCK", 18) {}

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }
}

contract MockNft is ERC721 {
    constructor() ERC721("MockNft", "MNFT") {}

    function mint(address to, uint256 id) external {
        _mint(to, id);
    }

    function tokenURI(uint256) public pure override returns (string memory) {
        return "";
    }
}

/// Buyer whose purchase is triggered by a plain value call, so the test keeps running
/// (and checks the pool's state) whether or not the pool accepts the purchase.
contract Buyer {
    PrivatePool public pool;
    MockToken public token;
    uint256 public tokenId;

    constructor(PrivatePool _pool, MockToken _token, uint256 _tokenId) {
        pool = _pool;
        token = _token;
        tokenId = _tokenId;
    }

    receive() external payable {
        token.approve(address(pool), type(uint256).max);
        uint256[] memory ids = new uint256[](1);
        ids[0] = tokenId;
        uint256[] memory weights = new uint256[](0);
        PrivatePool.MerkleMultiProof memory proof;
        pool.buy(ids, weights, proof);
    }
}

contract ReservesOverflowTest is Test {
    PrivatePool pool;
    Factory factory;
    MockToken token;
    MockNft nftc;
    Buyer buyer;

    // ~340 base tokens of virtual liquidity and just over one NFT of virtual NFT reserves:
    // the last NFT costs 1e18 * VBASE base-token wei, which is slightly above 2^128.
    uint128 constant VBASE = 340282366920938463464;
    uint128 constant VNFT = 1e18 + 1;

    function setUp() public {
        factory = new Factory();
        token = new MockToken();
        nftc = new MockNft();
        pool = new PrivatePool(address(factory), address(0), address(0));
        pool.initialize(address(token), address(nftc), VBASE, VNFT, 0, 0, bytes32(0), false, false);
        nftc.mint(address(pool), 1);

        buyer = new Buyer(pool, token, 1);
        token.mint(address(buyer), 1e39);
    }

    function test_buyOverflowSilentlyCorruptsReserves() public {
        uint256 reservesBefore = pool.virtualBaseTokenReserves();
        uint256 priceBefore = pool.price();
        (uint256 quote,,) = pool.buyQuote(1e18);
        // honest reserves after the buy exceed uint128
        assertGt(reservesBefore + quote, uint256(type(uint128).max));

        payable(address(buyer)).call{value: 0}("");

        // The buyer really paid `quote` base tokens into the pool ...
        assertEq(token.balanceOf(address(pool)), quote);
        assertEq(nftc.ownerOf(1), address(buyer));
        // ... yet the pool's base reserves grew by only (quote - 2^128): the uint128 cast silently truncated.
        uint256 reservesAfter = pool.virtualBaseTokenReserves();
        assertEq(reservesAfter, reservesBefore + quote - (uint256(1) << 128));
        assertLt(reservesAfter - reservesBefore, quote / 1e18);
        // Price after a buy should rise; instead it is far below the honest value.
        uint256 honestPrice = (reservesBefore + quote) * 1e18 / pool.virtualNftReserves();
        assertLt(pool.price(), honestPrice);
        assertGt(priceBefore, 0);
    }
}
