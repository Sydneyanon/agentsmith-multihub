// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;
// RULES-1 fixture (synthetic, written for the fuzz-rules tests; no third-party code).
// FIXED (R01-R05): internal accounting (donations do not move the price), zero-share deposits revert, every
// conversion rounds against the caller, and all four ERC4626 entry points move the assets.
interface IERC20Min {
    function balanceOf(address) external view returns (uint256);
    function transfer(address, uint256) external returns (bool);
    function transferFrom(address, address, uint256) external returns (bool);
    function approve(address, uint256) external returns (bool);
}
contract VaultSafe {
    IERC20Min public asset;
    uint256 public totalSupply;
    uint256 public totalAssets;
    mapping(address => uint256) public balanceOf;
    constructor(address asset_) { asset = IERC20Min(asset_); }
    function _down(uint256 a, uint256 b, uint256 c) internal pure returns (uint256) { return (a * b) / c; }
    function _up(uint256 a, uint256 b, uint256 c) internal pure returns (uint256) { return (a * b + c - 1) / c; }
    function deposit(uint256 assets, address receiver) external returns (uint256 shares) {
        shares = totalSupply == 0 ? assets : _down(assets, totalSupply, totalAssets);
        require(shares > 0, "zero shares");
        require(asset.transferFrom(msg.sender, address(this), assets));
        totalAssets += assets; totalSupply += shares; balanceOf[receiver] += shares;
    }
    function mint(uint256 shares, address receiver) external returns (uint256 assets) {
        assets = totalSupply == 0 ? shares : _up(shares, totalAssets, totalSupply);
        require(assets > 0, "zero assets");
        require(asset.transferFrom(msg.sender, address(this), assets));
        totalAssets += assets; totalSupply += shares; balanceOf[receiver] += shares;
    }
    function withdraw(uint256 assets, address receiver, address owner) external returns (uint256 shares) {
        require(msg.sender == owner && totalSupply > 0);
        shares = _up(assets, totalSupply, totalAssets);
        require(balanceOf[owner] >= shares);
        balanceOf[owner] -= shares; totalSupply -= shares; totalAssets -= assets;
        require(asset.transfer(receiver, assets));
    }
    function redeem(uint256 shares, address receiver, address owner) external returns (uint256 assets) {
        require(msg.sender == owner && balanceOf[owner] >= shares);
        assets = _down(shares, totalAssets, totalSupply);
        balanceOf[owner] -= shares; totalSupply -= shares; totalAssets -= assets;
        require(asset.transfer(receiver, assets));
    }
}
