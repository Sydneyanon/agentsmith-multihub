// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;
// RULES-1 fixture (synthetic, written for the fuzz-rules tests; no third-party code).
// VULNERABLE (R08, R09): collateral is priced from the pool reserves (spot price anyone can move in one transaction).
interface IERC20Min {
    function balanceOf(address) external view returns (uint256);
    function transfer(address, uint256) external returns (bool);
    function transferFrom(address, address, uint256) external returns (bool);
    function approve(address, uint256) external returns (bool);
}
interface IPairMin {
    function getReserves() external view returns (uint112, uint112, uint32);
    function token0() external view returns (address);
    function swapExactIn(address tokenIn, uint256 amountIn, uint256 minOut, address to) external returns (uint256);
}
interface IFeedMin { function getPrice() external view returns (uint256); }
contract LendingSpot {
    IERC20Min public collateral;
    IERC20Min public debt;
    IPairMin public pair;
    mapping(address => uint256) public collateralOf;
    mapping(address => uint256) public debtOf;
    constructor(address collateral_, address debt_, address pair_) { collateral = IERC20Min(collateral_); debt = IERC20Min(debt_); pair = IPairMin(pair_); }
    /// price of one collateral token in debt tokens, 1e18 scale
    function price() public view returns (uint256 p) {
        (uint112 r0, uint112 r1, ) = pair.getReserves();
        p = pair.token0() == address(collateral) ? (uint256(r1) * 1e18) / r0 : (uint256(r0) * 1e18) / r1;

    }
    function depositCollateral(uint256 amount) external {
        require(collateral.transferFrom(msg.sender, address(this), amount));
        collateralOf[msg.sender] += amount;
    }
    function borrow(uint256 amount) external {
        debtOf[msg.sender] += amount;
        require(debtOf[msg.sender] * 1e18 <= (collateralOf[msg.sender] * price() * 80) / 100, "undercollateralised");
        require(debt.transfer(msg.sender, amount));
    }
    function repay(uint256 amount) external {
        require(debt.transferFrom(msg.sender, address(this), amount));
        debtOf[msg.sender] -= amount;
    }
}
