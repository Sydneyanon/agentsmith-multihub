// SPDX-License-Identifier: BSD-3-Clause
pragma solidity 0.8.13;

import "forge-std/Test.sol";
import { ERC20 } from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import { ERC1967Proxy } from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";
import { Prime } from "../../contracts/Tokens/Prime/Prime.sol";
import { IProtocolShareReserve } from "../../contracts/Tokens/Prime/Interfaces/IProtocolShareReserve.sol";

contract MockERC20 is ERC20 {
    constructor(string memory n) ERC20(n, n) {}

    function mint(address to, uint256 a) external {
        _mint(to, a);
    }
}

contract MockACM {
    mapping(address => bool) public admin;

    function setAdmin(address a) external {
        admin[a] = true;
    }

    function isAllowedToCall(address account, string calldata) external view returns (bool) {
        return admin[account];
    }
}

contract MockVault {
    address public xvsAddress;
    mapping(address => uint256) public amt;

    constructor(address x) {
        xvsAddress = x;
    }

    function set(address u, uint256 a) external {
        amt[u] = a;
    }

    function getUserInfo(address, uint256, address u) external view returns (uint256, uint256, uint256) {
        return (amt[u], 0, 0);
    }
}

contract MockOracle {
    function getPrice(address) external pure returns (uint256) {
        return 1e18;
    }

    function getUnderlyingPrice(address) external pure returns (uint256) {
        return 1e18;
    }

    function updatePrice(address) external {}

    function updateAssetPrice(address) external {}
}

contract MockVToken {
    address public underlying;
    mapping(address => uint256) public balanceOf;
    mapping(address => uint256) public borrowBalanceStored;

    constructor(address u) {
        underlying = u;
    }

    function decimals() external pure returns (uint8) {
        return 8;
    }

    function exchangeRateStored() external pure returns (uint256) {
        return 1e18;
    }

    function setSupply(address u, uint256 a) external {
        balanceOf[u] = a;
    }

    function totalBorrows() external pure returns (uint256) {
        return 0;
    }

    function borrowRatePerBlock() external pure returns (uint256) {
        return 0;
    }

    function reserveFactorMantissa() external pure returns (uint256) {
        return 0;
    }
}

contract MockComptroller {
    function markets(address) external pure returns (bool) {
        return true;
    }
}

/// PSR modelled on the documented flow: anyone may release; funds move to Prime, then Prime.updateAssetsState is called.
contract MockPSR {
    mapping(address => uint256) public unreleased;
    address public prime;
    address public comptroller;

    function setPrime(address p, address c) external {
        prime = p;
        comptroller = c;
    }

    function addIncome(address asset, uint256 a) external {
        MockERC20(asset).mint(address(this), a);
        unreleased[asset] += a;
    }

    function getUnreleasedFunds(address, IProtocolShareReserve.Schema, address, address asset)
        external
        view
        returns (uint256)
    {
        return unreleased[asset];
    }

    function releaseFunds(address, address[] memory assets) public {
        for (uint256 i; i < assets.length; i++) {
            uint256 a = unreleased[assets[i]];
            unreleased[assets[i]] = 0;
            MockERC20(assets[i]).transfer(prime, a);
            Prime(prime).updateAssetsState(comptroller, assets[i]);
        }
    }

    function getPercentageDistribution(address, IProtocolShareReserve.Schema) external pure returns (uint256) {
        return 100;
    }

    function MAX_PERCENT() external pure returns (uint256) {
        return 100;
    }
}

contract MockPLP {
    mapping(address => uint256) public tokenAmountAccrued;

    function accrueTokens(address) external {}

    function releaseFunds(address) external {}

    function getEffectiveDistributionSpeed(address) external pure returns (uint256) {
        return 0;
    }
}

contract ReviewCBase is Test {
    Prime prime;
    MockACM acm;
    MockVault vault;
    MockOracle oracle;
    MockVToken vt;
    MockERC20 xvs;
    MockERC20 usd;
    MockPSR psr;
    MockPLP plp;
    MockComptroller comp;

    address admin = address(0xA11CE);
    address u1 = address(0x1001);
    address u2 = address(0x1002);
    address u3 = address(0x1003);
    address attacker = address(0xBAD);

    function setUp() public virtual {
        vm.warp(1_700_000_000);
        xvs = new MockERC20("XVS");
        usd = new MockERC20("USD");
        acm = new MockACM();
        acm.setAdmin(admin);
        vault = new MockVault(address(xvs));
        oracle = new MockOracle();
        vt = new MockVToken(address(usd));
        psr = new MockPSR();
        plp = new MockPLP();
        comp = new MockComptroller();

        Prime impl = new Prime(address(0xEE01), address(0xEE02), 10_512_000);
        bytes memory init = abi.encodeCall(
            Prime.initialize,
            (
                address(vault),
                address(xvs),
                0,
                uint128(1),
                uint128(2),
                address(acm),
                address(psr),
                address(plp),
                address(comp),
                address(oracle),
                uint256(20)
            )
        );
        prime = Prime(address(new ERC1967Proxy(address(impl), init)));
        psr.setPrime(address(prime), address(comp));

        vm.startPrank(admin);
        prime.setLimit(100, 100);
        prime.addMarket(address(vt), 2e18, 4e18);
        prime.togglePause();
        vm.stopPrank();
    }

    function _stake(address u, uint256 a) internal {
        vault.set(u, a);
        prime.xvsUpdated(u);
    }

    function _score(address u) internal view returns (uint256 s) {
        (, s, ) = prime.interests(address(vt), u);
    }
}

contract ReviewCTest is ReviewCBase {
    /// C-01: updateScores loops forever when a listed user is already updated in the round (continue without i++).
    function test_C01_updateScoresInfiniteLoopOnAlreadyUpdatedUser() public {
        _stake(u1, 2000e18);
        _stake(u2, 2000e18);
        vm.warp(block.timestamp + 91 days);
        vm.prank(u1);
        prime.claim();
        vm.prank(u2);
        prime.claim();

        vm.prank(admin);
        prime.updateMultipliers(address(vt), 1e18, 1e18); // starts a round with 2 pending

        // attacker front-runs the keeper by updating u1 alone
        address[] memory one = new address[](1);
        one[0] = u1;
        vm.prank(attacker);
        prime.updateScores(one);

        // keeper batch [u1, u2] now burns all gas and reverts
        address[] memory batch = new address[](2);
        batch[0] = u1;
        batch[1] = u2;
        (bool ok, ) = address(prime).call{ gas: 5_000_000 }(abi.encodeCall(Prime.updateScores, (batch)));
        assertFalse(ok, "batch containing an already-updated user must not finish");
        assertEq(prime.pendingScoreUpdates(), 1, "u2 still pending");

        // the same batch without u1 succeeds with far less gas
        address[] memory two = new address[](1);
        two[0] = u2;
        (bool ok2, ) = address(prime).call{ gas: 5_000_000 }(abi.encodeCall(Prime.updateScores, (two)));
        assertTrue(ok2);
    }

    /// C-02: stakedAt is not cleared when an irrevocable token is issued; after that token is burned the user
    /// claims a revocable token with zero XVS staked and without a fresh 90-day stake.
    function test_C02_staleStakedAtAfterIrrevocableBurnAllowsClaimWithoutStake() public {
        _stake(u1, 2000e18); // stakedAt = now
        uint256 t0 = prime.stakedAt(u1);
        assertGt(t0, 0);

        address[] memory us = new address[](1);
        us[0] = u1;
        vm.prank(admin);
        prime.issue(true, us); // irrevocable; stakedAt left as is
        assertEq(prime.stakedAt(u1), t0, "stakedAt not cleared on irrevocable issue");

        // user withdraws everything; irrevocable holder keeps the token, stakedAt still untouched
        _stake(u1, 0);
        assertEq(prime.stakedAt(u1), t0);

        vm.warp(block.timestamp + 91 days);
        vm.prank(admin);
        prime.burn(u1);

        // user has 0 XVS staked, never staked again, yet claims a revocable token
        (uint256 staked, , ) = vault.getUserInfo(address(xvs), 0, u1);
        assertEq(staked, 0);
        vm.prank(u1);
        prime.claim();
        (bool exists, bool irrevocable) = prime.tokens(u1);
        assertTrue(exists, "revocable token minted with zero stake");
        assertFalse(irrevocable);
        assertEq(prime.totalRevocable(), 1);
    }

    /// C-03: a token minted after a score round started is not part of the round, yet updateScores on it
    /// decrements pendingScoreUpdates; the round closes with an original member still on the old score.
    function test_C03_midRoundMintConsumesPendingSlot_staleScoreRemains() public {
        vt.setSupply(u1, 10_000e18);
        vt.setSupply(u2, 10_000e18);
        vt.setSupply(u3, 10_000e18);
        _stake(u1, 2000e18);
        _stake(u2, 2000e18);
        _stake(u3, 2000e18);
        vm.warp(block.timestamp + 91 days);
        vm.prank(u1);
        prime.claim();
        vm.prank(u2);
        prime.claim();

        uint256 oldScoreU2 = _score(u2);

        // governance halves multipliers: round with 2 pending (u1, u2)
        vm.prank(admin);
        prime.updateMultipliers(address(vt), 1e18, 2e18);
        assertEq(prime.pendingScoreUpdates(), 2);

        // u3 joins after the round started (score already computed with new multipliers)
        vm.prank(u3);
        prime.claim();
        uint256 freshScore = _score(u3);

        address[] memory a = new address[](1);
        a[0] = u3;
        prime.updateScores(a); // consumes a slot meant for u1/u2
        a[0] = u1;
        prime.updateScores(a);
        assertEq(prime.pendingScoreUpdates(), 0);

        // u2 can no longer be updated through the round mechanism
        a[0] = u2;
        vm.expectRevert(bytes4(keccak256("NoScoreUpdatesRequired()")));
        prime.updateScores(a);

        assertEq(_score(u2), oldScoreU2, "u2 keeps score from the old multipliers");
        assertGt(_score(u2), freshScore, "u2 stale score is larger than the correct one");
        assertEq(_score(u1), freshScore);
    }

    /// C-03 (burn path): burning a token minted after the round start also decrements pendingScoreUpdates.
    function test_C03b_midRoundMintThenBurnConsumesPendingSlot() public {
        vt.setSupply(u1, 10_000e18);
        vt.setSupply(u2, 10_000e18);
        _stake(u1, 2000e18);
        _stake(u2, 2000e18);
        _stake(u3, 2000e18);
        vm.warp(block.timestamp + 91 days);
        vm.prank(u1);
        prime.claim();
        vm.prank(u2);
        prime.claim();
        uint256 oldScoreU2 = _score(u2);

        vm.prank(admin);
        prime.updateMultipliers(address(vt), 1e18, 2e18);
        assertEq(prime.pendingScoreUpdates(), 2);

        vm.prank(u3);
        prime.claim();
        _stake(u3, 0); // u3 unstakes -> revocable token burned -> pending decremented
        assertEq(prime.pendingScoreUpdates(), 1, "burn of a non-member of the round consumed a slot");

        address[] memory a = new address[](1);
        a[0] = u1;
        prime.updateScores(a);
        a[0] = u2;
        vm.expectRevert(bytes4(keccak256("NoScoreUpdatesRequired()")));
        prime.updateScores(a);
        assertEq(_score(u2), oldScoreU2);
    }

    /// Lead (seen-low, dependency): PSR release resets unreleasedPSRIncome without Prime accruing first;
    /// income that arrived after the last accrueInterest is never indexed (with a PSR that does not accrue Prime first).
    function test_lead_psrReleaseWithoutAccrueLosesIncome() public {
        vt.setSupply(u1, 10_000e18);
        _stake(u1, 2000e18);
        vm.warp(block.timestamp + 91 days);
        vm.prank(u1);
        prime.claim();

        psr.addIncome(address(usd), 1000e18);
        address[] memory assets = new address[](1);
        assets[0] = address(usd);
        vm.prank(attacker);
        psr.releaseFunds(address(comp), assets);

        uint256 pend = prime.getInterestAccrued(address(vt), u1);
        assertEq(pend, 0, "income released before accrual is lost");
        assertEq(usd.balanceOf(address(prime)), 1000e18, "funds sit in Prime unallocated");
    }
}
