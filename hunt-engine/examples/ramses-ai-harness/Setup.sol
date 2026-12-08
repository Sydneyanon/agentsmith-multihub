// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;
// AI-step harness (hunt-engine step 02) for 2024-10-ramses-exchange. See README.md (not blind).
import {BaseSetup} from "@chimera/BaseSetup.sol";
import {vm} from "@chimera/Hevm.sol";
import {HuntMockToken} from "./HuntMockToken.sol";
import {AccessManager} from "@openzeppelin/contracts/access/manager/AccessManager.sol";
import {RamsesV3Factory} from "contracts/CL/core/RamsesV3Factory.sol";
import {RamsesV3PoolDeployer} from "contracts/CL/core/RamsesV3PoolDeployer.sol";
import {RamsesV3Pool} from "contracts/CL/core/RamsesV3Pool.sol";
import {GaugeV3} from "contracts/CL/gauge/GaugeV3.sol";

contract HuntVoterStub {
    address public emissionsToken;
    constructor(address e) { emissionsToken = e; }
}

contract HuntFeeCollectorStub {
    function collectProtocolFees(address) external {}
}

abstract contract Setup is BaseSetup {
    HuntMockToken internal tokenA;
    HuntMockToken internal tokenB;
    HuntMockToken internal emis;
    address[] internal actors;
    address internal currentActor;
    uint256 internal constant INITIAL = 1e36;

    AccessManager internal am;
    RamsesV3Factory internal factory;
    RamsesV3PoolDeployer internal deployer;
    RamsesV3Pool internal pool;
    GaugeV3 internal gauge;
    address internal token0;
    address internal token1;
    address[] internal rewardTokens;

    function setup() internal virtual override {
        tokenA = new HuntMockToken("HuntA", "HA", 18);
        tokenB = new HuntMockToken("HuntB", "HB", 18);
        emis = new HuntMockToken("HuntE", "HE", 18);
        am = new AccessManager(address(this));
        factory = new RamsesV3Factory(address(am));
        deployer = new RamsesV3PoolDeployer(address(factory));
        factory.initialize(address(deployer));
        pool = RamsesV3Pool(factory.createPool(address(tokenA), address(tokenB), 50, uint160(1 << 96)));
        token0 = pool.token0();
        token1 = pool.token1();
        HuntVoterStub voter = new HuntVoterStub(address(emis));
        HuntFeeCollectorStub fc = new HuntFeeCollectorStub();
        gauge = new GaugeV3(address(voter), address(0xdead), address(fc), address(pool));
        rewardTokens.push(token0); rewardTokens.push(token1); rewardTokens.push(address(emis));
        for (uint256 i = 0; i < rewardTokens.length; i++) {
            HuntMockToken(rewardTokens[i]).mint(address(this), INITIAL);
            HuntMockToken(rewardTokens[i]).approve(address(gauge), type(uint256).max);
        }
        actors.push(address(0x10000)); actors.push(address(0x20000)); actors.push(address(0x30000));
        currentActor = actors[0];
    }

    // pool callbacks (the harness is the LP / trader / reward funder)
    function uniswapV3MintCallback(uint256 a0, uint256 a1, bytes calldata) external {
        require(msg.sender == address(pool));
        if (a0 > 0) HuntMockToken(token0).transfer(msg.sender, a0);
        if (a1 > 0) HuntMockToken(token1).transfer(msg.sender, a1);
    }

    function uniswapV3SwapCallback(int256 d0, int256 d1, bytes calldata) external {
        require(msg.sender == address(pool));
        if (d0 > 0) HuntMockToken(token0).transfer(msg.sender, uint256(d0));
        if (d1 > 0) HuntMockToken(token1).transfer(msg.sender, uint256(d1));
    }
}
