// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;
// RULES-1 fixture (synthetic, written for the fuzz-rules tests; no third-party code).
// FIXED (R21): emergencyWithdraw only for accounts with no debt.
interface IERC20Min {
    function balanceOf(address) external view returns (uint256);
    function transfer(address, uint256) external returns (bool);
    function transferFrom(address, address, uint256) external returns (bool);
    function approve(address, uint256) external returns (bool);
}
interface IFeedMin { function getPrice() external view returns (uint256); }
contract LendingEmergencySafe {
    IERC20Min public collateral;
    IERC20Min public debt;
    IFeedMin public oracle;
    mapping(address => uint256) public collateralOf;
    mapping(address => uint256) public debtOf;
    constructor(address collateral_, address debt_, address oracle_) { collateral = IERC20Min(collateral_); debt = IERC20Min(debt_); oracle = IFeedMin(oracle_); }
    function isHealthy(address a) public view returns (bool) { return debtOf[a] * 1e18 <= (collateralOf[a] * oracle.getPrice() * 80) / 100; }
    function depositCollateral(uint256 amount) external { require(collateral.transferFrom(msg.sender, address(this), amount)); collateralOf[msg.sender] += amount; }
    function borrow(uint256 amount) external { debtOf[msg.sender] += amount; require(isHealthy(msg.sender), "unhealthy"); require(debt.transfer(msg.sender, amount)); }
    function withdrawCollateral(uint256 amount) external { collateralOf[msg.sender] -= amount; require(isHealthy(msg.sender), "unhealthy"); require(collateral.transfer(msg.sender, amount)); }
    function emergencyWithdraw() external {
        require(debtOf[msg.sender] == 0, "has debt");
        uint256 c = collateralOf[msg.sender];
        collateralOf[msg.sender] = 0;
        require(collateral.transfer(msg.sender, c));
    }
}
