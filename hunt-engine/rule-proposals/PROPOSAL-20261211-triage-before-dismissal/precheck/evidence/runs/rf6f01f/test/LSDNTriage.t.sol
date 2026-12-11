// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.13;

import { TestUtils, MockLiquidStakingManager, MockAccountManager } from "../utils/TestUtils.sol";
import { MockSavETHVault } from "../../contracts/testing/liquid-staking/MockSavETHVault.sol";
import { MockStakingFundsVault } from "../../contracts/testing/liquid-staking/MockStakingFundsVault.sol";
import { MockGiantSavETHVaultPool } from "../../contracts/testing/liquid-staking/MockGiantSavETHVaultPool.sol";
import { GiantMevAndFeesPool } from "../../contracts/liquid-staking/GiantMevAndFeesPool.sol";
import { StakingFundsVault } from "../../contracts/liquid-staking/StakingFundsVault.sol";
import { LPToken } from "../../contracts/liquid-staking/LPToken.sol";
import { MockERC20 } from "../../contracts/testing/MockERC20.sol";
import { IERC20 } from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

contract ContractRunner {
    MockLiquidStakingManager m;
    bytes key;
    bool entered;
    constructor(MockLiquidStakingManager _m) { m = _m; }
    function register(bytes[] memory keys, address rep) external payable {
        m.registerBLSPublicKeys{value: msg.value}(keys, keys, rep);
    }
    function attack(bytes memory _key) external {
        key = _key;
        m.withdrawETHForKnot(address(this), _key);
    }
    receive() external payable {
        if (!entered) {
            entered = true;
            m.withdrawETHForKnot(address(this), key);
        }
    }
}

contract FakeSavVault {
    function isDETHReadyForWithdrawal(address) external pure returns (bool) { return true; }
    function burnLPTokens(LPToken[] calldata, uint256[] calldata) external {}
}

contract LSDNTriageTest is TestUtils {
    function setUp() public {
        vm.startPrank(accountFive);
        factory = createMockLSDNFactory();
        vm.stopPrank();
        manager = deployDefaultLiquidStakingNetwork(factory, admin);
        savETHVault = MockSavETHVault(address(manager.savETHVault()));
        sfv = manager.stakingFundsVault();
    }

    StakingFundsVault sfv;

    function _reward(uint256 amt) internal {
        vm.deal(address(this), amt);
        (bool ok,) = manager.syndicate().call{value: amt}("");
        require(ok);
    }

    function _mintedKnot(address runner, bytes memory key, address mevUser) internal {
        registerSingleBLSPubKey(runner, key, accountFour);
        vm.deal(accountThree, accountThree.balance + 24 ether);
        depositIntoDefaultSavETHVault(accountThree, key, 24 ether);
        vm.deal(mevUser, mevUser.balance + 4 ether);
        depositIntoDefaultStakingFundsVault(mevUser, key, 4 ether);
        stakeAndMintDerivativesSingleKey(key);
    }

    function _keysOf(bytes memory k) internal pure returns (bytes[][] memory r) {
        r = new bytes[][](1);
        r[0] = new bytes[](1);
        r[0][0] = k;
    }

    function _amts(uint256 a) internal pure returns (uint256[][] memory r) {
        r = new uint256[][](1);
        r[0] = new uint256[](1);
        r[0][0] = a;
    }

    function _lps(LPToken t) internal pure returns (LPToken[][] memory r) {
        r = new LPToken[][](1);
        r[0] = new LPToken[](1);
        r[0][0] = t;
    }

    // r1be2bc-s01 / r845033-s05 / rf6f01f-s02 / rbe5b44-s03
    function test_previewAccumulatedETHIgnoresAllButLastVault() public {
        GiantMevAndFeesPool giant = new GiantMevAndFeesPool(factory);
        MockLiquidStakingManager mA = manager;
        MockLiquidStakingManager mB = deployNewLiquidStakingNetwork(factory, admin, false, "LSDNB");

        vm.deal(accountTwo, 8 ether);
        vm.prank(accountTwo);
        giant.depositETH{value: 8 ether}(8 ether);

        // network A, key one funded by giant pool
        registerSingleBLSPubKey(accountOne, blsPubKeyOne, accountFour);
        vm.deal(accountThree, 48 ether);
        depositIntoDefaultSavETHVault(accountThree, blsPubKeyOne, 24 ether);
        giant.batchDepositETHForStaking(getAddressArrayFromValues(address(mA.stakingFundsVault())), getUint256ArrayFromValues(4 ether), _keysOf(blsPubKeyOne), _amts(4 ether));
        stakeAndMintDerivativesSingleKey(blsPubKeyOne);

        // network B, key two funded by giant pool
        manager = mB;
        savETHVault = MockSavETHVault(address(mB.savETHVault()));
        registerSingleBLSPubKey(accountOne, blsPubKeyTwo, accountFour);
        depositIntoDefaultSavETHVault(accountThree, blsPubKeyTwo, 24 ether);
        giant.batchDepositETHForStaking(getAddressArrayFromValues(address(mB.stakingFundsVault())), getUint256ArrayFromValues(4 ether), _keysOf(blsPubKeyTwo), _amts(4 ether));
        stakeAndMintDerivativesSingleKey(blsPubKeyTwo);

        vm.deal(address(this), 2 ether);
        (bool ok,) = mA.syndicate().call{value: 1 ether}(""); require(ok);
        (ok,) = mB.syndicate().call{value: 1 ether}(""); require(ok);
        vm.warp(block.timestamp + 31 minutes);

        address[] memory vaults = new address[](2);
        vaults[0] = address(mA.stakingFundsVault());
        vaults[1] = address(mB.stakingFundsVault());
        LPToken[][] memory lps = new LPToken[][](2);
        lps[0] = new LPToken[](1); lps[0][0] = mA.stakingFundsVault().lpTokenForKnot(blsPubKeyOne);
        lps[1] = new LPToken[](1); lps[1][0] = mB.stakingFundsVault().lpTokenForKnot(blsPubKeyTwo);

        uint256 previewBoth = giant.previewAccumulatedETH(accountTwo, vaults, lps);

        bytes[][] memory keys = new bytes[][](2);
        keys[0] = getBytesArrayFromBytes(blsPubKeyOne);
        keys[1] = getBytesArrayFromBytes(blsPubKeyTwo);
        uint256 before = accountTwo.balance;
        vm.prank(accountTwo);
        giant.claimRewards(accountTwo, vaults, keys);
        uint256 got = accountTwo.balance - before;

        emit log_named_uint("preview", previewBoth);
        emit log_named_uint("claimed", got);
        assertApproxEqAbs(got, 1 ether, 10);
        assertApproxEqAbs(previewBoth, 0.5 ether, 10); // only the last vault counted
    }

    // rf6f01f-s08: sender's claimed is not reset after a transfer out
    function test_afterTransferFromNotReset() public {
        _mintedKnot(accountOne, blsPubKeyOne, accountTwo);
        LPToken lp = sfv.lpTokenForKnot(blsPubKeyOne);
        _reward(2 ether); // 1 ether free floating to vault
        vm.warp(block.timestamp + 31 minutes);

        uint256 b0 = accountTwo.balance;
        vm.prank(accountTwo);
        lp.transfer(accountFive, 2 ether);
        assertApproxEqAbs(accountTwo.balance - b0, 1 ether, 10); // paid up to the transfer

        _reward(1.2 ether); // 0.6 ether to vault -> 0.15 per LP
        vm.warp(block.timestamp + 31 minutes);
        vm.prank(accountTwo);
        vm.expectRevert();
        sfv.claimRewards(accountTwo, getBytesArrayFromBytes(blsPubKeyOne));

        _reward(2 ether); // 1 ether to vault -> 0.25 per LP
        vm.warp(block.timestamp + 31 minutes);
        uint256 b1 = accountTwo.balance;
        vm.prank(accountTwo);
        sfv.claimRewards(accountTwo, getBytesArrayFromBytes(blsPubKeyOne));
        uint256 got = accountTwo.balance - b1;
        // entitled: 2 LP * (0.15 + 0.25) = 0.8 ether; receives 0.3 ether
        assertApproxEqAbs(got, 0.3 ether, 10);
    }

    // r845033-s03 / rbe5b44-s06
    function test_claimRewardsFirstKeyDeregisteredOnlyStale() public {
        // fund both keys before any mint (a deposit after a mint is booked as reward: separate bug)
        registerSingleBLSPubKey(accountOne, blsPubKeyOne, accountFour);
        registerSingleBLSPubKey(accountOne, blsPubKeyTwo, accountFour);
        vm.deal(accountThree, 48 ether);
        depositIntoDefaultSavETHVault(accountThree, blsPubKeyOne, 24 ether);
        depositIntoDefaultSavETHVault(accountThree, blsPubKeyTwo, 24 ether);
        vm.deal(accountTwo, 8 ether);
        depositIntoDefaultStakingFundsVault(accountTwo, blsPubKeyOne, 4 ether);
        depositIntoDefaultStakingFundsVault(accountTwo, blsPubKeyTwo, 4 ether);
        stakeAndMintDerivativesSingleKey(blsPubKeyOne);
        stakeAndMintDerivativesSingleKey(blsPubKeyTwo);
        _reward(2 ether); // accrue before de-registration so the snapshot is non-zero (avoids the separate zero-snapshot bug)
        vm.prank(address(factory));
        manager.deRegisterKnotFromSyndicate(getBytesArrayFromBytes(blsPubKeyOne));
        _reward(2 ether);
        vm.warp(block.timestamp + 31 minutes);

        uint256 b0 = accountTwo.balance;
        vm.prank(accountTwo);
        sfv.claimRewards(accountTwo, getBytesArrayFromBytes(blsPubKeyOne, blsPubKeyTwo));
        assertEq(accountTwo.balance - b0, 0); // stale: nothing pulled

        vm.prank(accountTwo);
        sfv.claimRewards(accountTwo, getBytesArrayFromBytes(blsPubKeyTwo, blsPubKeyOne));
        assertApproxEqAbs(accountTwo.balance - b0, 2 ether, 10); // full free-floating share of 4 ether, nothing lost
    }

    // rf6f01f-s01 / rbe5b44-s01
    function test_withdrawETHForKnotReentrancyOwnFundsOnly() public {
        ContractRunner runner = new ContractRunner(manager);
        vm.deal(address(runner), 0);
        vm.deal(address(this), 8 ether);
        runner.register{value: 8 ether}(getBytesArrayFromBytes(blsPubKeyOne, blsPubKeyTwo), accountFour);
        MockAccountManager(factory.accountMan()).setLifecycleStatus(blsPubKeyOne, 1);
        MockAccountManager(factory.accountMan()).setLifecycleStatus(blsPubKeyTwo, 1);

        vm.deal(accountThree, 24 ether);
        depositIntoDefaultSavETHVault(accountThree, blsPubKeyTwo, 24 ether);
        vm.deal(accountTwo, 4 ether);
        depositIntoDefaultStakingFundsVault(accountTwo, blsPubKeyTwo, 4 ether);

        runner.attack(blsPubKeyOne);
        assertEq(address(runner).balance, 8 ether); // both deposits, both its own
        assertEq(manager.isBLSPublicKeyBanned(blsPubKeyTwo), false);
        address wallet = manager.smartWalletOfKnot(blsPubKeyTwo);
        assertEq(wallet.balance, 0);

        vm.expectRevert();
        stakeSingleBlsPubKey(blsPubKeyTwo);

        // third-party LPs get everything back
        vm.warp(block.timestamp + 31 minutes);
        vm.prank(accountThree);
        savETHVault.burnLPTokensByBLS(getBytesArrayFromBytes(blsPubKeyTwo), getUint256ArrayFromValues(24 ether));
        vm.prank(accountTwo);
        sfv.burnLPTokensForETHByBLS(getBytesArrayFromBytes(blsPubKeyTwo), getUint256ArrayFromValues(4 ether));
        assertEq(accountThree.balance, 24 ether);
        assertEq(accountTwo.balance, 4 ether);
    }

    // r845033-s13
    function test_representativeIgnoredWhileStaked() public {
        registerSingleBLSPubKey(accountOne, blsPubKeyOne, accountFour);
        vm.deal(accountThree, 24 ether);
        depositIntoDefaultSavETHVault(accountThree, blsPubKeyOne, 24 ether);
        vm.deal(accountTwo, 4 ether);
        depositIntoDefaultStakingFundsVault(accountTwo, blsPubKeyOne, 4 ether);
        stakeSingleBlsPubKey(blsPubKeyOne);
        address wallet = manager.smartWalletOfNodeRunner(accountOne);
        assertEq(manager.smartWalletRepresentative(wallet), address(0));

        vm.deal(accountOne, 4 ether);
        vm.prank(accountOne);
        manager.registerBLSPublicKeys{value: 4 ether}(getBytesArrayFromBytes(blsPubKeyTwo), getBytesArrayFromBytes(blsPubKeyTwo), accountFive);
        assertEq(manager.smartWalletRepresentative(wallet), address(0));

        MockAccountManager(factory.accountMan()).setLifecycleStatus(blsPubKeyOne, 2);
        mintDerivativesSingleBlsPubKey(blsPubKeyOne);
        assertEq(manager.smartWalletRepresentative(wallet), accountFour); // the dormant one; accountFive never stored
    }

    // r845033-s09 / rbe5b44-s09
    function test_rotateNodeRunnerBeforeBan() public {
        registerSingleBLSPubKey(accountOne, blsPubKeyOne, accountFour);
        address wallet = manager.smartWalletOfNodeRunner(accountOne);
        vm.prank(accountOne);
        manager.rotateNodeRunnerOfSmartWallet(accountOne, accountThree, false);

        vm.prank(address(factory));
        vm.expectRevert(bytes("Wallet does not exist"));
        manager.rotateNodeRunnerOfSmartWallet(accountOne, accountFive, true);
        assertEq(manager.bannedNodeRunners(accountOne), false);

        // DAO can still take the wallet away and ban the current holder
        vm.prank(address(factory));
        manager.rotateNodeRunnerOfSmartWallet(accountThree, accountFive, true);
        assertEq(manager.bannedNodeRunners(accountThree), true);
        assertEq(manager.nodeRunnerOfSmartWallet(wallet), accountFive);
        assertEq(manager.smartWalletRepresentative(wallet), accountFour); // representative unchanged
    }

    // r845033-s10
    function test_commissionAppliedAtClaimTime() public {
        _mintedKnot(accountOne, blsPubKeyOne, accountTwo);
        _reward(2 ether); // 1 ether to the collateralized owner (smart wallet)
        vm.startPrank(address(factory));
        manager.updateDAOAddress(admin);
        vm.stopPrank();
        // MODULO is a non-constant storage variable never set in the clone: it reads 0
        assertEq(manager.MODULO(), 0);
        vm.prank(admin);
        vm.expectRevert(bytes("Invalid commission"));
        manager.updateDAORevenueCommission(5_000_000);

        // commission stays 0: the node runner receives the full accrued amount
        uint256 b = accountOne.balance;
        vm.prank(accountOne);
        manager.claimRewardsAsNodeRunner(accountOne, getBytesArrayFromBytes(blsPubKeyOne));
        assertApproxEqAbs(accountOne.balance - b, 1 ether, 10);
        assertEq(admin.balance, 0);
    }

    // rbe5b44-s02
    function test_dustBelowMinRecoverable() public {
        registerSingleBLSPubKey(accountOne, blsPubKeyOne, accountFour);
        vm.deal(accountTwo, 0.0025 ether);
        depositIntoDefaultSavETHVault(accountTwo, blsPubKeyOne, 0.0015 ether);
        LPToken lp = savETHVault.lpTokenForKnot(blsPubKeyOne);
        vm.warp(block.timestamp + 31 minutes);
        vm.startPrank(accountTwo);
        savETHVault.burnLPToken(lp, 0.001 ether);
        vm.expectRevert(bytes("Amount cannot be zero"));
        savETHVault.burnLPToken(lp, 0.0005 ether);
        vm.stopPrank();
        // top up and burn together
        depositIntoDefaultSavETHVault(accountTwo, blsPubKeyOne, 0.001 ether);
        vm.warp(block.timestamp + 31 minutes);
        vm.prank(accountTwo);
        savETHVault.burnLPToken(lp, 0.0015 ether);
        assertEq(accountTwo.balance, 0.0025 ether);
    }

    // r1be2bc-s05 / rf6f01f-s05 / rbe5b44-s08
    function test_permissionlessGiantRoutingRecoverable() public {
        MockGiantSavETHVaultPool giant = new MockGiantSavETHVaultPool(factory, savETHVault.dETHToken());
        vm.deal(accountTwo, 24 ether);
        vm.prank(accountTwo);
        giant.depositETH{value: 24 ether}(24 ether);

        // outsider with no giant LP registers its own key and routes all idle ETH there
        registerSingleBLSPubKey(accountFive, blsPubKeyTwo, accountFour);
        vm.prank(accountFive);
        giant.batchDepositETHForStaking(getAddressArrayFromValues(address(savETHVault)), getUint256ArrayFromValues(24 ether), _keysOf(blsPubKeyTwo), _amts(24 ether));
        vm.prank(accountFive);
        manager.withdrawETHForKnot(accountFive, blsPubKeyTwo); // key will never stake

        vm.prank(accountTwo);
        vm.expectRevert();
        giant.withdrawETH(24 ether);

        LPToken lp = savETHVault.lpTokenForKnot(blsPubKeyTwo);
        vm.warp(block.timestamp + 1 days + 1);
        LPToken[] memory t = new LPToken[](1); t[0] = lp;
        vm.prank(accountTwo);
        giant.withdrawLPTokens(t, getUint256ArrayFromValues(24 ether));
        vm.warp(block.timestamp + 31 minutes);
        vm.prank(accountTwo);
        savETHVault.burnLPToken(lp, 24 ether);
        assertEq(accountTwo.balance, 24 ether);
    }

    // rbe5b44-s07
    function test_rotateIntoBannedKeyRecoverable() public {
        registerSingleBLSPubKey(accountOne, blsPubKeyOne, accountFour);
        registerSingleBLSPubKey(accountFive, blsPubKeyTwo, accountFour);
        vm.deal(accountTwo, 1 ether);
        depositIntoDefaultSavETHVault(accountTwo, blsPubKeyOne, 1 ether);
        vm.deal(accountThree, 0.001 ether);
        depositIntoDefaultSavETHVault(accountThree, blsPubKeyTwo, 0.001 ether);
        vm.prank(accountFive);
        manager.withdrawETHForKnot(accountFive, blsPubKeyTwo);
        assertTrue(manager.isBLSPublicKeyBanned(blsPubKeyTwo));

        LPToken lp1 = savETHVault.lpTokenForKnot(blsPubKeyOne);
        LPToken lp2 = savETHVault.lpTokenForKnot(blsPubKeyTwo);
        vm.warp(block.timestamp + 31 minutes);
        vm.prank(accountTwo);
        savETHVault.rotateLPTokens(lp1, lp2, 1 ether);
        vm.warp(block.timestamp + 31 minutes);
        vm.prank(accountTwo);
        savETHVault.burnLPToken(lp2, 1 ether);
        assertEq(accountTwo.balance, 1 ether);
    }

    // r1be2bc-s06 / r1be2bc-d02 / rf6f01f-s06
    function test_fakeVaultWithdrawDETHNoGain() public {
        MockGiantSavETHVaultPool giant = new MockGiantSavETHVaultPool(factory, savETHVault.dETHToken());
        registerSingleBLSPubKey(accountOne, blsPubKeyOne, accountFour);
        vm.deal(accountTwo, 24 ether);
        vm.prank(accountTwo);
        giant.depositETH{value: 24 ether}(24 ether);
        giant.batchDepositETHForStaking(getAddressArrayFromValues(address(savETHVault)), getUint256ArrayFromValues(24 ether), _keysOf(blsPubKeyOne), _amts(24 ether));
        LPToken lp = savETHVault.lpTokenForKnot(blsPubKeyOne);
        IERC20 dETH = savETHVault.dETHToken();

        FakeSavVault fake = new FakeSavVault();
        vm.warp(block.timestamp + 1 days + 1);
        vm.prank(accountTwo);
        giant.withdrawDETH(getAddressArrayFromValues(address(fake)), _lps(lp), _amts(24 ether));
        assertEq(dETH.balanceOf(accountTwo), 0);           // caller gets nothing
        assertEq(giant.lpTokenETH().balanceOf(accountTwo), 0); // and burnt its own giant LP
        assertEq(lp.balanceOf(address(giant)), 24 ether);  // pool LP untouched
    }

    // r845033-d01 / rbe5b44-s16 (savETH giant): arbitrary token only costs the caller
    function test_withdrawLPTokensArbitraryTokenOwnLoss() public {
        MockGiantSavETHVaultPool giant = new MockGiantSavETHVaultPool(factory, savETHVault.dETHToken());
        vm.deal(accountTwo, 1 ether);
        vm.prank(accountTwo);
        giant.depositETH{value: 1 ether}(1 ether);
        MockERC20 junk = new MockERC20("J", "J", address(giant));
        vm.warp(block.timestamp + 1 days + 1);
        LPToken[] memory t = new LPToken[](1); t[0] = LPToken(address(junk));
        vm.prank(accountTwo);
        giant.withdrawLPTokens(t, getUint256ArrayFromValues(1 ether));
        assertEq(giant.lpTokenETH().balanceOf(accountTwo), 0);
        assertEq(junk.balanceOf(accountTwo), 1 ether);
        assertEq(address(giant).balance, 1 ether); // ETH stays, nobody else lost anything
    }

    // r1be2bc-s08 / rbe5b44-d03 / r845033-d01 (MEV giant): withdrawLPTokens always reverts, so _onWithdraw has no effect
    function test_giantMevWithdrawLPTokensAlwaysReverts() public {
        GiantMevAndFeesPool giant = new GiantMevAndFeesPool(factory);
        registerSingleBLSPubKey(accountOne, blsPubKeyOne, accountFour);
        vm.deal(accountTwo, 4 ether);
        vm.prank(accountTwo);
        giant.depositETH{value: 4 ether}(4 ether);
        giant.batchDepositETHForStaking(getAddressArrayFromValues(address(sfv)), getUint256ArrayFromValues(4 ether), _keysOf(blsPubKeyOne), _amts(4 ether));
        LPToken lp = sfv.lpTokenForKnot(blsPubKeyOne);
        vm.warp(block.timestamp + 1 days + 1);
        LPToken[] memory t = new LPToken[](1); t[0] = lp;
        vm.prank(accountTwo);
        vm.expectRevert(bytes("Zero address"));
        giant.withdrawLPTokens(t, getUint256ArrayFromValues(4 ether));
    }

    // rbe5b44-d02
    function test_zeroTransferPaysVictim() public {
        _mintedKnot(accountOne, blsPubKeyOne, accountTwo);
        LPToken lp = sfv.lpTokenForKnot(blsPubKeyOne);
        _reward(2 ether);
        vm.warp(block.timestamp + 31 minutes);
        uint256 b = accountTwo.balance;
        vm.prank(accountFive);
        lp.transfer(accountTwo, 0);
        assertApproxEqAbs(accountTwo.balance - b, 1 ether, 10); // victim paid in the hook
        vm.prank(accountTwo);
        vm.expectRevert(bytes("Last transfer too recent"));
        sfv.claimRewards(accountTwo, getBytesArrayFromBytes(blsPubKeyOne));
    }

    // rbe5b44-s10
    function test_derivativesMintedSharesMatchSupply() public {
        _mintedKnot(accountOne, blsPubKeyOne, accountTwo);
        LPToken lp = sfv.lpTokenForKnot(blsPubKeyOne);
        assertEq(sfv.totalShares(), lp.totalSupply());
        vm.warp(block.timestamp + 31 minutes);
        vm.prank(accountTwo);
        vm.expectRevert(bytes("Cannot burn LP tokens"));
        sfv.burnLPForETH(lp, 1 ether);
        vm.deal(accountThree, 1 ether);
        vm.prank(accountThree);
        vm.expectRevert();
        sfv.depositETHForStaking{value: 1 ether}(blsPubKeyOne, 1 ether);
    }
}
