// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
/// Synthetic fixture: an out-of-scope token mock deployed by the frozen deployment. mint() is open, like many repo
/// mocks: calling it changes the world, not the code under test (env_allow lists only transfer).
contract Tok {
    mapping(address => uint256) public balanceOf;
    function mint(address to, uint256 a) external { balanceOf[to] += a; }
    function transfer(address to, uint256 a) external returns (bool) { balanceOf[msg.sender] -= a; balanceOf[to] += a; return true; }
}
