// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;
import "./IERC165.sol";
abstract contract ERC165 is IERC165 {
    function supportsInterface(bytes4 id) public view virtual override returns (bool) {
        return id == 0x01ffc9a7;
    }
}
