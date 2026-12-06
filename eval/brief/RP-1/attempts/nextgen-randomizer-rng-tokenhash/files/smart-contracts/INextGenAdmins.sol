// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

interface INextGenAdmins {
    function retrieveGlobalAdmin(address _address) external view returns (bool);
    function retrieveFunctionAdmin(address _address, bytes4 _selector) external view returns (bool);
    function retrieveCollectionAdmin(address _address, uint256 _collectionID) external view returns (bool);
    function isAdminContract() external view returns (bool);
    function owner() external view returns (address);
}
