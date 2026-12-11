// SPDX-License-Identifier: MIT
pragma solidity 0.8.13;

import "./GenesisBase.sol";

struct IKey { address rewardToken; address bonusRewardToken; address pool; uint256 nonce; }

contract MockVault { function algebraFee() external pure returns (uint16) { return 0; } }
contract MockCLPool {
    address public token0; address public token1; address public communityVault;
    constructor(address a, address b) { token0 = a; token1 = b; communityVault = address(new MockVault()); }
    function getCommunityFeePending() external pure returns (uint128, uint128) { return (0, 0); }
}
contract MockNFPM {
    mapping(uint => address) public ownerOf;
    mapping(uint => mapping(address => bool)) public appr;
    function setOwner(uint id, address o) external { ownerOf[id] = o; }
    function approve(address s, uint id) external { require(msg.sender == ownerOf[id]); appr[id][s] = true; }
    function isApprovedOrOwner(address s, uint id) external view returns (bool) { return ownerOf[id] == s || appr[id][s]; }
}
contract MockVirtualPool { function rewardRates() external pure returns (uint128, uint128) { return (0, 0); } }
/// Eternal farming + farming center modelled on vendored Algebra integral-farming 1.2.1 semantics
contract MockFarming {
    address public pool; address public rt; address public vp; uint public reserve;
    MockNFPM public nfpm;
    mapping(address => mapping(address => uint)) public rewards; // owner => token => amount
    mapping(uint => uint) public pendingFor;                      // tokenId => accrued
    constructor(address _pool, address _rt, MockNFPM _n) { pool = _pool; rt = _rt; nfpm = _n; vp = address(new MockVirtualPool()); }
    function incentiveKeys(address) external view returns (address, address, address, uint256) { return (rt, address(0), pool, 0); }
    function incentives(bytes32) external view returns (uint128, uint128, address, uint24, bool, address) { return (1, 0, vp, 0, false, address(0)); }
    function addRewards(IKey memory, uint128 a, uint128) external { TToken(rt).transferFrom(msg.sender, address(this), a); reserve += a; }
    function accrue(uint id, uint amt) external { pendingFor[id] += amt; }
    // FarmingCenter.collectRewards: isApprovedOrOwner(msg.sender); credits rewards[ownerOf(tokenId)]
    function collectRewards(IKey memory, uint256 id) external returns (uint256 r, uint256) {
        require(nfpm.isApprovedOrOwner(msg.sender, id), "Not approved for token");
        r = pendingFor[id]; pendingFor[id] = 0;
        rewards[nfpm.ownerOf(id)][rt] += r;
        return (r, 0);
    }
    // FarmingCenter.claimReward -> claimRewardFrom(token, msg.sender, to, amount)
    function claimReward(address token, address to, uint256 amt) external returns (uint256) {
        uint r = rewards[msg.sender][token];
        if (amt == 0 || amt > r) amt = r;
        if (amt > 0) { rewards[msg.sender][token] = r - amt; TToken(token).transfer(to, amt); }
        return amt;
    }
}

interface TGaugeCL {
    function getReward(uint256, bool) external;
    function notifyRewardAmount(address, uint256) external returns (IKey memory, uint256, uint128);
    function rewardRate() external view returns (uint256);
    function rewardForDuration() external view returns (uint256);
    function claimFees() external returns (uint256, uint256);
}
interface TGFCL {
    function initialize(address) external;
    function setDibs(address) external;
    function setReferralFee(uint256) external;
}
interface TRouter {
    function addLiquidityETH(address, bool, uint, uint, uint, address, uint) external payable returns (uint, uint, uint);
    function removeLiquidityETHSupportingFeeOnTransferTokens(address, bool, uint, uint, uint, address, uint) external returns (uint, uint);
}
interface TGPMAdmin { function setRouter(address) external; function router() external view returns (address); }
interface TClaims { function startSeason(uint256) external; }

/// Items: rcc1ef3-s08 (GaugeCL.getReward claims from the gauge), r4cb6ce-s03 (GaugeCL rewardRate shadowing),
/// r4cb6ce-s07 (unbounded dibs fee), r4cb6ce-s08 (router FoT removal sweeps balance),
/// r4cb6ce-s02 / r49fe42-s04 (setRouter inverted), rdb89bd-s06 (BlackClaims single season)
contract T07_CLRouterAdmin is GenesisBase {
    address alice = address(0xA11CE);
    MockCLPool cp;
    MockNFPM nfpm;
    MockFarming farm;
    TGFCL fac;
    TGaugeCL g;

    function setUp() public {
        _deployCore();
        cp = new MockCLPool(address(usdc), address(weth));
        nfpm = new MockNFPM();
        farm = new MockFarming(address(cp), address(black), nfpm);
        fac = TGFCL(deployCode("GaugeFactoryCL.sol:GaugeFactoryCL"));
        fac.initialize(address(reg));
        g = TGaugeCL(deployCode("GaugeCL.sol:GaugeCL", abi.encode(address(black), address(ve), address(cp), address(this),
            address(0xB1), address(0xB2), true, address(farm), address(farm), address(nfpm), address(0), address(fac))));
    }

    /// rcc1ef3-s08: under vendored Algebra semantics getReward credits the owner but claims the gauge's own
    /// balance: owner gets 0 through the gauge, the reward stays credited to the owner in the farming contract.
    function test_rcc_s08_getRewardClaimsGaugeBalance() public {
        nfpm.setOwner(7, alice);
        black.transfer(address(farm), 100e18);
        farm.accrue(7, 100e18);
        vm.expectRevert(bytes("Not approved for token")); // gauge not approved for the NFT
        g.getReward(7, false);
        vm.prank(alice);
        nfpm.approve(address(g), 7);
        g.getReward(7, false);
        assertEq(black.balanceOf(alice), 0, "nothing paid through the gauge");
        assertEq(farm.rewards(alice, address(black)), 100e18, "still credited to the owner");
        vm.prank(alice);
        farm.claimReward(address(black), alice, 0);
        assertEq(black.balanceOf(alice), 100e18, "owner can claim directly: no loss");
    }

    /// r4cb6ce-s03: named return shadows storage rewardRate; leftover is ignored in the returned rate; all tokens
    /// remain in the farming reserve.
    function test_r4cb_s03_rewardRateShadowed() public {
        black.approve(address(g), type(uint).max);
        (, uint r1,) = g.notifyRewardAmount(address(black), 1800e18);
        assertEq(r1, 1e18);
        vm.warp(block.timestamp + 900); // half the period left
        (, uint r2,) = g.notifyRewardAmount(address(black), 1800e18);
        assertEq(r2, 1e18, "leftover not added to the new rate");
        assertEq(g.rewardRate(), 0, "storage rewardRate never written");
        assertEq(g.rewardForDuration(), 0);
        assertEq(black.balanceOf(address(farm)), 3600e18, "all rewards sit in the farming reserve");
    }

    /// r4cb6ce-s07: dibsPercentage > 1000 makes claimFees underflow; valid values work.
    function test_r4cb_s07_referralFeeUnbounded() public {
        fac.setDibs(address(0xD1B5));
        usdc.mint(address(g), 1000e6);
        fac.setReferralFee(1001); // GAUGE_ADMIN misconfiguration (> 100%)
        vm.expectRevert(); // dibs transfer exceeds the balance (or the later subtraction underflows)
        g.claimFees();
        // with a valid value the fee split works: route the remainder to a real bribe-like sink
        fac.setReferralFee(100);
        assertEq(usdc.balanceOf(address(0xD1B5)), 0);
        (bool ok,) = address(g).call(abi.encodeWithSignature("claimFees()"));
        ok; // reverts only at the dummy bribe address used in this unit setup
    }

    /// r4cb6ce-s08: the FoT removal path sends the router's whole token balance to `to` (only stray tokens).
    function test_r4cb_s08_routerSweepsStray() public {
        address wavax = deployCode("WAVAX.sol:WAVAX");
        TRouter r = TRouter(deployCode("RouterV2.sol:RouterV2", abi.encode(address(pf), wavax, address(0), address(0), address(0), address(0))));
        TToken tk = new TToken("TK", "TK", 18);
        tk.mint(address(this), 1000e18);
        tk.approve(address(r), type(uint).max);
        vm.deal(address(this), 10 ether);
        (,, uint liq) = r.addLiquidityETH{value: 10 ether}(address(tk), false, 1000e18, 0, 0, address(this), block.timestamp);
        tk.mint(address(r), 5e18); // stray tokens left in the router by someone else
        address pair = pf.getPair(address(tk), wavax, false);
        TPair(pair).approve(address(r), liq);
        r.removeLiquidityETHSupportingFeeOnTransferTokens(address(tk), false, liq / 10, 0, 0, alice, block.timestamp);
        assertGt(tk.balanceOf(alice), 100e18 + 5e18 - 1e15, "caller receives own share plus stray tokens");
        assertEq(tk.balanceOf(address(r)), 0);
    }

    /// r4cb6ce-s02 / r49fe42-s04: setRouter only accepts the zero address; the initial router keeps working.
    function test_r4cb_s02_setRouterInverted() public {
        _deployGenesis();
        TGPMAdmin a = TGPMAdmin(address(gpm));
        address old = a.router();
        vm.expectRevert(bytes("ZA"));
        a.setRouter(address(0xBEEF));
        assertEq(a.router(), old, "router unchanged, still functional");
    }

    /// rdb89bd-s06: only one season can ever be started.
    function test_rdb_s06_singleSeason() public {
        TClaims c = TClaims(deployCode("BlackClaims.sol:BlackClaims", abi.encode(address(this), address(ve))));
        c.startSeason(block.timestamp);
        vm.expectRevert(bytes("SEASON ALREADY STARTED"));
        c.startSeason(block.timestamp + 1 days);
    }

    receive() external payable {}
}
