// SPDX-License-Identifier: BUSL-1.1
pragma solidity ^0.8.28;

import { Test } from "forge-std/Test.sol";
import { console } from "forge-std/console.sol";
import { ERC1967Proxy } from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";
import { IERC20 } from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

import { ILender } from "../../../contracts/interfaces/ILender.sol";
import { IVaultAdapter } from "../../../contracts/interfaces/IVaultAdapter.sol";
import { AgentConfiguration } from "../../../contracts/lendingPool/libraries/configuration/AgentConfiguration.sol";
import { VaultAdapter } from "../../../contracts/oracle/libraries/VaultAdapter.sol";
import { Oracle } from "../../../contracts/oracle/Oracle.sol";
import { IOracleTypes } from "../../../contracts/interfaces/IOracleTypes.sol";
import { ChainlinkAdapter } from "../../../contracts/oracle/libraries/ChainlinkAdapter.sol";
import { StakedCap } from "../../../contracts/token/StakedCap.sol";
import { FeeAuction } from "../../../contracts/feeAuction/FeeAuction.sol";
import { SymbioticNetworkMiddleware } from
    "../../../contracts/delegation/providers/symbiotic/SymbioticNetworkMiddleware.sol";
import { MockAccessControl } from "../../mocks/MockAccessControl.sol";
import { MockERC20 } from "../../mocks/MockERC20.sol";
import { MockChainlinkPriceFeed } from "../../mocks/MockChainlinkPriceFeed.sol";

contract AgentConfigHarness {
    ILender.AgentConfigurationMap map;

    function set(uint256 id, bool b) external {
        AgentConfiguration.setBorrowing(map, id, b);
    }

    function get(uint256 id) external view returns (bool) {
        return AgentConfiguration.isBorrowing(map, id);
    }
}

contract FakeUtilVault {
    uint256 public util;
    uint256 public idx;
    uint256 public last;

    function set(uint256 u) external {
        idx += util * (block.timestamp - last);
        last = block.timestamp;
        util = u;
    }

    function utilization(address) external view returns (uint256) {
        return util;
    }

    function currentUtilizationIndex(address) external view returns (uint256) {
        return idx + util * (block.timestamp - last);
    }
}

contract FutureFeed {
    function decimals() external pure returns (uint8) {
        return 8;
    }

    function latestRoundData() external view returns (uint80, int256, uint256, uint256, uint80) {
        return (0, 1e8, 0, block.timestamp + 1, 0);
    }
}

contract A_MiscTest is Test {
    MockAccessControl ac;

    function setUp() public {
        vm.warp(1_700_000_000);
        ac = new MockAccessControl();
    }

    // A-S14: AgentConfiguration uses bit (id << 1); for id >= 128 the shift is >= 256 and the bit is lost.
    // Lender accepts reserve ids up to 254, so a borrow of reserve id >= 128 is never flagged and its
    // debt is skipped by calculateTotalDebt (health/borrow capacity ignore it).
    function test_A14_agentConfig_idAbove127_lost() public {
        AgentConfigHarness h = new AgentConfigHarness();
        h.set(127, true);
        assertTrue(h.get(127));
        h.set(128, true);
        assertFalse(h.get(128), "borrowing flag for reserve 128 is silently dropped");
        h.set(200, true);
        assertFalse(h.get(200));
    }

    function _deployVaultAdapter() internal returns (VaultAdapter va) {
        VaultAdapter impl = new VaultAdapter();
        va = VaultAdapter(
            address(new ERC1967Proxy(address(impl), abi.encodeCall(VaultAdapter.initialize, (address(ac)))))
        );
        va.setSlopes(address(0xA), IVaultAdapter.SlopeData({ kink: 0.8e27, slope0: 0.05e27, slope1: 0.5e27 }));
        va.setLimits(10e27, 0.1e27, uint256(1e27) / 1 hours); // multiplier speed: 1 unit per hour
    }

    // A-S15: VaultAdapter multiplier starts at 0; if utilization is above kink, multiplier stays 0
    // (0 * x) and the utilization interest rate is 0 for as long as utilization stays above kink.
    function test_A15_vaultAdapter_multiplierStartsZero() public {
        VaultAdapter va = _deployVaultAdapter();
        FakeUtilVault v = new FakeUtilVault();
        v.set(0.95e27); // high utilization, above kink
        uint256 r1 = va.rate(address(v), address(0xA));
        vm.warp(block.timestamp + 30 days);
        uint256 r2 = va.rate(address(v), address(0xA));
        console.log("rate at 95% utilization (first, after 30d):", r1, r2);
        assertEq(r1, 0);
        assertEq(r2, 0);
        // a moment below kink flips it to minMultiplier
        v.set(0.5e27);
        vm.warp(block.timestamp + 1);
        va.rate(address(v), address(0xA));
        v.set(0.95e27);
        vm.warp(block.timestamp + 1 days);
        assertGt(va.rate(address(v), address(0xA)), 0);
    }

    // A-S16: VaultAdapter.rate (and Oracle.utilizationRate) is permissionless and stateful; anyone calling
    // it often changes the multiplier path vs. the DebtToken-driven cadence (here: frequent pokes keep
    // `_elapsed * rate / 1e27` at 0 so the multiplier never grows above kink).
    function test_A16_vaultAdapter_pokingFreezesMultiplier() public {
        VaultAdapter va = _deployVaultAdapter();
        FakeUtilVault v = new FakeUtilVault();
        v.set(0.5e27);
        va.rate(address(v), address(0xA)); // init -> multiplier = minMultiplier
        vm.warp(block.timestamp + 1);
        va.rate(address(v), address(0xA));
        v.set(0.95e27);
        uint256 snap = vm.snapshotState();
        // case 1: only the protocol calls once a day later
        vm.warp(block.timestamp + 1 days);
        uint256 rOnce = va.rate(address(v), address(0xA));
        vm.revertToState(snap);
        // case 2: someone pokes every 12 seconds for a day
        for (uint256 i; i < 7200; i++) {
            vm.warp(block.timestamp + 12);
            va.rate(address(v), address(0xA));
        }
        uint256 rPoked = va.rate(address(v), address(0xA));
        console.log("rate after 1 day above kink: protocol-only vs poked:", rOnce, rPoked);
        assertLt(rPoked, rOnce);
    }

    // A-S17: PriceOracle._isStale underflows when the primary returns lastUpdated > block.timestamp:
    // getPrice reverts instead of falling back to the backup oracle.
    function test_A17_priceOracle_futureTimestampNoFallback() public {
        Oracle impl = new Oracle();
        Oracle o = Oracle(address(new ERC1967Proxy(address(impl), abi.encodeCall(Oracle.initialize, (address(ac))))));
        address asset = address(0xB);
        FutureFeed ff = new FutureFeed();
        MockChainlinkPriceFeed good = new MockChainlinkPriceFeed(1e8);
        address cl = address(ChainlinkAdapter);
        o.setPriceOracleData(
            asset, IOracleTypes.OracleData({ adapter: cl, payload: abi.encodeWithSelector(ChainlinkAdapter.price.selector, address(ff)) })
        );
        o.setPriceBackupOracleData(
            asset,
            IOracleTypes.OracleData({ adapter: cl, payload: abi.encodeWithSelector(ChainlinkAdapter.price.selector, address(good)) })
        );
        o.setStaleness(asset, 1 hours);
        vm.expectRevert(); // panic 0x11 instead of using backup
        o.getPrice(asset);
    }

    // A-S18: StakedCap.notify can be called by anyone with a 1-wei donation right after vesting ends,
    // locking out the real reward notification for another lockDuration (24h).
    function test_A18_stakedCap_dustNotifyDelaysRewards() public {
        MockERC20 cap = new MockERC20("cUSD", "cUSD", 18);
        StakedCap impl = new StakedCap();
        StakedCap s = StakedCap(
            address(
                new ERC1967Proxy(
                    address(impl), abi.encodeCall(StakedCap.initialize, (address(ac), address(cap), 1 days))
                )
            )
        );
        address u = makeAddr("u");
        cap.mint(u, 1000e18);
        vm.startPrank(u);
        cap.approve(address(s), 1000e18);
        s.deposit(1000e18, u);
        vm.stopPrank();
        // attacker: donate 1 wei + notify
        address att = makeAddr("att");
        cap.mint(att, 1);
        vm.startPrank(att);
        cap.transfer(address(s), 1);
        s.notify();
        vm.stopPrank();
        // real reward (fee auction proceeds) arrives
        cap.mint(address(s), 100e18);
        vm.expectRevert(); // StillVesting
        s.notify();
        vm.warp(block.timestamp + 1 days - 1);
        vm.expectRevert();
        s.notify();
        assertEq(s.totalAssets(), 1000e18 + 1 - s.lockedProfit());
    }

    // A-S19: FeeAuction.buy resets startTimestamp and doubles the price even when the buyer takes
    // only a subset (or only empty assets); the remaining assets then need a new full auction cycle.
    function test_A19_feeAuction_partialBuyResetsPrice() public {
        MockERC20 pay = new MockERC20("cUSD", "cUSD", 18);
        MockERC20 a1 = new MockERC20("A1", "A1", 6);
        MockERC20 a2 = new MockERC20("A2", "A2", 6);
        FeeAuction impl = new FeeAuction();
        FeeAuction fa = FeeAuction(
            address(
                new ERC1967Proxy(
                    address(impl),
                    abi.encodeCall(FeeAuction.initialize, (address(ac), address(pay), address(0xfee), 1 days, 100e18))
                )
            )
        );
        a1.mint(address(fa), 1000e6);
        a2.mint(address(fa), 1000e6);
        vm.warp(block.timestamp + 1 days);
        uint256 p0 = fa.currentPrice();
        address b = makeAddr("b");
        pay.mint(b, p0);
        vm.startPrank(b);
        pay.approve(address(fa), p0);
        address[] memory as_ = new address[](1);
        as_[0] = address(a1);
        uint256[] memory mins = new uint256[](1);
        fa.buy(p0, as_, mins, b, block.timestamp);
        vm.stopPrank();
        assertEq(IERC20(address(a2)).balanceOf(address(fa)), 1000e6, "a2 left behind");
        assertEq(fa.currentPrice(), 100e18, "price reset to min start price (2x)");
    }

    // A-S20: _verifyVault only checks burner.networkReceiver(network); an operator-network receiver
    // (which takes precedence in BurnerRouter) is never checked, so a vault whose slashed funds go
    // elsewhere is accepted.
    function test_A20_middleware_verifyVaultIgnoresOperatorReceiver() public {
        SymbioticNetworkMiddleware impl = new SymbioticNetworkMiddleware();
        address network = makeAddr("network");
        address registry = makeAddr("registry");
        address oracle = makeAddr("oracle");
        SymbioticNetworkMiddleware mw = SymbioticNetworkMiddleware(
            address(
                new ERC1967Proxy(
                    address(impl),
                    abi.encodeCall(
                        SymbioticNetworkMiddleware.initialize,
                        (address(ac), network, registry, oracle, uint48(7 days), 1000)
                    )
                )
            )
        );
        address vault = makeAddr("vault");
        address slasher = makeAddr("slasher");
        address burner = makeAddr("burner");
        address delegator = makeAddr("delegator");
        vm.etch(registry, hex"00");
        vm.etch(vault, hex"00");
        vm.etch(slasher, hex"00");
        vm.etch(burner, hex"00");
        vm.etch(delegator, hex"00");
        vm.mockCall(registry, abi.encodeWithSignature("isEntity(address)", vault), abi.encode(true));
        vm.mockCall(vault, abi.encodeWithSignature("isInitialized()"), abi.encode(true));
        vm.mockCall(vault, abi.encodeWithSignature("epochDuration()"), abi.encode(uint48(7 days)));
        vm.mockCall(vault, abi.encodeWithSignature("slasher()"), abi.encode(slasher));
        vm.mockCall(vault, abi.encodeWithSignature("burner()"), abi.encode(burner));
        vm.mockCall(vault, abi.encodeWithSignature("delegator()"), abi.encode(delegator));
        vm.mockCall(slasher, abi.encodeWithSignature("TYPE()"), abi.encode(uint64(0)));
        vm.mockCall(delegator, abi.encodeWithSignature("TYPE()"), abi.encode(uint64(0)));
        vm.mockCall(burner, abi.encodeWithSignature("networkReceiver(address)", network), abi.encode(address(mw)));
        // operator-specific receiver points elsewhere
        vm.mockCall(burner, abi.encodeWithSignature("operatorNetworkReceiver(address,address)"), abi.encode(makeAddr("evil")));
        mw.registerVault(vault, makeAddr("rewarder"));
        mw.registerAgent(vault, makeAddr("agent"));
        assertEq(mw.vaults(makeAddr("agent")), vault);
    }
}
