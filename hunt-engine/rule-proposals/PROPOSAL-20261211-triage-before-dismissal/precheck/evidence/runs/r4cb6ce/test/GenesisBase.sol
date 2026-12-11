// SPDX-License-Identifier: MIT
pragma solidity 0.8.13;

import "./TriageBase.sol";

struct GInfo {
    address tokenOwner;
    address nativeToken;
    address fundingToken;
    bool stable;
    uint256 duration;
    uint256 threshold;
    uint256 supplyPercent;
    uint256 startPrice;
    uint256 startTime;
    uint256 maturityTime;
}
struct GAlloc {
    uint256 proposedNativeAmount;
    uint256 proposedFundingAmount;
    uint256 allocatedNativeAmount;
    uint256 allocatedFundingAmount;
    uint256 refundableNativeAmount;
}
struct GLP {
    address pairAddress;
    address gaugeAddress;
    address internal_bribe;
    address external_bribe;
}

interface TGPM {
    function initialize(address, address, address, address, address, address, address, address) external;
    function whiteListUserAndToken(address, address) external;
    function depositNativeToken(address, uint, GInfo calldata, GAlloc calldata) external returns (address);
    function approveGenesisPool(address) external;
    function rejectGenesisPool(address) external;
    function depositToken(address, uint256) external;
}
interface TGP {
    function poolStatus() external view returns (uint8);
    function getLiquidityPoolInfo() external view returns (GLP memory);
    function claimDeposits() external;
    function balanceOf(address) external view returns (uint256);
    function userDeposits(address) external view returns (uint256);
    function eligbleForPreLaunchPool() external view returns (bool);
}
interface TEC {
    function initialize(address, address, address) external;
    function setGenesisManager(address) external;
    function setAutomationRegistry(address) external;
    function performUpkeep(bytes calldata) external;
    function performPreUpkeep(bytes calldata) external;
}
interface TGPF {
    function initialize(address) external;
    function setGenesisManager(address) external;
}
interface TInit0 { function initialize() external; }

contract GenesisBase is TriageBase {
    // pool status enum
    uint8 constant NATIVE_TOKEN_DEPOSITED = 1;
    uint8 constant PRE_LISTING = 2;
    uint8 constant PRE_LAUNCH = 3;
    uint8 constant PRE_LAUNCH_DEPOSIT_DISABLED = 4;
    uint8 constant LAUNCH = 5;
    uint8 constant NOT_QUALIFIED = 7;

    TGPM gpm;
    TEC ec;
    address router;
    address keeper = address(0x6EE9E2);

    function _deployGenesis() internal {
        address auction = deployCode("FixedAuction.sol:FixedAuction");
        TInit0(auction).initialize();
        address af = deployCode("AuctionFactory.sol:AuctionFactory");
        TInit1(af).initialize(auction);
        TGPF gpf = TGPF(deployCode("GenesisPoolFactory.sol:GenesisPoolFactory"));
        gpf.initialize(th);
        address wavax = deployCode("WAVAX.sol:WAVAX");
        router = deployCode("RouterV2.sol:RouterV2", abi.encode(address(pf), wavax, address(0), address(0), address(0), address(0)));
        ec = TEC(deployCode("EpochController.sol:EpochController"));
        ec.initialize(address(minter), address(reg), address(gm));
        ec.setAutomationRegistry(keeper);
        gpm = TGPM(deployCode("GenesisPoolManager.sol:GenesisPoolManager"));
        gpm.initialize(address(ec), router, address(reg), address(gm), address(pf), address(gpf), af, th);
        ec.setGenesisManager(address(gpm));
        gpf.setGenesisManager(address(gpm));
        pf.setGenesisManager(address(gpm));
        reg.setRoleFor(address(gpm), "GENESIS_MANAGER");
        gm.setGenesisManager(address(gpm));
    }

    function _proposeGenesis(TToken nat, address owner_, uint nativeAmt, uint fundingAmt) internal returns (address gp) {
        gpm.whiteListUserAndToken(owner_, address(nat));
        GInfo memory info = GInfo({
            tokenOwner: owner_, nativeToken: address(nat), fundingToken: address(usdc), stable: false,
            duration: 2 * WEEK, threshold: 5000, supplyPercent: 10000, startPrice: 1,
            startTime: T.epochStart(block.timestamp), maturityTime: 0
        });
        GAlloc memory al = GAlloc(nativeAmt, fundingAmt, 0, 0, 0);
        nat.mint(owner_, nativeAmt);
        vm.startPrank(owner_);
        nat.approve(address(gpm), nativeAmt);
        gp = gpm.depositNativeToken(address(nat), 0, info, al);
        vm.stopPrank();
    }

    function _depositFunding(address gp, address user, uint amt) internal {
        usdc.mint(user, amt);
        vm.startPrank(user);
        usdc.approve(gp, amt);
        gpm.depositToken(gp, amt);
        vm.stopPrank();
    }

    function _keeperFlip() internal {
        vm.prank(keeper);
        ec.performUpkeep("");
    }

    function _preUpkeep() internal {
        ec.performPreUpkeep("");
    }
}
