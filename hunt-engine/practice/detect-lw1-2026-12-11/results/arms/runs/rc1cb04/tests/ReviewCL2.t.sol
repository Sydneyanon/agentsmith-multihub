// SPDX-License-Identifier: MIT
pragma solidity 0.8.19;

import "forge-std/Test.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {ERC1967Proxy} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";
import {xRenzoDeposit} from "../../contracts/Bridge/L2/xRenzoDeposit.sol";
import {RenzoOracleL2} from "../../contracts/Bridge/L2/Oracle/RenzoOracleL2.sol";
import {IRenzoOracleL2} from "../../contracts/Bridge/L2/Oracle/IRenzoOracleL2.sol";
import {IConnext} from "../../contracts/Bridge/Connext/core/IConnext.sol";
import {AggregatorV3Interface} from "@chainlink/contracts/src/v0.8/interfaces/AggregatorV3Interface.sol";
import "../../contracts/Errors/Errors.sol";

contract L2Token is ERC20 {
    constructor(string memory n) ERC20(n, n) {}
    function mint(address to, uint256 a) external { _mint(to, a); }
    function deposit() external payable { _mint(msg.sender, msg.value); }
}

contract L2Agg {
    int256 public price;
    uint256 public updatedAt;
    uint8 public decimals = 18;
    function set(int256 p, uint256 t) external { price = p; updatedAt = t; }
    function latestRoundData() external view returns (uint80, int256, uint256, uint256, uint80) {
        return (1, price, updatedAt, updatedAt, 1);
    }
}

contract L2Connext {
    L2Token public out;
    constructor(L2Token o) { out = o; }
    function swapExact(bytes32, uint256 amountIn, address assetIn, address, uint256, uint256) external payable returns (uint256) {
        IERC20(assetIn).transferFrom(msg.sender, address(this), amountIn);
        out.mint(msg.sender, amountIn);
        return amountIn;
    }
}

contract ReviewCL2Test is Test {
    /// C-09: when the optional L2 Chainlink oracle is set and its feed goes stale (> 24h), getMintRate()
    /// reverts instead of falling back to the fresh CCIP/Connext price, so every L2 deposit reverts.
    function test_C09_staleL2OracleBlocksDepositsDespiteFreshReceiverPrice() public {
        vm.warp(30 days);
        L2Token weth = new L2Token("WETH");
        L2Token nextWETH = new L2Token("nextWETH");
        L2Token xez = new L2Token("xezETH");
        L2Connext connext = new L2Connext(nextWETH);
        L2Agg agg = new L2Agg();
        agg.set(1.02e18, block.timestamp);
        RenzoOracleL2 o = RenzoOracleL2(address(new ERC1967Proxy(address(new RenzoOracleL2()),
            abi.encodeCall(RenzoOracleL2.initialize, (AggregatorV3Interface(address(agg)))))));
        address receiver = address(0xCC1F);
        xRenzoDeposit d = xRenzoDeposit(payable(address(new ERC1967Proxy(address(new xRenzoDeposit()),
            abi.encodeCall(xRenzoDeposit.initialize, (1.02e18, IERC20(address(xez)), IERC20(address(weth)),
                IERC20(address(nextWETH)), IConnext(address(connext)), bytes32(uint256(1)), receiver, 1, address(0xB1),
                IRenzoOracleL2(address(o))))))));

        // Chainlink feed stops updating; the L1 price keeps arriving via the receiver
        vm.warp(block.timestamp + 2 days);
        vm.prank(receiver);
        d.updatePrice(1.021e18, block.timestamp - 60); // fresh price, 1 minute old
        assertEq(d.lastPriceTimestamp(), block.timestamp - 60);

        address user = address(0x5E5);
        vm.deal(user, 1 ether);
        vm.prank(user);
        vm.expectRevert(OraclePriceExpired.selector);
        d.depositETH{value: 1 ether}(0, block.timestamp);

        // same call works once the stale oracle is removed: the receiver price alone was usable
        d.setOraclePriceFeed(IRenzoOracleL2(address(0)));
        vm.prank(user);
        uint256 minted = d.depositETH{value: 1 ether}(0, block.timestamp);
        assertGt(minted, 0);
    }
}
