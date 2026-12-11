// SPDX-License-Identifier: MIT
pragma solidity 0.8.13;

import "forge-std/Test.sol";
import "./MocksA.sol";
import {GaugeCL} from "../../contracts/AlgebraCLVe33/GaugeCL.sol";
import {IGaugeManager} from "../../contracts/interfaces/IGaugeManager.sol";
import {IncentiveKey} from "@cryptoalgebra/integral-farming/contracts/base/IncentiveKey.sol";

contract PoolA06 {
    function communityVault() external pure returns (address) { return address(0xCAFE); }
}

contract VPoolA06 {
    function rewardRates() external pure returns (uint128, uint128) { return (0, 0); }
}

contract FarmingA06 {
    address public rewardToken;
    address public pool;
    address public vpool;
    uint256 public added;
    constructor(address r, address p) { rewardToken = r; pool = p; vpool = address(new VPoolA06()); }
    function incentiveKeys(address) external view returns (address, address, address, uint256) {
        return (rewardToken, address(0), pool, 0);
    }
    function incentives(bytes32) external view returns (uint128, uint128, address, uint24, bool, address) {
        return (0, 0, vpool, 0, false, address(0));
    }
    function addRewards(IncentiveKey memory, uint128 amt, uint128) external {
        MockERC20A(rewardToken).transferFrom(msg.sender, address(this), amt);
        added += amt;
    }
}

contract A06_GaugeCLRateShadow is Test {
    GaugeCL gauge;
    MockERC20A black;
    FarmingA06 farm;
    address distribution = address(0xD157);

    function setUp() public {
        vm.warp(1800 * 1000);
        black = new MockERC20A("BLACK", "BLACK", 18);
        PoolA06 pool = new PoolA06();
        farm = new FarmingA06(address(black), address(pool));
        IGaugeManager.FarmingParam memory fp = IGaugeManager.FarmingParam(address(0), address(farm), address(0));
        gauge = new GaugeCL(address(black), address(1), address(pool), distribution, address(0), address(0), true, fp, address(0), address(this));
        black.mint(distribution, 1_000_000e18);
        vm.prank(distribution);
        black.approve(address(gauge), type(uint256).max);
    }

    function test_A06_returnedRateIgnoresLeftover_storageRateNeverSet() public {
        vm.prank(distribution);
        (, uint256 r1,) = gauge.notifyRewardAmount(address(black), 1800e18);
        assertEq(r1, 1e18, "first rate = reward / DURATION");

        // half the period later a second notify: leftover (900e18) must be folded in -> (1800+900)/1800 = 1.5e18
        vm.warp(block.timestamp + 900);
        vm.prank(distribution);
        (, uint256 r2,) = gauge.notifyRewardAmount(address(black), 1800e18);
        assertEq(r2, 1e18, "leftover ignored: named return shadows storage rewardRate");
        assertEq(gauge.rewardRate(), 0, "storage rewardRate never written");
        assertEq(gauge.rewardForDuration(), 0, "public view reports 0");
        assertEq(farm.added(), 3600e18);
    }
}
