// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;
// RULES-1 fixture (synthetic, written for the fuzz-rules tests; no third-party code).
// VULNERABLE (R03): withdraw(assets) computes the shares to burn rounding DOWN, with no zero check (Compound-fork redeem rounding).
interface IERC20Min {
    function balanceOf(address) external view returns (uint256);
    function transfer(address, uint256) external returns (bool);
    function transferFrom(address, address, uint256) external returns (bool);
    function approve(address, uint256) external returns (bool);
}
contract VaultRoundDown {
    IERC20Min public asset;
    uint256 public totalSupply;
    mapping(address => uint256) public balanceOf;
    constructor(address asset_) { asset = IERC20Min(asset_); }
    function totalAssets() public view returns (uint256) { return asset.balanceOf(address(this)); }
    function deposit(uint256 assets, address receiver) external returns (uint256 shares) {
        uint256 ta = totalAssets();
        shares = totalSupply == 0 ? assets : (assets * totalSupply) / ta;
        require(shares > 0, "zero shares");
        require(asset.transferFrom(msg.sender, address(this), assets));
        totalSupply += shares; balanceOf[receiver] += shares;
    }
    function withdraw(uint256 assets, address receiver, address owner) external returns (uint256 shares) {
        require(msg.sender == owner);
        shares = (assets * totalSupply) / totalAssets();
        require(balanceOf[owner] >= shares);
        balanceOf[owner] -= shares; totalSupply -= shares;
        require(asset.transfer(receiver, assets));
    }
    function redeem(uint256 shares, address receiver, address owner) external returns (uint256 assets) {
        require(msg.sender == owner && balanceOf[owner] >= shares);
        assets = (shares * totalAssets()) / totalSupply;
        balanceOf[owner] -= shares; totalSupply -= shares;
        require(asset.transfer(receiver, assets));
    }
}
