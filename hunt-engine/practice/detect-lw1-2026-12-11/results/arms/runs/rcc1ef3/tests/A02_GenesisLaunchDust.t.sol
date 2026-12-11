// SPDX-License-Identifier: MIT
pragma solidity 0.8.13;

import "forge-std/Test.sol";
import "./MocksA.sol";
import {PairFactory} from "../../contracts/factories/PairFactory.sol";
import {PairGenerator} from "../../contracts/PairGenerator.sol";
import {Pair} from "../../contracts/Pair.sol";
import {RouterV2} from "../../contracts/RouterV2.sol";
import {GenesisPool} from "../../contracts/GenesisPool.sol";
import {IGenesisPoolBase} from "../../contracts/interfaces/IGenesisPoolBase.sol";

contract AuctionA02 {
    function getNativePrice() external pure returns (uint256) { return 1e18; }
    function getNativeTokenAmount(uint256 d) external pure returns (uint256) { return d; }
    function getFundingTokenAmount(uint256 n) external pure returns (uint256) { return n; }
    function purchased(uint256) external {}
}

contract A02_GenesisLaunchDust is Test {
    PairFactory pf;
    RouterV2 router;
    GenesisPool gp;
    MockERC20A nativeT;
    MockERC20A fundingT;
    address pair;
    address tokenOwner = address(0x70E);
    address depositor = address(0xDE9);
    address attacker = address(0xA77AC);

    function setUp() public {
        vm.warp(10_000_000);
        nativeT = new MockERC20A("NAT", "NAT", 18);
        fundingT = new MockERC20A("FUND", "FUND", 18);
        pf = new PairFactory();
        pf.initialize(address(new PairGenerator())); // this test = feeManager (stands in for GenesisPoolManager)
        router = new RouterV2(address(pf), address(0x1111), address(0), address(0), address(0), address(0));

        // GenesisPoolManager.depositNativeToken: pool created, native tokens moved in, info set
        gp = new GenesisPool(address(this), address(0x7E), tokenOwner, address(nativeT), address(fundingT));
        nativeT.mint(address(gp), 1000e18);
        IGenesisPoolBase.GenesisInfo memory gi = IGenesisPoolBase.GenesisInfo({
            tokenOwner: tokenOwner, nativeToken: address(nativeT), fundingToken: address(fundingT), stable: false,
            duration: 4 * 1800, threshold: 5000, supplyPercent: 10000, startPrice: 1e18,
            startTime: block.timestamp, maturityTime: 0
        });
        IGenesisPoolBase.TokenAllocation memory ta;
        ta.proposedNativeAmount = 1000e18;
        ta.proposedFundingAmount = 1000e18;
        gp.setGenesisPoolInfo(gi, ta, address(new AuctionA02()));

        // GenesisPoolManager.approveGenesisPool: pair created empty, genesis flag on, pool approved
        pair = pf.createPair(address(nativeT), address(fundingT), false);
        pf.setGenesisStatus(pair, true);
        gp.approvePool(pair);

        // a contributor deposits the full funding amount
        fundingT.mint(depositor, 1000e18);
        vm.prank(depositor);
        fundingT.approve(address(gp), type(uint256).max);
        gp.depositToken(depositor, 1000e18);
    }

    // GenesisPoolManager._launchPool step 1: genesis flag off (step 2 is GenesisPool.launch(router, ...))
    function _flagOff() internal {
        pf.setGenesisStatus(pair, false);
    }

    function test_A02_oneWeiDonationPlusSyncBricksLaunch() public {
        // attacker: 1 wei of the funding token (a public connector token) into the empty genesis pair, then sync()
        fundingT.mint(attacker, 1);
        vm.startPrank(attacker);
        fundingT.transfer(pair, 1);
        Pair(pair).sync();
        vm.stopPrank();
        (uint r0, uint r1,) = Pair(pair).getReserves();
        assertTrue((r0 == 0) != (r1 == 0), "one-sided reserves");

        // launch now always reverts inside RouterV2._addLiquidity -> quoteLiquidity (reserveA == 0)
        _flagOff();
        vm.expectRevert(bytes("INL"));
        gp.launch(address(router), 0);

        // depositor funds are locked: claimDeposits only works in NOT_QUALIFIED, pool stays PRE_LISTING/PRE_LAUNCH
        vm.prank(depositor);
        vm.expectRevert(bytes("INS"));
        gp.claimDeposits();
        assertEq(fundingT.balanceOf(address(gp)), 1000e18);
    }

    function test_A02_control_launchReachesGaugeWithoutDonation() public {
        // without the donation the router step succeeds; the call only fails later at the (absent) gauge
        _flagOff();
        // prove the router step itself works on the clean pair: same call GenesisPool makes
        nativeT.mint(address(this), 10e18);
        fundingT.mint(address(this), 10e18);
        nativeT.approve(address(router), type(uint256).max);
        fundingT.approve(address(router), type(uint256).max);
        (,, uint liq) = router.addLiquidity(address(nativeT), address(fundingT), false, 10e18, 10e18, 0, 0, address(this), block.timestamp + 1);
        assertGt(liq, 0);
    }
}
