// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IStrategy} from "../../contracts/interfaces/core/IStrategy.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// Simple strategy: holds tokens, optional deploy cost and undeploy loss (bps), harvest = balance - deployed.
contract TSimpleStrategy is IStrategy {
    address public immutable assetT;
    uint256 public deployCostBps;
    uint256 public undeployLossBps;
    uint256 public deployed;
    bool public revertOnZero = true;

    constructor(address a) {
        assetT = a;
    }

    function setDeployCost(uint256 b) external {
        deployCostBps = b;
    }

    function setUndeployLoss(uint256 b) external {
        undeployLossBps = b;
    }

    function deploy(uint256 amount) external returns (uint256) {
        if (revertOnZero && amount == 0) revert("ZeroAmount");
        IERC20(assetT).transferFrom(msg.sender, address(this), amount);
        uint256 cost = (amount * deployCostBps) / 10000;
        if (cost > 0) IERC20(assetT).transfer(address(0xdead), cost);
        deployed += amount - cost;
        return amount - cost;
    }

    function harvest() external returns (int256 change) {
        uint256 bal = IERC20(assetT).balanceOf(address(this));
        change = int256(bal) - int256(deployed);
        deployed = bal;
    }

    function undeploy(uint256 amount) external returns (uint256) {
        if (revertOnZero && amount == 0) revert("ZeroAmount");
        uint256 out = amount - (amount * undeployLossBps) / 10000;
        if (amount > out) IERC20(assetT).transfer(address(0xdead), amount - out);
        IERC20(assetT).transfer(msg.sender, out);
        deployed = deployed > amount ? deployed - amount : 0;
        return amount; // like StrategySupplyBase, report requested amount
    }

    function totalAssets() external view returns (uint256) {
        return IERC20(assetT).balanceOf(address(this));
    }

    function asset() external view returns (address) {
        return assetT;
    }
}

contract TToken is ERC20 {
    constructor() ERC20("T", "T") {}

    function mint(address to, uint256 a) external {
        _mint(to, a);
    }
}

/// Token that returns false instead of reverting when `failTransfers` is set (weird-erc20 "no revert on failure").
contract TFalseToken is ERC20 {
    bool public failTransfers;

    constructor() ERC20("F", "F") {}

    function mint(address to, uint256 a) external {
        _mint(to, a);
    }

    function setFail(bool f) external {
        failTransfers = f;
    }

    function transfer(address to, uint256 a) public override returns (bool) {
        if (failTransfers) return false;
        return super.transfer(to, a);
    }
}

/// USDT-style token: approve returns nothing.
contract TNoReturnToken {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    function approve(address s, uint256 a) external {
        require(a == 0 || allowance[msg.sender][s] == 0, "USDT: non-zero to non-zero");
        allowance[msg.sender][s] = a;
    }

    function decimals() external pure returns (uint8) {
        return 6;
    }
}
