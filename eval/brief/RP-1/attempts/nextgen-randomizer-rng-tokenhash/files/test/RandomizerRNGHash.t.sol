// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import "forge-std/Test.sol";
import "../smart-contracts/RandomizerRNG.sol";

contract MockCore {
    mapping(uint256 => bytes32) public tokenHash;
    mapping(uint256 => uint256) public tokenCollection;
    NextGenRandomizerRNG public randomizer;

    function setRandomizer(NextGenRandomizerRNG r) external { randomizer = r; }

    function mint(uint256 collectionId, uint256 tokenId) external {
        randomizer.calculateTokenHash(collectionId, tokenId, 0);
    }

    function setTokenHash(uint256 _collectionID, uint256 _mintIndex, bytes32 _hash) external {
        tokenCollection[_mintIndex] = _collectionID;
        tokenHash[_mintIndex] = _hash;
    }

    function retrievetokenHash(uint256 _tokenId) external view returns (bytes32) { return tokenHash[_tokenId]; }
}

contract MockAdmins {
    function retrieveGlobalAdmin(address) external pure returns (bool) { return true; }
    function retrieveFunctionAdmin(address, bytes4) external pure returns (bool) { return true; }
    function retrieveCollectionAdmin(address, uint256) external pure returns (bool) { return true; }
    function isAdminContract() external pure returns (bool) { return true; }
    function owner() external view returns (address) { return address(this); }
}

contract MockArrngController {
    uint256 public nextId = 1;

    function requestRandomWords(uint256, address) external payable returns (uint256 id) {
        id = nextId;
        nextId = id + 1;
    }

    function deliver(ArrngConsumer consumer, uint256 requestId, uint256 word) external {
        uint256[] memory numbers = new uint256[](1);
        numbers[0] = word;
        consumer.receiveRandomness(requestId, numbers);
    }
}

contract RandomizerRNGHashTest is Test {
    MockCore core;
    MockAdmins admins;
    MockArrngController arrng;
    NextGenRandomizerRNG randomizer;

    uint256 constant WORD = 0x1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef;

    function setUp() public {
        core = new MockCore();
        admins = new MockAdmins();
        arrng = new MockArrngController();
        randomizer = new NextGenRandomizerRNG(address(core), address(admins), address(arrng));
        core.setRandomizer(randomizer);
    }

    // Proof: the stored token hash is not a hash at all. It is just the first 32 bytes of
    // abi.encodePacked(numbers, tokenId), i.e. the raw random word; the token id is dropped,
    // so two tokens that receive the same random word get identical "hashes".
    function test_tokenHashIsRawWordAndIgnoresTokenId() public {
        uint256 tokenA = 10000000000;
        uint256 tokenB = 10000000001;
        core.mint(1, tokenA);
        core.mint(1, tokenB);
        uint256 reqA = randomizer.tokenToRequest(tokenA);
        uint256 reqB = randomizer.tokenToRequest(tokenB);

        arrng.deliver(randomizer, reqA, WORD);
        arrng.deliver(randomizer, reqB, WORD);

        bytes32 hashA = core.retrievetokenHash(tokenA);
        bytes32 hashB = core.retrievetokenHash(tokenB);
        assertTrue(hashA != bytes32(0));
        assertEq(core.tokenCollection(tokenA), 1);
        // Collision: different token ids, identical stored hash.
        assertEq(hashA, hashB);
        // And it equals the unhashed random word itself.
        assertEq(hashA, bytes32(WORD));
    }

    // Sanity: fulfilment writes a non-zero hash for the requesting token through the target's own flow.
    function test_fulfilmentStoresHashForToken() public {
        uint256 tokenA = 20000000000;
        core.mint(2, tokenA);
        uint256 reqA = randomizer.tokenToRequest(tokenA);
        assertEq(randomizer.requestToToken(reqA), tokenA);
        arrng.deliver(randomizer, reqA, WORD);
        assertTrue(core.retrievetokenHash(tokenA) != bytes32(0));
        assertEq(core.tokenCollection(tokenA), 2);
    }
}
