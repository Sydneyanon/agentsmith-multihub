// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.19;

import "./TriageBase.sol";
import "../../contracts/Bridge/L2/xRenzoDeposit.sol";
import "../../contracts/Bridge/L1/xRenzoBridge.sol";
import { XERC20 } from "../../contracts/Bridge/xERC20/contracts/XERC20.sol";
import { XERC20Lockbox } from "../../contracts/Bridge/xERC20/contracts/XERC20Lockbox.sol";
import { Receiver } from "../../contracts/Bridge/L2/PriceFeed/CCIPReceiver.sol";
import { Client } from "@chainlink/contracts-ccip/src/v0.8/ccip/libraries/Client.sol";

// L2 Connext stand-in: swaps WETH -> nextWETH 1:1 and records xcall
contract TMockConnextL2 {
    TMockToken public next;
    uint256 public lastXcallAmount;
    constructor(TMockToken n) { next = n; }
    function swapExact(bytes32, uint256 amountIn, address assetIn, address, uint256, uint256) external payable returns (uint256) {
        IERC20(assetIn).transferFrom(msg.sender, address(this), amountIn);
        next.mint(msg.sender, amountIn);
        return amountIn;
    }
    function xcall(uint32, address, address asset, address, uint256 amount, uint256, bytes calldata) external payable returns (bytes32) {
        IERC20(asset).transferFrom(msg.sender, address(this), amount);
        lastXcallAmount = amount;
        return bytes32(0);
    }
}

contract TMockOracleL2 {
    uint256 public p; uint256 public t;
    function set(uint256 _p, uint256 _t) external { p = _p; t = _t; }
    function getMintRate() external view returns (uint256, uint256) { return (p, t); }
}

contract TriageBridgeTest is TriageBase {
    // L2
    TMockWETH weth2;
    TMockToken next;
    TMockConnextL2 cx2;
    XERC20 xez2;
    xRenzoDeposit dep;
    // L1
    TMockWETH weth1;
    XERC20 xez1;
    XERC20Lockbox lockbox;
    xRenzoBridge bridge;
    TMockToken link;

    receive() external payable {}

    function setUp() public override {
        super.setUp();
        // ---- L1 side ----
        weth1 = new TMockWETH();
        link = new TMockToken("LINK");
        xez1 = XERC20(_proxy(address(new XERC20())));
        xez1.initialize("xezETH", "xezETH", address(this));
        lockbox = XERC20Lockbox(payable(_proxy(address(new XERC20Lockbox()))));
        lockbox.initialize(address(xez1), address(ezETH), false);
        xez1.setLockbox(address(lockbox));
        bridge = xRenzoBridge(payable(_proxy(address(new xRenzoBridge()))));
        bridge.initialize(
            IERC20(address(ezETH)), IERC20(address(xez1)), IRestakeManager(address(rm)), IERC20(address(weth1)),
            IXERC20Lockbox(address(lockbox)), IConnext(address(this)), IRouterClient(address(0x1)),
            IRateProvider(address(0x2)), LinkTokenInterface(address(link)), IRoleManager(address(roleManager))
        );
        xez1.setLimits(address(bridge), 0, 1e30);

        // ---- L2 side ----
        weth2 = new TMockWETH();
        next = new TMockToken("nextWETH");
        cx2 = new TMockConnextL2(next);
        xez2 = XERC20(_proxy(address(new XERC20())));
        xez2.initialize("xezETH", "xezETH", address(this));
        dep = xRenzoDeposit(payable(_proxy(address(new xRenzoDeposit()))));
        dep.initialize(
            1e18, IERC20(address(xez2)), IERC20(address(weth2)), IERC20(address(next)), IConnext(address(cx2)),
            bytes32(uint256(1)), address(this), 1, address(bridge), IRenzoOracleL2(address(0))
        );
        xez2.setLimits(address(dep), 1e30, 0);
        dep.setAllowedBridgeSweeper(address(this), true);

        // live L1 protocol
        _depositETH(carol, 1000 ether);
    }

    function _l2Deposit(address u, uint256 a) internal returns (uint256) {
        weth2.mint(u, a);
        vm.deal(address(weth2), address(weth2).balance + a);
        vm.startPrank(u);
        weth2.approve(address(dep), a);
        uint256 out = dep.deposit(a, 0, block.timestamp);
        vm.stopPrank();
        return out;
    }

    // Connext fast path: router fronts the funds minus its fee, sends tokens to `to`, then calls xReceive;
    // a reverting xReceive does not revert the transfer (funds stay at `to`).
    function _deliverToL1(uint256 bridgedAmount, uint256 routerFeeBps) internal returns (bool ok) {
        uint256 amt = bridgedAmount - bridgedAmount * routerFeeBps / 10_000;
        weth1.mint(address(bridge), amt);
        vm.deal(address(weth1), address(weth1).balance + amt);
        try bridge.xReceive(bytes32(0), amt, address(weth1), address(dep), 1, abi.encode(bridgedAmount)) {
            ok = true;
        } catch {
            ok = false;
        }
    }

    // ---------- G17: L2 mints at a lagging price, L1 mints at the current price ----------
    // items r5c7855-s07, r32157b-s06
    function test_G17_l2SupplyExceedsLockboxBacking() public {
        // one day of ezETH yield accrues on L1 while the L2 price is the one pushed ~23h ago
        vm.deal(address(0xfee), 1 ether);
        vm.prank(address(0xfee));
        (bool ok, ) = address(dq).call{ value: 0.1 ether }(""); // ~0.01% on 1000 ETH, about one day at 3.6% APR
        assertTrue(ok);
        vm.warp(block.timestamp + 23 hours);
        emit log_named_uint("L1 price", _price());
        (uint256 l2Price, ) = dep.getMintRate();
        emit log_named_uint("L2 price", l2Price);

        _l2Deposit(alice, 100 ether);
        dep.sweep();
        assertTrue(_deliverToL1(cx2.lastXcallAmount(), 5), "xReceive succeeded");

        uint256 l2Supply = xez2.totalSupply();
        uint256 backing = ezETH.balanceOf(address(lockbox));
        emit log_named_uint("L2 xezETH supply", l2Supply);
        emit log_named_uint("L1 lockbox ezETH", backing);
        assertGt(l2Supply, backing, "L2 xezETH is not fully backed by ezETH in the lockbox");
    }

    // ---------- G5: bridgeRouterFeeBps / sweeper fee ----------
    // items rfb2808-s08, rc1cb04-s13
    function test_G5_routerFeeAndSweeperFee() public {
        uint256 minted = _l2Deposit(alice, 100 ether);
        // 5 bps bridge fee kept for the sweeper, 5 bps router fee deducted from the mint
        assertEq(minted, 99.934008 ether);
        assertEq(next.balanceOf(address(dep)), 99.984 ether, "full swapped amount is bridged");
        uint256 me0 = address(this).balance;
        dep.sweep();
        assertEq(address(this).balance - me0, 0.016 ether, "whitelisted sweeper receives the bridge fee");
        // fast path: Connext router takes its ~5 bps, so L1 receives exactly what was priced on L2
        assertEq(cx2.lastXcallAmount() - cx2.lastXcallAmount() * 5 / 10_000, minted);
    }

    // ---------- G14: xReceive reverts when RestakeManager paused / TVL cap ----------
    // item rc1cb04-s09
    function test_G14_xReceiveFailsWhilePaused() public {
        _l2Deposit(alice, 100 ether);
        dep.sweep();
        rm.setPaused(true);
        bool ok = _deliverToL1(cx2.lastXcallAmount(), 5);
        assertFalse(ok, "xReceive reverts");
        assertGt(weth1.balanceOf(address(bridge)), 99 ether, "WETH parked in xRenzoBridge");
        assertEq(ezETH.balanceOf(address(lockbox)), 0, "no ezETH backs the L2 xezETH");
        assertGt(xez2.totalSupply(), 99 ether);
        // after unpause nothing in the bridge can complete the deposit; only recoverERC20 by bridge admin
        rm.setPaused(false);
        assertEq(ezETH.balanceOf(address(lockbox)), 0);
    }

    function test_G14_xReceiveFailsAtTvlCap() public {
        _l2Deposit(alice, 100 ether);
        dep.sweep();
        rm.setMaxDepositTVL(_tvl() + 10 ether);
        bool ok = _deliverToL1(cx2.lastXcallAmount(), 5);
        assertFalse(ok, "xReceive reverts on MaxTVLReached");
        assertEq(ezETH.balanceOf(address(lockbox)), 0);
        assertGt(weth1.balanceOf(address(bridge)), 99 ether);
    }

    // ---------- G15: xERC20 burning limit on the bridge ----------
    // item r32157b-s11
    function test_G15_burnLimitBelowSweep() public {
        xez1.setLimits(address(bridge), 0, 50 ether);
        _l2Deposit(alice, 100 ether);
        dep.sweep();
        assertFalse(_deliverToL1(cx2.lastXcallAmount(), 5), "reverts only when admin limit < sweep");
        xez1.setLimits(address(bridge), 0, 1e30);
        // with a limit sized for sweeps the same delivery succeeds
        assertTrue(_deliverToL1(cx2.lastXcallAmount(), 5));
    }

    // ---------- G10: 10% divergence check blocks the price push ----------
    // items rc1cb04-s06, r32157b-s07
    function test_G10_bigMoveBlocksPriceUpdate() public {
        // ezETH falls 15% on L1 (large slashing); L1 pushes the new price
        vm.warp(block.timestamp + 1 hours);
        vm.expectRevert(InvalidOraclePrice.selector);
        dep.updatePrice(0.85e18, block.timestamp);
        // L2 keeps minting at the old price: depositor gets ~15% less value than fair
        uint256 minted = _l2Deposit(alice, 100 ether);
        uint256 fair = uint256(99.934008 ether) * 1e18 / 0.85e18;
        emit log_named_uint("minted", minted);
        emit log_named_uint("fair", fair);
        assertLt(minted * 100 / fair, 86, "depositor short by ~15%");
        // owner can step the price in <=10% moves (two txs)
        dep.updatePriceByOwner(0.91e18);
        vm.warp(block.timestamp + 12);
        dep.updatePriceByOwner(0.85e18);
        assertEq(dep.lastPrice(), 0.85e18);
    }

    // ---------- G16: paused receivers / out-of-order price messages ----------
    // items r32157b-s12, rc1cb04-d03
    function test_G16_pausedReceiverAndOldTimestamps() public {
        Receiver r = new Receiver(address(this), address(bridge), 1);
        r.setRenzoDeposit(address(dep));
        dep.setReceiverPriceFeed(address(r));
        Client.Any2EVMMessage memory m;
        m.sourceChainSelector = 1;
        m.sender = abi.encode(address(bridge));
        vm.warp(block.timestamp + 1 hours);
        uint256 tOld = block.timestamp - 10;
        m.data = abi.encode(uint256(1.001e18), tOld);
        vm.expectRevert(bytes("Pausable: paused"));
        r.ccipReceive(m);
        r.unPause();
        // newer message arrives first
        Client.Any2EVMMessage memory m2;
        m2.sourceChainSelector = 1;
        m2.sender = abi.encode(address(bridge));
        m2.data = abi.encode(uint256(1.002e18), block.timestamp);
        r.ccipReceive(m2);
        // the older one (re-executed later) is rejected, but the newer price is already in place
        vm.expectRevert(abi.encodeWithSelector(InvalidTimestamp.selector, tOld));
        r.ccipReceive(m);
        assertEq(dep.lastPrice(), 1.002e18);
    }

    // ---------- r32157b-s08: getRate returns lastPrice ----------
    function test_S08_getRateVsMintRate() public {
        TMockOracleL2 o = new TMockOracleL2();
        vm.warp(block.timestamp + 1 hours);
        o.set(1.01e18, block.timestamp);
        dep.setOraclePriceFeed(IRenzoOracleL2(address(o)));
        (uint256 mintRate, ) = dep.getMintRate();
        assertEq(mintRate, 1.01e18);
        assertEq(dep.getRate(), 1e18, "view returns the pushed lastPrice");
    }
}
