// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;
// RULES-1 fixture (synthetic, written for the fuzz-rules tests; no third-party code).
// VULNERABLE (R05): internal accounting is correct, but the mint() override forgets to pull the assets.
interface IERC20Min {
    function balanceOf(address) external view returns (uint256);
    function transfer(address, uint256) external returns (bool);
    function transferFrom(address, address, uint256) external returns (bool);
    function approve(address, uint256) external returns (bool);
}
contract VaultFreeMint {
    IERC20Min public asset;
    uint256 public totalSupply;
    uint256 public totalAssets;
    mapping(address => uint256) public balanceOf;
    constructor(address asset_) { asset = IERC20Min(asset_); }
    function deposit(uint256 assets, address receiver) external returns (uint256 shares) {
        shares = totalSupply == 0 ? assets : (assets * totalSupply) / totalAssets;
        require(shares > 0, "zero shares");
        require(asset.transferFrom(msg.sender, address(this), assets));
        totalAssets += assets; totalSupply += shares; balanceOf[receiver] += shares;
    }
    function mint(uint256 shares, address receiver) external returns (uint256 assets) {
        assets = totalSupply == 0 ? shares : (shares * totalAssets + totalSupply - 1) / totalSupply;
        totalAssets += assets; totalSupply += shares; balanceOf[receiver] += shares; // assets never transferred in
    }
    function redeem(uint256 shares, address receiver, address owner) external returns (uint256 assets) {
        require(msg.sender == owner && balanceOf[owner] >= shares);
        assets = (shares * totalAssets) / totalSupply;
        balanceOf[owner] -= shares; totalSupply -= shares; totalAssets -= assets;
        require(asset.transfer(receiver, assets));
    }
}
