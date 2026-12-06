// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;
// RULES-1 fixture (synthetic, written for the fuzz-rules tests; no third-party code).
// FIXED (R08, R09): the spot price is used only when it agrees with an independent feed to within 2%.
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
contract LendingGuarded {
    IERC20Min public collateral;
    IERC20Min public debt;
    IPairMin public pair;
    mapping(address => uint256) public collateralOf;
    mapping(address => uint256) public debtOf;
    IFeedMin public oracle;
    constructor(address collateral_, address debt_, address pair_, address oracle_) { collateral = IERC20Min(collateral_); debt = IERC20Min(debt_); pair = IPairMin(pair_); oracle = IFeedMin(oracle_); }
    /// price of one collateral token in debt tokens, 1e18 scale
    function price() public view returns (uint256 p) {
        (uint112 r0, uint112 r1, ) = pair.getReserves();
        p = pair.token0() == address(collateral) ? (uint256(r1) * 1e18) / r0 : (uint256(r0) * 1e18) / r1;
        uint256 ref = oracle.getPrice();
        require(p * 100 <= ref * 102 && p * 100 >= ref * 98, "price deviates from feed");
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
