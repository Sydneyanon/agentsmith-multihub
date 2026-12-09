// SPDX-License-Identifier: BUSL-1.1
pragma solidity ^0.8.28;

import { TestDeployer } from "../../deploy/TestDeployer.sol";
import { MockERC4626 } from "../../mocks/MockERC4626.sol";
import { IMinter } from "../../../contracts/interfaces/IMinter.sol";
import { Vault } from "../../../contracts/vault/Vault.sol";
import { Minter } from "../../../contracts/vault/Minter.sol";
import { FractionalReserve } from "../../../contracts/vault/FractionalReserve.sol";
import { console } from "forge-std/console.sol";
import { stdError } from "forge-std/StdError.sol";

contract A_VaultTest is TestDeployer {
    address admin = makeAddr("testAdmin");
    address user = makeAddr("user");

    function useMockBackingNetwork() internal pure override returns (bool) {
        return true;
    }

    function setUp() public {
        _deployCapTestEnvironment();
        _grantAccess(Minter.setFeeData.selector, address(cUSD), admin);
        _grantAccess(Vault.pauseAsset.selector, address(cUSD), admin);
        _grantAccess(FractionalReserve.setFractionalReserveVault.selector, address(cUSD), admin);
        _grantAccess(FractionalReserve.investAll.selector, address(cUSD), admin);
        _grantAccess(FractionalReserve.setReserve.selector, address(cUSD), admin);
        // balanced vault: 10k of each asset
        _initTestUserMintCapToken(usdVault, user, 10_000e18); // 10k of each asset; user gets 10k cUSD
        address r2 = makeAddr("random_user_2");
        uint256 rb = cUSD.balanceOf(r2);
        vm.prank(r2);
        cUSD.transfer(user, rb);
    }

    function _setSlopes() internal {
        vm.prank(admin);
        cUSD.setFeeData(
            address(usdc),
            IMinter.FeeData({
                minMintFee: 0.005e27,
                slope0: 0.05e27,
                slope1: 0.5e27,
                mintKinkRatio: 0.85e27,
                burnKinkRatio: 0.15e27,
                optimalRatio: 0.33e27
            })
        );
    }

    function _mint(address who, uint256 amt) internal returns (uint256 out) {
        vm.startPrank(who);
        usdc.mint(who, amt);
        usdc.approve(address(cUSD), amt);
        out = cUSD.mint(address(usdc), amt, 0, who, block.timestamp);
        vm.stopPrank();
    }

    // A-S09: fee is charged at the post-mint ratio for the whole amount; splitting a mint into
    // chunks pays less fee than one mint of the same size.
    function test_A09_mintFee_splitPaysLess() public {
        _setSlopes();
        address w = makeAddr("whale");
        uint256 snap = vm.snapshotState();
        uint256 single = _mint(w, 40_000e6);
        vm.revertToState(snap);
        uint256 split;
        for (uint256 i; i < 40; i++) {
            split += _mint(w, 1_000e6);
        }
        console.log("cUSD out single vs 40 chunks:", single, split);
        assertGt(split, single);
        console.log("fee saved (bps of amount):", (split - single) * 10000 / 40_000e18);
    }

    // A-S10: burning exactly the whole cap supply sets newRatio = 1e27 => zero burn fee
    function test_A10_lastBurner_zeroFee() public {
        _setSlopes();
        // gather the full supply into `user` (insurance fund holds the mint fees)
        address ins = env.users.insurance_fund;
        uint256 insBal = cUSD.balanceOf(ins);
        vm.prank(ins);
        cUSD.transfer(user, insBal);
        uint256 supply = cUSD.totalSupply();
        assertEq(cUSD.balanceOf(user), supply);
        // burning slightly less than supply into usdc (draining usdc below burnKink) pays a fee
        (, uint256 feeAlmost) = cUSD.getBurnAmount(address(usdc), 9_000e18);
        (, uint256 feeAll) = cUSD.getBurnAmount(address(usdc), supply);
        console.log("burn fee 9k cUSD vs whole supply:", feeAlmost, feeAll);
        assertGt(feeAlmost, 0);
        assertEq(feeAll, 0);
    }

    // A-S11: an asset paused in the vault can still be burned/redeemed out
    function test_A11_pausedAsset_burnStillWorks() public {
        vm.prank(admin);
        cUSD.pauseAsset(address(usdc));
        // mint is blocked
        usdc.mint(user, 1e6);
        vm.startPrank(user);
        usdc.approve(address(cUSD), 1e6);
        vm.expectRevert();
        cUSD.mint(address(usdc), 1e6, 0, user, block.timestamp);
        // burn into the paused asset works
        uint256 out = cUSD.burn(address(usdc), 1000e18, 0, user, block.timestamp);
        vm.stopPrank();
        assertGt(out, 0);
    }

    // A-S12: FractionalReserveLogic.divest(asset, amount) redeems all shares when shares > balance and then
    // does `loaned -= redeemedAssets`; if the strategy has yield, redeemedAssets > loaned => underflow,
    // so a large burn reverts until someone calls realizeInterest.
    function test_A12_divestAll_underflowWithYield() public {
        MockERC4626 yv = new MockERC4626(address(usdc), 0, "yv", "yv");
        vm.startPrank(admin);
        cUSD.setFractionalReserveVault(address(usdc), address(yv));
        cUSD.setReserve(address(usdc), 1_000e6);
        cUSD.investAll(address(usdc));
        vm.stopPrank();
        assertEq(cUSD.loaned(address(usdc)), 9_000e6);
        // strategy earns 100 USDC
        usdc.mint(address(yv), 100e6);
        // user burns 9_500 cUSD for usdc (available 10_000 in accounting)
        vm.startPrank(user);
        vm.expectRevert(stdError.arithmeticError);
        cUSD.burn(address(usdc), 9_500e18, 0, user, block.timestamp);
        vm.stopPrank();
        // after someone realizes interest, the same burn goes through
        cUSD.realizeInterest(address(usdc));
        vm.prank(user);
        uint256 out = cUSD.burn(address(usdc), 9_500e18, 0, user, block.timestamp);
        assertGt(out, 0);
    }

    // A-S26: redeem is all-or-nothing across assets: if one asset is fully lent out, redeem reverts
    // for everyone (burn of the other assets still works).
    function test_A26_redeemRevertsIfOneAssetBorrowed() public {
        address agent = env.testUsers.agents[0];
        vm.prank(agent);
        lender.borrow(address(usdc), type(uint256).max, agent);
        uint256[] memory mins = new uint256[](3);
        vm.prank(user);
        vm.expectRevert();
        cUSD.redeem(1000e18, mins, user, block.timestamp);
    }
}
