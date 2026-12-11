// SPDX-License-Identifier: GPL-3.0-only
pragma solidity 0.8.17;

import "../unit/utils/BaseTest.sol";
import {BaseAbstract} from "../../contracts/contract/BaseAbstract.sol";
import {Vault} from "../../contracts/contract/Vault.sol";


contract RevOwner {
	bool public blockEth;

	function setBlock(bool b) external {
		blockEth = b;
	}

	function exec(address target, uint256 value, bytes calldata data) external returns (bytes memory) {
		(bool ok, bytes memory ret) = target.call{value: value}(data);
		if (!ok) {
			assembly {
				revert(add(ret, 32), mload(ret))
			}
		}
		return ret;
	}

	receive() external payable {
		require(!blockEth, "blocked");
	}
}

contract TriageTest is BaseTest {
	using FixedPointMathLib for uint256;
	uint256 private constant TOTAL_INITIAL_SUPPLY = 22500000 ether;

	function setUp() public override {
		super.setUp();
		vm.startPrank(guardian);
		ggp.approve(address(vault), TOTAL_INITIAL_SUPPLY);
		vault.depositToken("ProtocolDAO", ggp, TOTAL_INITIAL_SUPPLY.mulWadDown(.48 ether));
		vault.depositToken("RewardsPool", ggp, TOTAL_INITIAL_SUPPLY.mulWadDown(.20 ether));
		vm.stopPrank();
	}

	function nodeOp(string memory name, uint256 ggpStake) internal returns (address op) {
		op = getActorWithTokens(name, MAX_AMT, MAX_AMT);
		vm.startPrank(op);
		ggp.approve(address(staking), MAX_AMT);
		staking.stakeGGP(ggpStake);
		vm.stopPrank();
	}

	function startedPool(address op, uint256 amt, uint256 duration) internal returns (address nodeID) {
		vm.startPrank(op);
		MinipoolManager.Minipool memory mp = createAndStartMinipool(amt, amt, duration);
		vm.stopPrank();
		nodeID = mp.nodeID;
	}

	function errorPool(address nodeID) internal {
		MinipoolManager.Minipool memory mp = minipoolMgr.getMinipoolByNodeID(nodeID);
		vm.prank(address(rialto));
		minipoolMgr.recordStakingError{value: mp.avaxNodeOpAmt + mp.avaxLiquidStakerAmt}(nodeID, "ERR");
	}

	// ---------------------------------------------------------------- M1: no enabled multisig -> div by zero
	function test_M1_noEnabledMultisigBlocksRewardsCycle() public {
		vm.startPrank(guardian);
		ocyticus.pauseEverything();
		ocyticus.resumeEverything();
		vm.stopPrank();
		skip(dao.getRewardsCycleSeconds());
		assertTrue(rewardsPool.canStartRewardsCycle());
		// rewards for node operators and DAO cannot be distributed: division by zero
		vm.expectRevert(abi.encodeWithSignature("Panic(uint256)", 0x12));
		rewardsPool.startRewardsCycle();
		assertEq(rewardsPool.getRewardsCycleCount(), 0);
		// only a guardian re-enable restores it
		vm.prank(guardian);
		multisigMgr.enableMultisig(address(rialto));
		rewardsPool.startRewardsCycle();
		assertEq(rewardsPool.getRewardsCycleCount(), 1);
	}

	// ---------------------------------------------------------------- M2: multisig remainder dust
	function test_M2_multisigRemainderDust() public {
		vm.startPrank(guardian);
		multisigMgr.registerMultisig(address(0xAA1));
		multisigMgr.enableMultisig(address(0xAA1));
		multisigMgr.registerMultisig(address(0xAA2));
		multisigMgr.enableMultisig(address(0xAA2));
		vm.stopPrank();
		uint256 before = vault.balanceOfToken("RewardsPool", ggp);
		skip(dao.getRewardsCycleSeconds());
		rewardsPool.startRewardsCycle();
		uint256 allot = rewardsPool.getClaimingContractDistribution("ClaimMultisig");
		uint256 paid = ggp.balanceOf(address(rialto)) + ggp.balanceOf(address(0xAA1)) + ggp.balanceOf(address(0xAA2));
		uint256 rem = allot - paid;
		emit log_named_uint("remainder", rem);
		assertLt(rem, 3);
		uint256 others = rewardsPool.getClaimingContractDistribution("ClaimNodeOp") + rewardsPool.getClaimingContractDistribution("ClaimProtocolDAO");
		// remainder stays in the RewardsPool reserve bucket
		assertEq(vault.balanceOfToken("RewardsPool", ggp), before - paid - others);
	}

	// ---------------------------------------------------------------- M3: ClaimNodeOp leftovers
	function test_M3_nopLeftoverIsDust() public {
		address a = nodeOp("a", 150 ether);
		address b = nodeOp("b", 177 ether);
		startedPool(a, 1000 ether, 2 weeks);
		startedPool(b, 1000 ether, 2 weeks);
		skip(dao.getRewardsCycleSeconds());
		rialto.processGGPRewards();
		uint256 total = nopClaim.getRewardsCycleTotal();
		uint256 distributed = staking.getGGPRewards(a) + staking.getGGPRewards(b);
		emit log_named_uint("leftover", total - distributed);
		assertLe(distributed, total);
		assertLt(total - distributed, 1e6);
	}

	function test_M3b_totalEligibleTooSmallOverAllocates() public {
		address a = nodeOp("a", 150 ether);
		address b = nodeOp("b", 150 ether);
		startedPool(a, 1000 ether, 2 weeks);
		startedPool(b, 1000 ether, 2 weeks);
		skip(dao.getRewardsCycleSeconds());
		rewardsPool.startRewardsCycle();
		uint256 total = nopClaim.getRewardsCycleTotal();
		uint256 eff = staking.getEffectiveGGPStaked(a);
		// trusted multisig passes only one staker's stake as the total (wrong input)
		vm.startPrank(address(rialto));
		nopClaim.calculateAndDistributeRewards(a, eff);
		nopClaim.calculateAndDistributeRewards(b, eff);
		vm.stopPrank();
		assertEq(staking.getGGPRewards(a) + staking.getGGPRewards(b), 2 * total);
	}

	// ---------------------------------------------------------------- M4: oracle staleness
	function test_M4_staleOracleUsed() public {
		address a = nodeOp("a", 100 ether);
		skip(365 days);
		(uint256 p, uint256 ts) = oracle.getGGPPriceInAVAX();
		assertEq(p, 1 ether);
		assertEq(ts, 1);
		vm.prank(a);
		createMinipool(1000 ether, 1000 ether, 2 weeks);
		assertEq(staking.getCollateralizationRatio(a), 0.1 ether);
	}

	// ---------------------------------------------------------------- M5/M6: pause
	function test_M5_restakeIgnoresPause() public {
		address a = nodeOp("a", 100 ether);
		vm.startPrank(guardian);
		vault.depositToken("ClaimNodeOp", ggp, 10 ether);
		vm.stopPrank();
		vm.prank(address(nopClaim));
		staking.increaseGGPRewards(a, 10 ether);
		vm.prank(guardian);
		ocyticus.pauseEverything();
		vm.prank(a);
		vm.expectRevert(BaseAbstract.ContractPaused.selector);
		staking.stakeGGP(1 ether);
		vm.prank(a);
		nopClaim.claimAndRestake(0);
		assertEq(staking.getGGPStake(a), 110 ether);
	}

	function test_M6_withdrawGGPBlockedWhilePaused() public {
		address a = nodeOp("a", 100 ether);
		vm.prank(guardian);
		ocyticus.pauseEverything();
		vm.prank(a);
		vm.expectRevert(BaseAbstract.ContractPaused.selector);
		staking.withdrawGGP(1 ether);
		vm.prank(guardian);
		ocyticus.resumeEverything();
		vm.prank(a);
		staking.withdrawGGP(1 ether);
		assertEq(staking.getGGPStake(a), 99 ether);
	}

	// ---------------------------------------------------------------- M7: hijack leaves victim avaxStaked inflated
	function test_M7_hijackLeavesVictimAvaxStaked() public {
		address victim = nodeOp("victim", 100 ether);
		address attacker = nodeOp("attacker", 100 ether);
		address nodeID = startedPool(victim, 1000 ether, 2 weeks);
		skip(2 weeks);
		rialto.processMinipoolEndWithRewards(nodeID);
		vm.prank(attacker);
		minipoolMgr.createMinipool{value: 1000 ether}(nodeID, 2 weeks, 0.02 ether, 1000 ether);
		assertEq(staking.getAVAXStake(victim), 1000 ether);
		vm.prank(victim);
		vm.expectRevert(MinipoolManager.OnlyOwner.selector);
		minipoolMgr.withdrawMinipoolFunds(nodeID);
		// victim's other accounting unaffected: no assignment, no count, can still withdraw GGP
		assertEq(staking.getAVAXAssigned(victim), 0);
		assertEq(staking.getMinipoolCount(victim), 0);
		vm.prank(victim);
		staking.withdrawGGP(100 ether);
	}

	// ---------------------------------------------------------------- M8: minipoolCount never decremented on Error
	function test_M8_errorPathKeepsMinipoolCountAndBypassesEligibility() public {
		address a = nodeOp("a", 150 ether); // error path
		address b = nodeOp("b", 150 ether); // normal path (control)
		address na = startedPool(a, 1000 ether, 2 weeks);
		address nb = startedPool(b, 1000 ether, 2 weeks);
		skip(2 weeks);
		errorPool(na);
		rialto.processMinipoolEndWithRewards(nb);
		vm.prank(a);
		minipoolMgr.withdrawMinipoolFunds(na);
		vm.prank(b);
		minipoolMgr.withdrawMinipoolFunds(nb);
		// a has no live minipool but count stays 1
		assertEq(staking.getMinipoolCount(a), 1);
		assertEq(staking.getMinipoolCount(b), 0);

		skip(dao.getRewardsCycleSeconds() - 2 weeks);
		rialto.processGGPRewards(); // cycle 1
		assertEq(staking.getRewardsStartTime(b), 0);
		assertGt(staking.getRewardsStartTime(a), 0); // never reset

		// both start a new minipool 20 days into the next cycle
		skip(20 days);
		startedPool(a, 1000 ether, 2 weeks);
		startedPool(b, 1000 ether, 2 weeks);
		uint256 ra = staking.getGGPRewards(a);
		uint256 rb = staking.getGGPRewards(b);
		skip(8 days);
		assertTrue(nopClaim.isEligible(a)); // only 8 days in, < 14-day minimum
		assertFalse(nopClaim.isEligible(b));
		rialto.processGGPRewards(); // cycle 2
		uint256 gainA = staking.getGGPRewards(a) - ra;
		uint256 gainB = staking.getGGPRewards(b) - rb;
		emit log_named_uint("gainA", gainA);
		assertGt(gainA, 0);
		assertEq(gainB, 0);
		// a took the whole node-op allotment for this cycle
		assertEq(gainA, nopClaim.getRewardsCycleTotal());
	}

	function test_M8b_recreateFromErrorDoubleCountsForever() public {
		address a = nodeOp("a", 150 ether);
		address na = startedPool(a, 1000 ether, 2 weeks);
		errorPool(na);
		vm.prank(address(rialto));
		minipoolMgr.recreateMinipool(na);
		assertEq(staking.getMinipoolCount(a), 2); // one minipool
		rialto.depositggAVAX(2000 ether);
		rialto.processMinipoolStart(na);
		skip(2 weeks);
		rialto.processMinipoolEndWithRewards(na);
		vm.prank(a);
		minipoolMgr.withdrawMinipoolFunds(na);
		// no minipool left, count stuck at 1, so the rewards start time is never reset
		assertEq(staking.getMinipoolCount(a), 1);
		assertEq(staking.getAVAXAssigned(a), 0);
		skip(dao.getRewardsCycleSeconds());
		rialto.processGGPRewards();
		assertGt(staking.getRewardsStartTime(a), 0);
	}

	// ---------------------------------------------------------------- M9: error keeps high water
	function test_M9_errorKeepsHighWaterSameAsEnded() public {
		address a = nodeOp("a", 150 ether);
		address b = nodeOp("b", 150 ether);
		address na = startedPool(a, 1000 ether, 2 weeks);
		address nb = startedPool(b, 1000 ether, 2 weeks);
		skip(2 weeks);
		errorPool(na);
		rialto.processMinipoolEndWithRewards(nb);
		assertEq(staking.getAVAXAssignedHighWater(a), staking.getAVAXAssignedHighWater(b));
		skip(dao.getRewardsCycleSeconds() - 2 weeks);
		rialto.processGGPRewards();
		// errored (after staking) earns exactly what an ended minipool earns
		assertEq(staking.getGGPRewards(a), staking.getGGPRewards(b));
	}

	// ---------------------------------------------------------------- M10: duration / delegationFee not validated
	function test_M10_unvalidatedDurationEscapesSlash() public {
		address a = nodeOp("a", 100 ether);
		// absurd delegationFee accepted, stored, and never used in value maths
		vm.prank(a);
		minipoolMgr.createMinipool{value: 1000 ether}(address(0xDEAD1), 2 weeks, 50 ether, 1000 ether);
		assertEq(minipoolMgr.getMinipoolByNodeID(address(0xDEAD1)).delegationFee, 50 ether);
	}

	function test_M10b_durationZeroMakesFailedValidationUnslashable() public {
		address a = nodeOp("a", 100 ether);
		address b = nodeOp("b", 100 ether);
		address na = startedPool(a, 1000 ether, 0);
		address nb = startedPool(b, 1000 ether, 2 weeks);
		skip(2 weeks);
		// control: failed validation with 2-week duration is slashed
		rialto.processMinipoolEndWithoutRewards(nb);
		assertLt(staking.getGGPStake(b), 100 ether);
		// duration 0: the failed-validation path reverts (Vault rejects a 0 slash)
		vm.expectRevert(Vault.InvalidAmount.selector);
		rialto.processMinipoolEndWithoutRewards(na);
		// only way out is recordStakingError, which refunds without slashing
		errorPool(na);
		vm.prank(a);
		minipoolMgr.withdrawMinipoolFunds(na);
		assertEq(staking.getGGPStake(a), 100 ether);
	}

	function test_M10c_tinyDurationTinySlash() public {
		address a = nodeOp("a", 100 ether);
		address na = startedPool(a, 1000 ether, 1);
		skip(2 weeks);
		rialto.processMinipoolEndWithoutRewards(na);
		uint256 slashed = 100 ether - staking.getGGPStake(a);
		emit log_named_uint("slashed (1s duration)", slashed);
		assertLt(slashed, 0.00001 ether);
		assertGt(minipoolMgr.calculateGGPSlashAmt(minipoolMgr.getExpectedAVAXRewardsAmt(2 weeks, 1000 ether)), 3 ether);
	}

	// ---------------------------------------------------------------- M11: upgradeExistingContract same name
	function test_M11_upgradeSameNameUnregistersNew() public {
		Staking newStaking = new Staking(store, ggp);
		vm.prank(guardian);
		dao.upgradeExistingContract(address(newStaking), "Staking", address(staking));
		assertEq(store.getAddress(keccak256(abi.encodePacked("contract.address", "Staking"))), address(0));
		assertTrue(store.getBool(keccak256(abi.encodePacked("contract.exists", address(newStaking)))));
		address a = getActorWithTokens("a", MAX_AMT, MAX_AMT);
		vm.prank(a);
		vm.expectRevert(BaseAbstract.ContractNotFound.selector);
		minipoolMgr.createMinipool{value: 1000 ether}(address(0xBEEF), 2 weeks, 0, 1000 ether);
	}

	// ---------------------------------------------------------------- M12: vault buckets isolated
	function test_M12_vaultBucketsIsolated() public {
		address evil = address(0xE11);
		vm.prank(guardian);
		dao.registerContract(evil, "Evil");
		vm.startPrank(evil);
		vm.expectRevert(Vault.InsufficientContractBalance.selector);
		vault.withdrawToken(evil, ggp, 1 ether);
		vm.expectRevert(Vault.InsufficientContractBalance.selector);
		vault.transferToken("Evil", ggp, 1 ether);
		vm.stopPrank();
	}

	// ---------------------------------------------------------------- M13: disabled multisig keeps control
	function test_M13_disabledMultisigStillWithdrawsLiquidity() public {
		address a = nodeOp("a", 100 ether);
		vm.prank(a);
		MinipoolManager.Minipool memory mp = createMinipool(1000 ether, 1000 ether, 2 weeks);
		rialto.depositggAVAX(2000 ether);
		vm.prank(guardian);
		multisigMgr.disableMultisig(address(rialto));
		// disabled multisig is rejected by onlyMultisig elsewhere
		vm.prank(address(rialto));
		vm.expectRevert(BaseAbstract.MustBeMultisig.selector);
		oracle.setGGPPriceInAVAX(1 ether, block.timestamp);
		// but still pulls liquid staker + node op AVAX for its minipool
		uint256 bal = address(rialto).balance;
		vm.prank(address(rialto));
		minipoolMgr.claimAndInitiateStaking(mp.nodeID);
		assertEq(address(rialto).balance - bal, 2000 ether);
	}

	// ---------------------------------------------------------------- M14: no reassign
	function test_M14_noReassignButOwnerCanExit() public {
		address a = nodeOp("a", 100 ether);
		vm.prank(a);
		MinipoolManager.Minipool memory mp = createMinipool(1000 ether, 1000 ether, 2 weeks);
		address ms2 = address(0xAB2);
		vm.startPrank(guardian);
		multisigMgr.disableMultisig(address(rialto));
		multisigMgr.registerMultisig(ms2);
		multisigMgr.enableMultisig(ms2);
		vm.stopPrank();
		vm.prank(ms2);
		vm.expectRevert(MinipoolManager.InvalidMultisigAddress.selector);
		minipoolMgr.cancelMinipoolByMultisig(mp.nodeID, "x");
		skip(5);
		uint256 bal = a.balance;
		vm.prank(a);
		minipoolMgr.cancelMinipool(mp.nodeID);
		assertEq(a.balance - bal, 1000 ether);
	}

	// ---------------------------------------------------------------- M15/M16: rewards cycle timing / inflation
	function test_M15_cycleStartDrifts() public {
		skip(30 days);
		rewardsPool.startRewardsCycle();
		assertEq(rewardsPool.getRewardsCycleStartTime(), block.timestamp);
		// inflation still counts every full day elapsed (30 intervals)
		uint256 s = 18_000_000 ether;
		for (uint256 i = 0; i < 30; i++) s = s.mulWadDown(dao.getInflationIntervalRate());
		assertEq(dao.getTotalGGPCirculatingSupply(), s);
	}

	function test_M16_partialInflationIntervalLost() public {
		uint256 t0 = block.timestamp;
		skip(28 days + 12 hours);
		rewardsPool.startRewardsCycle();
		skip(28 days + 12 hours);
		rewardsPool.startRewardsCycle();
		assertEq(block.timestamp - t0, 57 days);
		// all elapsed time consumed
		assertEq(rewardsPool.getInflationIntervalStartTime(), block.timestamp);
		uint256 rate = dao.getInflationIntervalRate();
		uint256 s56 = 18_000_000 ether;
		for (uint256 i = 0; i < 56; i++) s56 = s56.mulWadDown(rate);
		uint256 s57 = s56.mulWadDown(rate);
		assertEq(dao.getTotalGGPCirculatingSupply(), s56);
		emit log_named_uint("GGP inflation lost (wei)", s57 - s56);
		assertGt(s57 - s56, 2000 ether);
	}

	// ---------------------------------------------------------------- M17: past startTime
	function test_M17_pastStartTimeAccepted() public {
		address a = nodeOp("a", 100 ether);
		vm.prank(a);
		MinipoolManager.Minipool memory mp = createMinipool(1000 ether, 1000 ether, 2 weeks);
		rialto.depositggAVAX(2000 ether);
		skip(10 days);
		vm.startPrank(address(rialto));
		minipoolMgr.claimAndInitiateStaking(mp.nodeID);
		minipoolMgr.recordStakingStart(mp.nodeID, bytes32("tx"), 1);
		vm.stopPrank();
		assertEq(minipoolMgr.getMinipoolByNodeID(mp.nodeID).startTime, 1);
	}

	// ---------------------------------------------------------------- M18/M26: registered contracts write storage
	function test_M18_registeredContractWritesAnyKey() public {
		address c = address(0xC0FFEE);
		vm.prank(address(0xBAD));
		vm.expectRevert(Storage.InvalidOrOutdatedContract.selector);
		store.setUint(keccak256("x"), 1);
		vm.prank(guardian);
		dao.registerContract(c, "C");
		vm.prank(c);
		store.setUint(keccak256("ProtocolDAO.MinCollateralizationRatio"), 0);
		assertEq(dao.getMinCollateralizationRatio(), 0);
	}

	function test_M26_setRewardsStartTimeOnlyRegistered() public {
		address a = nodeOp("a", 100 ether);
		vm.prank(address(0xBAD));
		vm.expectRevert(BaseAbstract.InvalidOrOutdatedContract.selector);
		staking.setRewardsStartTime(a, 1);
		vm.prank(address(nopClaim));
		staking.setRewardsStartTime(a, 1);
		assertEq(staking.getRewardsStartTime(a), 1);
	}

	// ---------------------------------------------------------------- M19: multisig cancel during pause
	function test_M19_multisigCancelWhilePaused() public {
		address a = nodeOp("a", 100 ether);
		vm.prank(a);
		MinipoolManager.Minipool memory mp = createMinipool(1000 ether, 1000 ether, 2 weeks);
		vm.prank(guardian);
		ocyticus.pauseEverything();
		uint256 bal = a.balance;
		vm.prank(address(rialto));
		minipoolMgr.cancelMinipoolByMultisig(mp.nodeID, "x");
		assertEq(a.balance - bal, 1000 ether);
	}

	// ---------------------------------------------------------------- M20: receiveWithdrawalAVAX donation
	function test_M20_receiveWithdrawalAVAXDonationOnly() public {
		address d = address(0xD0);
		vm.deal(d, 1 ether);
		uint256 vb = vault.balanceOf("MinipoolManager");
		vm.prank(d);
		minipoolMgr.receiveWithdrawalAVAX{value: 1 ether}();
		assertEq(address(minipoolMgr).balance, 1 ether);
		assertEq(vault.balanceOf("MinipoolManager"), vb);
	}

	// ---------------------------------------------------------------- M21: slashed GGP to ProtocolDAO bucket
	function test_M21_slashLandsInProtocolDAOTreasuryBucket() public {
		address a = nodeOp("a", 100 ether);
		address na = startedPool(a, 1000 ether, 2 weeks);
		uint256 before = vault.balanceOfToken("ProtocolDAO", ggp);
		skip(2 weeks);
		rialto.processMinipoolEndWithoutRewards(na);
		uint256 slashed = 100 ether - staking.getGGPStake(a);
		assertGt(slashed, 0);
		assertEq(vault.balanceOfToken("ProtocolDAO", ggp), before + slashed);
		// the same bucket already holds the protocol treasury allocation
		assertGt(before, 0);
	}

	// ---------------------------------------------------------------- M22: recreate exceeds max assignment
	function test_M22_recreateExceedsMaxAssignment() public {
		address a = nodeOp("a", 2000 ether);
		address na = startedPool(a, 10_000 ether, 2 weeks);
		skip(2 weeks);
		rialto.processMinipoolEndWithRewards(na);
		vm.prank(address(rialto));
		minipoolMgr.recreateMinipool(na);
		uint256 liq = minipoolMgr.getMinipoolByNodeID(na).avaxLiquidStakerAmt;
		emit log_named_uint("over max by", liq - dao.getMinipoolMaxAVAXAssignment());
		assertGt(liq, dao.getMinipoolMaxAVAXAssignment());
	}

	// ---------------------------------------------------------------- M23: odd wei
	function test_M23_oddWeiToNodeOp() public {
		address a = nodeOp("a", 100 ether);
		address na = startedPool(a, 1000 ether, 2 weeks);
		skip(2 weeks);
		MinipoolManager.Minipool memory mp = minipoolMgr.getMinipoolByNodeID(na);
		uint256 total = mp.avaxNodeOpAmt + mp.avaxLiquidStakerAmt;
		vm.prank(address(rialto));
		minipoolMgr.recordStakingEnd{value: total + 3}(na, block.timestamp, 3);
		mp = minipoolMgr.getMinipoolByNodeID(na);
		assertEq(mp.avaxNodeOpRewardAmt, 2);
		assertEq(mp.avaxLiquidStakerRewardAmt, 1);
	}

	// ---------------------------------------------------------------- M24: reverting owner self-grief
	function test_M24_revertingOwnerOnlyBlocksItself() public {
		RevOwner o = new RevOwner();
		vm.deal(address(o), 2000 ether);
		dealGGP(address(o), 100 ether);
		o.exec(address(ggp), 0, abi.encodeWithSelector(ggp.approve.selector, address(staking), 100 ether));
		o.exec(address(staking), 0, abi.encodeWithSelector(staking.stakeGGP.selector, 100 ether));
		o.exec(address(minipoolMgr), 1000 ether, abi.encodeWithSelector(minipoolMgr.createMinipool.selector, address(0x0F1), 2 weeks, 0, 1000 ether));
		address b = nodeOp("b", 100 ether);
		vm.prank(b);
		MinipoolManager.Minipool memory mpb = createMinipool(1000 ether, 1000 ether, 2 weeks);
		skip(5);
		o.setBlock(true);
		vm.expectRevert();
		o.exec(address(minipoolMgr), 0, abi.encodeWithSelector(minipoolMgr.cancelMinipool.selector, address(0x0F1)));
		vm.prank(b);
		minipoolMgr.cancelMinipool(mpb.nodeID);
		o.setBlock(false);
		o.exec(address(minipoolMgr), 0, abi.encodeWithSelector(minipoolMgr.cancelMinipool.selector, address(0x0F1)));
		assertEq(address(o).balance, 2000 ether);
	}

	// ---------------------------------------------------------------- M25: first enabled multisig always chosen
	function test_M25_firstEnabledMultisigAlwaysChosen() public {
		vm.startPrank(guardian);
		multisigMgr.registerMultisig(address(0xAA1));
		multisigMgr.enableMultisig(address(0xAA1));
		vm.stopPrank();
		address a = nodeOp("a", 1000 ether);
		vm.startPrank(a);
		MinipoolManager.Minipool memory m1 = createMinipool(1000 ether, 1000 ether, 2 weeks);
		MinipoolManager.Minipool memory m2 = createMinipool(1000 ether, 1000 ether, 2 weeks);
		vm.stopPrank();
		assertEq(m1.multisigAddr, address(rialto));
		assertEq(m2.multisigAddr, address(rialto));
	}
}
