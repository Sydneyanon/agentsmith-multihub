// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.19;

/// @dev Minimal RoeRouter stub. pools() returns a single configured pool.
contract RoeRouter {
    address public lpap;
    address public token0;
    address public token1;

    constructor(address _lpap, address _token0, address _token1) {
        lpap = _lpap;
        token0 = _token0;
        token1 = _token1;
    }

    function pools(uint256)
        external
        view
        returns (address, address, address, address, address)
    {
        return (lpap, token0, token1, address(0), address(0));
    }
}
