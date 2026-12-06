// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

/// @notice Minimal stand-in for the Caviar PrivatePool (the clone instance).
/// @dev Records the exact salt it was deployed under, so a test can observe what salt the Factory actually fed
/// to the deterministic clone deployer: the caller-supplied salt verbatim on the vulnerable code, or a salt
/// mixed with msg.sender on a fixed one.
contract PrivatePool {
    error InvalidEthAmount();
    error AlreadyInitialized();

    address public factory;
    bytes32 public creationSalt;
    bool public initialized;
    address public baseToken;
    address public nft;

    constructor(address _factory) {
        factory = _factory;
    }

    receive() external payable {}

    function setCreationSalt(bytes32 salt) external {
        creationSalt = salt;
    }

    function initialize(
        address _baseToken,
        address _nft,
        uint128,
        uint128,
        uint56,
        uint16,
        bytes32,
        bool,
        bool
    ) public {
        if (initialized) revert AlreadyInitialized();
        baseToken = _baseToken;
        nft = _nft;
        initialized = true;
    }

    function onERC721Received(address, address, uint256, bytes calldata) public pure returns (bytes4) {
        return this.onERC721Received.selector;
    }
}

/// @notice The implementation that solady's LibClone delegates to in this stub. Deploys a real child pool per
/// salt (via plain CREATE, not CREATE2) whose address depends only on the salt it is given, exactly as solady's
/// cloneDeterministic produces an address that depends only on (implementation, salt) and never on msg.sender.
contract PoolDeployer {
    address public factory;
    mapping(bytes32 => address) public clones;

    constructor(address _factory) {
        factory = _factory;
    }

    function spawn(bytes32 salt) external returns (address child) {
        child = clones[salt];
        if (child == address(0)) {
            PrivatePool pool = new PrivatePool(factory);
            pool.setCreationSalt(salt);
            child = address(pool);
            clones[salt] = child;
        }
    }
}
