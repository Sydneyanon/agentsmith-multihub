// SPDX-License-Identifier: GPL-3.0-only
pragma solidity 0.8.17;

import "../unit/utils/BaseTest.sol";

contract ReviewATest is BaseTest {
	using FixedPointMathLib for uint256;

	uint256 internal constant DEPOSIT = 1000 ether;

	function setUp() public override {
		super.setUp();
		// fund the RewardsPool bucket like the project's own tests do
		vm.startPrank(guardian);
		ggp.approve(address(vault), 4_500_000 ether);
		vault.depositToken("RewardsPool", ggp, 4_500_000 ether);
		vm.stopPrank();
	}

	function _nodeOp(string memory name, uint256 ggpStake) internal returns (address op) {
		op = getActorWithTokens(name, uint128(5 * DEPOSIT), uint128(ggpStake));
		vm.startPrank(op);
		ggp.approve(address(staking), ggpStake);
		staking.stakeGGP(ggpStake);
		vm.stopPrank();
	}

	function _create(address op, address nodeID, uint256 duration) internal {
		vm.prank(op);
		minipoolMgr.createMinipool{value: DEPOSIT}(nodeID, duration, 0.02 ether, DEPOSIT);
	}

	function _start(address nodeID) internal {
		rialto.depositggAVAX(DEPOSIT + DEPOSIT.divWadDown(dao.getTargetGGAVAXReserveRate()));
		rialto.processMinipoolStart(nodeID);
	}

	// ---------------------------------------------------------------------------------------------
	// A-01: anyone can overwrite a Withdrawable/Error minipool through createMinipool and take
	// ownership; the original owner can never withdraw their AVAX + rewards.
	// ---------------------------------------------------------------------------------------------
	function test_A01_hijackWithdrawableMinipoolLocksOwnerFunds() public {
		address victim = _nodeOp("victim", 200 ether);
		address nodeID = address(0xBEEF);
		_create(victim, nodeID, 14 days);
		_start(nodeID);
		skip(14 days);
		rialto.processMinipoolEndWithRewards(nodeID);

		MinipoolManager.Minipool memory mp = minipoolMgr.getMinipoolByNodeID(nodeID);
		assertEq(mp.status, uint256(MinipoolStatus.Withdrawable));
		uint256 owed = mp.avaxNodeOpAmt + mp.avaxNodeOpRewardAmt;
		assertGt(owed, DEPOSIT);

		// attacker: an ordinary GGP staker, front-runs the victim's withdrawal
		address attacker = _nodeOp("attacker", 200 ether);
		_create(attacker, nodeID, 14 days);

		mp = minipoolMgr.getMinipoolByNodeID(nodeID);
		assertEq(mp.owner, attacker);
		assertEq(mp.status, uint256(MinipoolStatus.Prelaunch));
		assertEq(mp.avaxNodeOpRewardAmt, 0);

		// victim can no longer withdraw
		uint256 balBefore = victim.balance;
		vm.prank(victim);
		vm.expectRevert(MinipoolManager.OnlyOwner.selector);
		minipoolMgr.withdrawMinipoolFunds(nodeID);

		// attacker cancels and recovers only their own deposit; victim's funds stay orphaned
		skip(5 seconds);
		uint256 attackerBefore = attacker.balance;
		vm.prank(attacker);
		minipoolMgr.cancelMinipool(nodeID);
		assertEq(attacker.balance - attackerBefore, DEPOSIT);

		vm.prank(victim);
		vm.expectRevert(MinipoolManager.OnlyOwner.selector);
		minipoolMgr.withdrawMinipoolFunds(nodeID);
		assertEq(victim.balance, balBefore);
		// victim's AVAX (principal + rewards) remains in the vault with no claimant
		assertEq(vault.balanceOf("MinipoolManager"), owed);
		// and victim's AVAX stake is never released
		assertEq(staking.getAVAXStake(victim), DEPOSIT);
	}

	// ---------------------------------------------------------------------------------------------
	// A-02: slashing reverts when the computed slash exceeds the node op's GGP stake, so
	// recordStakingEnd(…, 0) cannot complete; the only remaining exit (recordStakingError)
	// returns funds without any slash.
	// ---------------------------------------------------------------------------------------------
	function test_A02_slashExceedingStakeRevertsRecordStakingEnd() public {
		// 10% collateral (the protocol minimum), 1-year validation
		address op = _nodeOp("op", 100 ether);
		address nodeID = address(0xA02);
		_create(op, nodeID, 365 days);
		_start(nodeID);
		skip(365 days);
		// GGP price drops 10%
		rialto.setGGPPriceInAVAX(0.9 ether, block.timestamp);

		uint256 slash = minipoolMgr.calculateGGPSlashAmt(minipoolMgr.getExpectedAVAXRewardsAmt(365 days, DEPOSIT));
		assertGt(slash, staking.getGGPStake(op));

		vm.prank(address(rialto));
		vm.expectRevert(); // arithmetic underflow in Staking.decreaseGGPStake
		minipoolMgr.recordStakingEnd{value: 2 * DEPOSIT}(nodeID, block.timestamp, 0);

		// The fallback that returns liquid-staker funds skips the slash entirely
		vm.prank(address(rialto));
		minipoolMgr.recordStakingError{value: 2 * DEPOSIT}(nodeID, bytes32("x"));
		assertEq(staking.getGGPStake(op), 100 ether);
	}

	// ---------------------------------------------------------------------------------------------
	// A-03: the slash is computed from the owner-requested `duration`, not from the period actually
	// validated (endTime - startTime).
	// ---------------------------------------------------------------------------------------------
	function test_A03_slashUsesRequestedDurationNotActualPeriod() public {
		address op = _nodeOp("op", 300 ether);
		address nodeID = address(0xA03);
		_create(op, nodeID, 365 days);
		_start(nodeID);
		// Rialto ends the 14-day cycle with no rewards
		skip(14 days);
		rialto.processMinipoolEndWithoutRewards(nodeID);

		MinipoolManager.Minipool memory mp = minipoolMgr.getMinipoolByNodeID(nodeID);
		uint256 actualPeriod = mp.endTime - mp.startTime;
		uint256 slashForActual = minipoolMgr.calculateGGPSlashAmt(minipoolMgr.getExpectedAVAXRewardsAmt(actualPeriod, DEPOSIT));
		assertEq(mp.ggpSlashAmt, minipoolMgr.calculateGGPSlashAmt(minipoolMgr.getExpectedAVAXRewardsAmt(365 days, DEPOSIT)));
		assertGt(mp.ggpSlashAmt, slashForActual * 20); // ~26x over-slash
	}

	function test_A03b_tinyDurationEscapesSlash() public {
		address op = _nodeOp("op", 300 ether);
		address nodeID = address(0xA3B);
		_create(op, nodeID, 1); // 1 second requested
		_start(nodeID);
		skip(14 days);
		rialto.processMinipoolEndWithoutRewards(nodeID);
		MinipoolManager.Minipool memory mp = minipoolMgr.getMinipoolByNodeID(nodeID);
		uint256 slashForActual = minipoolMgr.calculateGGPSlashAmt(minipoolMgr.getExpectedAVAXRewardsAmt(mp.endTime - mp.startTime, DEPOSIT));
		assertLt(mp.ggpSlashAmt * 1000, slashForActual);
	}

	// ---------------------------------------------------------------------------------------------
	// A-04: recordStakingError does not decrease the staker's minipoolCount. After withdrawal the
	// staker has no minipool but count stays 1, so the rewards-start time is never reset.
	// ---------------------------------------------------------------------------------------------
	function test_A04_recordStakingErrorLeavesMinipoolCount() public {
		address op = _nodeOp("op", 200 ether);
		address nodeID = address(0xA04);
		_create(op, nodeID, 14 days);
		rialto.depositggAVAX(DEPOSIT + DEPOSIT.divWadDown(dao.getTargetGGAVAXReserveRate()));
		vm.prank(address(rialto));
		minipoolMgr.claimAndInitiateStaking(nodeID);
		vm.prank(address(rialto));
		minipoolMgr.recordStakingError{value: 2 * DEPOSIT}(nodeID, bytes32("err"));

		vm.prank(op);
		minipoolMgr.withdrawMinipoolFunds(nodeID);
		assertEq(staking.getAVAXAssigned(op), 0);
		assertEq(staking.getAVAXStake(op), 0);
		assertEq(staking.getMinipoolCount(op), 1); // should be 0

		// control: a normally ended pool resets the count
		address op2 = _nodeOp("op2", 200 ether);
		address nodeID2 = address(0xA042);
		_create(op2, nodeID2, 14 days);
		_start(nodeID2);
		skip(14 days);
		rialto.processMinipoolEndWithRewards(nodeID2);
		vm.prank(op2);
		minipoolMgr.withdrawMinipoolFunds(nodeID2);
		assertEq(staking.getMinipoolCount(op2), 0);

		// rewards cycle: op2's start time is reset, op's is not
		skip(28 days);
		rialto.processGGPRewards();
		assertEq(staking.getRewardsStartTime(op2), 0);
		assertGt(staking.getRewardsStartTime(op), 0);
		assertTrue(nopClaim.isEligible(op));
	}

	// ---------------------------------------------------------------------------------------------
	// A-05: inflate() advances InflationIntervalStartTime by the full elapsed seconds, not by
	// intervals * intervalSeconds, discarding the partial interval: GGP rewards are under-minted.
	// ---------------------------------------------------------------------------------------------
	function test_A05_inflationDropsPartialInterval() public {
		uint256 start = rewardsPool.getInflationIntervalStartTime();
		// 28 days + 23 hours
		skip(28 days + 23 hours);
		rewardsPool.startRewardsCycle();
		// 28 intervals minted but 28.96 days consumed
		assertEq(rewardsPool.getInflationIntervalStartTime(), start + 28 days + 23 hours);
		// next cycle after another 28 days + 23 hours: again only 28 intervals
		skip(28 days + 23 hours);
		assertEq(rewardsPool.getInflationIntervalsElapsed(), 28);
		rewardsPool.startRewardsCycle();
		// 57 full days elapsed, only 56 intervals of inflation were released
		uint256 totalElapsed = block.timestamp - start;
		assertEq(totalElapsed / 1 days, 57);
		uint256 rate = dao.getInflationIntervalRate();
		uint256 s56 = 18_000_000 ether;
		for (uint256 i = 0; i < 56; i++) s56 = s56.mulWadDown(rate);
		uint256 s57 = s56.mulWadDown(rate);
		assertEq(dao.getTotalGGPCirculatingSupply(), s56);
		assertLt(dao.getTotalGGPCirculatingSupply(), s57);
	}

	// ---------------------------------------------------------------------------------------------
	// Seen-low probes
	// ---------------------------------------------------------------------------------------------
	function test_S01_receiveWithdrawalAVAXOpenToAnyone() public {
		address rando = getActor("rando");
		vm.deal(rando, 1 ether);
		vm.prank(rando);
		minipoolMgr.receiveWithdrawalAVAX{value: 1 ether}();
		assertEq(address(minipoolMgr).balance, 1 ether); // stuck: no sweep
	}

	function test_S02_disabledMultisigStillControlsMinipool() public {
		address op = _nodeOp("op", 200 ether);
		address nodeID = address(0x502);
		_create(op, nodeID, 14 days);
		vm.prank(guardian);
		multisigMgr.disableMultisig(address(rialto));
		rialto.depositggAVAX(DEPOSIT + DEPOSIT.divWadDown(dao.getTargetGGAVAXReserveRate()));
		vm.prank(address(rialto));
		minipoolMgr.claimAndInitiateStaking(nodeID); // succeeds although disabled
	}

	function test_S03_allMultisigsDisabledBlocksRewardsCycle() public {
		vm.prank(guardian);
		multisigMgr.disableMultisig(address(rialto));
		skip(28 days);
		vm.expectRevert(); // division by zero
		rewardsPool.startRewardsCycle();
	}

	function test_S04_slashedGGPLandsInProtocolDAOBucket() public {
		address op = _nodeOp("op", 300 ether);
		address nodeID = address(0x504);
		_create(op, nodeID, 14 days);
		_start(nodeID);
		skip(14 days);
		rialto.processMinipoolEndWithoutRewards(nodeID);
		MinipoolManager.Minipool memory mp = minipoolMgr.getMinipoolByNodeID(nodeID);
		assertGt(mp.ggpSlashAmt, 0);
		assertEq(vault.balanceOfToken("ProtocolDAO", ggp), mp.ggpSlashAmt);
	}

	function test_S05_upgradeExistingContractSameNameUnregistersNew() public {
		address newMM = address(0x5055);
		vm.prank(guardian);
		dao.upgradeExistingContract(newMM, "MultisigManager", address(multisigMgr));
		assertEq(store.getAddress(keccak256(abi.encodePacked("contract.address", "MultisigManager"))), address(0));
	}

	function test_A03c_zeroDurationMakesZeroRewardEndRevert() public {
		address op = _nodeOp("op", 300 ether);
		address nodeID = address(0xA3C);
		_create(op, nodeID, 0);
		_start(nodeID);
		skip(14 days);
		vm.prank(address(rialto));
		vm.expectRevert(Vault.InvalidAmount.selector); // transferToken(…, 0)
		minipoolMgr.recordStakingEnd{value: 2 * DEPOSIT}(nodeID, block.timestamp, 0);
	}

	function test_S06_recreateFromErrorDoubleCountsMinipool() public {
		address op = _nodeOp("op", 400 ether);
		address nodeID = address(0x506);
		_create(op, nodeID, 14 days);
		rialto.depositggAVAX(3 * (DEPOSIT + DEPOSIT.divWadDown(dao.getTargetGGAVAXReserveRate())));
		vm.prank(address(rialto));
		minipoolMgr.claimAndInitiateStaking(nodeID);
		vm.prank(address(rialto));
		minipoolMgr.recordStakingError{value: 2 * DEPOSIT}(nodeID, bytes32("err"));
		vm.prank(address(rialto));
		minipoolMgr.recreateMinipool(nodeID);
		assertEq(staking.getMinipoolCount(op), 2); // one minipool
	}

	// ---------------------------------------------------------------------------------------------
	// A-06: the cancel moratorium is measured from the staker's rewardsStartTime, not from the
	// minipool's creation; a staker with an older minipool can create and cancel immediately.
	// ---------------------------------------------------------------------------------------------
	function test_A06_cancelMoratoriumBypass() public {
		// use the production moratorium of 5 days
		vm.prank(guardian);
		store.setUint(keccak256("ProtocolDAO.MinipoolCancelMoratoriumSeconds"), 5 days);

		address op = _nodeOp("op", 400 ether);
		_create(op, address(0xA061), 14 days);
		skip(10 days);
		// new minipool, cancelled in the same block it was created
		address nodeID = address(0xA062);
		_create(op, nodeID, 14 days);
		uint256 before = op.balance;
		vm.prank(op);
		minipoolMgr.cancelMinipool(nodeID);
		assertEq(op.balance - before, DEPOSIT);
	}
}
