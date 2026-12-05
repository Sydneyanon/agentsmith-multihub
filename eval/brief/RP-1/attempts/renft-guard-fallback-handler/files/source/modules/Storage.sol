// SPDX-License-Identifier: BUSL-1.1
pragma solidity ^0.8.20;

/**
 * @notice Minimal functional re-implementation of the Storage module, exposing
 *         the surface the Guard policy reads and writes.
 */
contract Storage {
    mapping(bytes32 => bool) internal rented;

    mapping(address => bool) public whitelistedExtensions;
    mapping(address => bool) public whitelistedDelegates;
    mapping(address => address) public contractToHook;
    mapping(address => bool) public hookOnTransaction;

    function _rentKey(
        address safe,
        address token,
        uint256 tokenId
    ) internal pure returns (bytes32) {
        return keccak256(abi.encode(safe, token, tokenId));
    }

    function isRentedOut(
        address safe,
        address token,
        uint256 tokenId
    ) external view returns (bool) {
        return rented[_rentKey(safe, token, tokenId)];
    }

    function updateHookPath(address to, address hook) external {
        contractToHook[to] = hook;
    }

    function updateHookStatus(address hook, uint8 bitmap) external {
        hookOnTransaction[hook] = bitmap != 0;
    }

    // ---- test helpers ----

    function setRentedOut(
        address safe,
        address token,
        uint256 tokenId,
        bool value
    ) external {
        rented[_rentKey(safe, token, tokenId)] = value;
    }

    function setWhitelistedExtension(address extension, bool value) external {
        whitelistedExtensions[extension] = value;
    }

    function setWhitelistedDelegate(address delegate, bool value) external {
        whitelistedDelegates[delegate] = value;
    }
}
