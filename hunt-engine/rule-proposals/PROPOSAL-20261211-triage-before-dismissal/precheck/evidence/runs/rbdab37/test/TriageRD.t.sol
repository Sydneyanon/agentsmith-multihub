// SPDX-License-Identifier: MIT
pragma solidity 0.8.11;

import './TBase.sol';
import 'hardhat/console.sol';
import {RewardDistributor} from '../../contracts/rewards/RewardDistributor.sol';
import {GolomToken} from '../../contracts/governance/GolomToken.sol';
import {VoteEscrow} from '../../contracts/vote-escrow/VoteEscrowDelegation.sol';
import {WETH} from '../../contracts/test/WETH.sol';
import {GolomTrader} from '../../contracts/core/GolomTrader.sol';

contract TriageRD is TBase {
    uint256 constant S = 1659211200; // RewardDistributor.startTime
    address constant ALICE = address(0xA11CE);
    address constant BOB = address(0xB0B);
    address constant EXCH = address(0xE1C4);

    GolomToken gol;
    RewardDistributor rd;
    WETH weth;
    GolomTrader gt;

    function setUp() public {
        vm.warp(S - 30 days);
        vm.roll(1000);
        weth = new WETH();
        gt = new GolomTrader(address(this));
        gol = new GolomToken(address(this));
        rd = new RewardDistributor(address(weth), address(gt), address(gol), address(this));
        gt.setDistributor(address(rd)); // first set is instant
        gol.setMinter(address(rd));
        gol.executeSetMinter(); // first set is instant
        gol.mintGenesisReward(address(rd));
        gol.mintAirdrop(address(this)); // supply for test users
    }

    function fee(address who, uint256 f) internal {
        vm.prank(address(gt));
        rd.addFee([who, EXCH], f);
        vm.deal(address(rd), address(rd).balance + f); // the trader sends the fee as ETH
    }

    // move time and block together (12 s blocks), as on mainnet
    function go(uint256 t) internal {
        vm.warp(t);
        vm.roll(t / 12);
    }

    function one(uint256 a) internal pure returns (uint256[] memory r) {
        r = new uint256[](1);
        r[0] = a;
    }

    function setVe(address v) internal {
        // addVoteEscrow can never set ve (first call copies pendingVoteEscrow == 0); simulate the fix.
        vm.store(address(rd), bytes32(uint256(8)), bytes32(uint256(uint160(v))));
        eqA(address(rd.ve()), v, 've not set');
    }

    function lockFor(VoteEscrow ve, address who, uint256 amt, uint256 dur) internal returns (uint256 id) {
        gol.transfer(who, amt);
        vm.startPrank(who);
        gol.approve(address(ve), amt);
        id = ve.create_lock(amt, dur);
        vm.stopPrank();
    }

    // ---------- views / claims dividing by epochTotalFee ----------

    // rc0d97a-s03, r2c9c4d-s11, rbdab37-s01, r8ad3f3-s02
    function test_views_revert_when_epoch0_has_no_fee() public {
        vm.warp(S + 20);
        fee(ALICE, 1e15); // first trade after startTime: epoch 0 -> 1, fee lands in epoch 1
        vm.warp(S + 1 days + 1);
        fee(BOB, 1e15); // epoch 1 -> 2
        eq(rd.epoch(), 2, 'epoch');
        eq(rd.epochTotalFee(0), 0, 'epoch 0 fee');
        // the claim with an explicit list works
        uint256 before = gol.balanceOf(ALICE);
        rd.traderClaim(ALICE, one(1));
        ok(gol.balanceOf(ALICE) - before > 0, 'claim paid');
        // but the documented "unclaimed rewards" views revert for every address, forever
        vm.expectRevert(PANIC_DIV0);
        rd.traderRewards(BOB);
        vm.expectRevert(PANIC_DIV0);
        rd.exchangeRewards(EXCH);
        // still reverting many epochs later
        vm.warp(S + 5 days);
        fee(BOB, 1e15);
        vm.expectRevert(PANIC_DIV0);
        rd.traderRewards(BOB);
    }

    // r2c9c4d-s12, rbdab37-s02
    function test_zero_fee_epoch_claim_reverts_nobody_owed() public {
        vm.warp(S + 20);
        fee(ALICE, 0); // dust trade (< 200 wei) opens epoch 1 with fee 0
        vm.warp(S + 1 days + 1);
        fee(ALICE, 1e15); // epoch 2
        eq(rd.epochTotalFee(1), 0, 'fee');
        ok(rd.rewardTrader(1) > 0, 'minted');
        eq(rd.feesTrader(ALICE, 1), 0, 'nobody holds a share of epoch 1');
        vm.expectRevert(PANIC_DIV0);
        rd.traderClaim(ALICE, one(1));
        // omitting the empty epoch works
        vm.warp(S + 2 days + 1);
        fee(BOB, 1e15); // epoch 3
        rd.traderClaim(ALICE, one(2));
        ok(gol.balanceOf(ALICE) > 0, 'other epochs claimable');
    }

    // rc0d97a-s04, rbdab37-s11, r8ad3f3-s05
    function test_addFee_reverts_with_zero_gol_supply() public {
        GolomToken g2 = new GolomToken(address(this));
        RewardDistributor r2 = new RewardDistributor(address(weth), address(gt), address(g2), address(this));
        g2.setMinter(address(r2));
        g2.executeSetMinter();
        vm.warp(S + 20);
        vm.prank(address(gt));
        vm.expectRevert(PANIC_DIV0);
        r2.addFee([ALICE, EXCH], 1e15);
        // after the launch mint (owner step) it works
        g2.mintGenesisReward(address(r2));
        vm.prank(address(gt));
        r2.addFee([ALICE, EXCH], 1e15);
        eq(r2.epoch(), 1, 'epoch');
    }

    // rc0d97a-s05, r2c9c4d-s22
    function test_epoch_catch_up_after_days_without_trades() public {
        vm.warp(S + 3 days + 1);
        uint256 s0 = gol.totalSupply();
        fee(ALICE, 1);
        eq(rd.epoch(), 1, 'one epoch per trade');
        fee(ALICE, 1);
        fee(ALICE, 1);
        fee(ALICE, 1);
        eq(rd.epoch(), 4, 'caught up in one block');
        fee(ALICE, 1);
        eq(rd.epoch(), 4, 'stops at day index');
        eq(gol.totalSupply() - s0, 4 * 600000e18, 'no emission lost');
    }

    // rbdab37-s03
    function test_rounding_dust_per_epoch() public {
        VoteEscrow ve = new VoteEscrow(address(gol));
        setVe(address(ve));
        vm.warp(S + 10);
        lockFor(ve, ALICE, 1234567891234567891, 52 weeks);
        vm.warp(S + 20);
        uint256 balBefore = gol.balanceOf(address(rd));
        fee(ALICE, 1e15);
        uint256 minted = gol.balanceOf(address(rd)) - balBefore;
        uint256 parts = rd.rewardStaker(1) + rd.rewardTrader(1) + rd.rewardExchange(1);
        console.log('minted', minted, 'allocated', parts);
        ok(minted - parts <= 1, 'dust at most 1 wei');
    }

    // r2c9c4d-s16 (rc0d97a-s16 same mechanism)
    function test_staker_reward_sized_by_gol_held_in_ve() public {
        VoteEscrow ve = new VoteEscrow(address(gol));
        setVe(address(ve));
        vm.warp(S - 3 weeks);
        lockFor(ve, ALICE, 1_000_000e18, 1 weeks); // expires before startTime, never withdrawn
        vm.warp(S + 20);
        vm.roll(1100);
        uint256 supply = gol.totalSupply();
        uint256 held = gol.balanceOf(address(ve));
        fee(ALICE, 1e15);
        uint256 emit_ = (600000e18 * (supply - held)) / supply;
        eq(rd.rewardStaker(1), (emit_ * held) / supply, 'sized by held GOL');
        eq(ve.totalSupplyAt(rd.epochBeginTime(1)), 0, 'no voting power');
        console.log('rewardStaker[1] with zero voting power', rd.rewardStaker(1));
    }

    // ---------- staker rewards (ve set via storage, since addVoteEscrow cannot set it) ----------

    // rc0d97a-s01, r2c9c4d-s14
    function test_staker_rewards_lost_after_merge_or_withdraw() public {
        VoteEscrow ve = new VoteEscrow(address(gol));
        setVe(address(ve));
        go(S + 10);
        uint256 id1 = lockFor(ve, ALICE, 1000e18, 2 weeks);
        uint256 id2 = lockFor(ve, ALICE, 500e18, 2 weeks);
        go(S + 24);
        fee(ALICE, 1e15); // epoch 1 begins
        go(S + 1 days + 12);
        fee(BOB, 1e15); // epoch 2, epoch 1 fees wrapped to WETH
        ok(rd.rewardStaker(1) > 0, 'staker reward');
        eq(weth.balanceOf(address(rd)), 1e15, 'weth for epoch 1');

        (uint256 r2, uint256 e2, ) = rd.stakerRewards(id2);
        ok(r2 > 0 && e2 > 0, 'id2 has a share');

        // owner merges id2 into id1 (a normal action): id2 is burned
        vm.prank(ALICE);
        ve.merge(id2, id1);
        eqA(ve.ownerOf(id2), address(0), 'burned');
        vm.expectRevert(bytes('ERC20: transfer to the zero address'));
        rd.multiStakerClaim(one(id2), one(1));

        // lock expires, owner withdraws before claiming: id1's share is lost too
        go(S + 3 weeks);
        vm.prank(ALICE);
        ve.withdraw(id1);
        vm.expectRevert(bytes('ERC20: transfer to the zero address'));
        rd.multiStakerClaim(one(id1), one(1));

        // the whole epoch-1 staker pot stays in the distributor with no way out
        eq(weth.balanceOf(address(rd)), 1e15, 'weth stuck');
        eq(weth.balanceOf(ALICE), 0, 'alice got no WETH');
        eq(gol.balanceOf(ALICE), 1500e18, 'alice got only her principal back, no GOL reward');
    }

    // rc0d97a-s02, r2c9c4d-s13
    function test_epoch_with_zero_voting_power_strands_fees() public {
        VoteEscrow ve = new VoteEscrow(address(gol));
        setVe(address(ve));
        go(S - 3 weeks);
        uint256 id = lockFor(ve, ALICE, 1000e18, 1 weeks); // expired before epoch 1
        go(S + 24);
        fee(ALICE, 1e15);
        go(S + 1 days + 12);
        fee(ALICE, 1e15);
        eq(ve.totalSupplyAt(rd.epochBeginTime(1)), 0, 'zero voting power');
        eq(weth.balanceOf(address(rd)), 1e15, 'epoch 1 fees wrapped');
        ok(rd.rewardStaker(1) > 0, 'staker GOL minted for epoch 1');
        vm.expectRevert(PANIC_DIV0);
        rd.multiStakerClaim(one(id), one(1));
        // a fresh lock cannot claim it either (same division)
        go(S + 1 days + 120);
        uint256 id2 = lockFor(ve, BOB, 1000e18, 10 weeks);
        vm.expectRevert(PANIC_DIV0);
        rd.multiStakerClaim(one(id2), one(1));
        // no other function moves WETH out of the distributor
    }

    // rc0d97a-d03, r2c9c4d-d01, rbdab37-d04: does sum of balanceOfAtNFT ever exceed totalSupplyAt?
    function test_sum_of_balances_exceeds_total_supply() public {
        VoteEscrow ve = new VoteEscrow(address(gol));
        uint256[6] memory ids;
        uint256 t = S + 17;
        uint256 b = 5000;
        vm.warp(t);
        vm.roll(b);
        ids[0] = lockFor(ve, ALICE, 1000e18 + 7, 10 weeks);
        vm.warp(t += 13 hours + 7);
        vm.roll(b += 3);
        ids[1] = lockFor(ve, BOB, 333e18 + 1, 30 weeks);
        vm.warp(t += 5 days + 11);
        vm.roll(b += 997);
        ids[2] = lockFor(ve, address(0xCA), 77e18 + 3, 3 * 365 days);
        ids[3] = lockFor(ve, address(0xCB), 1e18 + 1, 1 weeks + 1);
        vm.warp(t += 9 weeks + 3 days);
        vm.roll(b += 17);
        ids[4] = lockFor(ve, address(0xCC), 999e18 + 999, 2 weeks);
        vm.warp(t += 1 days);
        vm.roll(b += 50000);
        ve.checkpoint();
        vm.warp(t += 40 weeks);
        vm.roll(b += 3);
        ids[5] = lockFor(ve, address(0xCD), 5e18, 5 weeks);
        vm.warp(t += 7 weeks);
        vm.roll(b += 100000);

        uint256 worst = 0;
        bool found = false;
        for (uint256 q = 5000; q < b; q += 977) {
            uint256 sum = 0;
            for (uint256 i = 0; i < 6; i++) sum += ve.balanceOfAtNFT(ids[i], q);
            uint256 tot = ve.totalSupplyAt(q);
            if (sum > tot) {
                found = true;
                if (sum - tot > worst) worst = sum - tot;
            }
        }
        console.log('worst excess', worst);
        ok(found, 'sum of balances never exceeded totalSupplyAt');
    }

    // r8ad3f3-s08
    function test_lock_in_rollover_block_counts_fully() public {
        VoteEscrow ve = new VoteEscrow(address(gol));
        setVe(address(ve));
        vm.warp(S + 20);
        vm.roll(1001);
        uint256 id = lockFor(ve, ALICE, 1000e18, 1 weeks);
        fee(ALICE, 1e15); // same block
        eq(ve.balanceOfAtNFT(id, rd.epochBeginTime(1)), ve.totalSupplyAt(rd.epochBeginTime(1)), 'full share');
        ok(ve.totalSupplyAt(rd.epochBeginTime(1)) > 0, 'nonzero');
        // but the lock stays locked for the minimum week (cannot withdraw at once)
        vm.prank(ALICE);
        vm.expectRevert(bytes("The lock didn't expire"));
        ve.withdraw(id);
    }

    // r8ad3f3-d06
    function test_distributor_change_strands_inflight_epoch() public {
        vm.warp(S + 20);
        fee(ALICE, 1e15); // epoch 1 on the old distributor
        uint256 owed = rd.rewardTrader(1);
        ok(owed > 0, 'reward');
        // governance upgrades the distributor through the timelocked path
        RewardDistributor rd2 = new RewardDistributor(address(weth), address(gt), address(gol), address(this));
        gt.setDistributor(address(rd2));
        gol.setMinter(address(rd2));
        vm.warp(S + 1 days + 21);
        gt.executeSetDistributor();
        gol.executeSetMinter();
        eqA(address(gt.distributor()), address(rd2), 'switched');
        // trades now go to rd2; rd's epoch never advances
        vm.prank(address(gt));
        rd2.addFee([BOB, EXCH], 1e15);
        eq(rd.epoch(), 1, 'old epoch frozen');
        vm.expectRevert();
        rd.traderClaim(ALICE, one(1));
        // the old distributor cannot roll its epoch itself any more: it is no longer the minter
        rd.changeTrader(address(this));
        vm.warp(S + 3 days);
        rd.executeChangeTrader();
        vm.expectRevert(bytes('GolomToken: only reward distributor can enable'));
        rd.addFee([ALICE, EXCH], 0);
        ok(gol.balanceOf(address(rd)) >= owed, 'reward sits in old distributor');
        eq(address(rd).balance, 1e15, 'epoch-1 ETH sits unwrapped');
    }

    // r2c9c4d-s09, r8ad3f3-s03, r8ad3f3-d05, rc0d97a-s15, r2c9c4d-s10
    function test_admin_execute_paths() public {
        // execute with no pending change zeroes the target (owner call only)
        rd.executeChangeTrader();
        eqA(rd.trader(), address(0), 'trader zeroed');
        vm.warp(S + 20);
        vm.prank(address(gt));
        vm.expectRevert();
        rd.addFee([ALICE, EXCH], 1);
        // GolomTrader: second setDistributor is timelocked; execute with no pending zeroes it
        GolomTrader gt2 = new GolomTrader(address(this));
        gt2.setDistributor(address(rd));
        gt2.executeSetDistributor();
        eqA(address(gt2.distributor()), address(0), 'distributor zeroed');
        // a new set restarts the clock (no bypass of the delay for a new value)
        rd.changeTrader(ALICE);
        vm.warp(block.timestamp + 23 hours);
        rd.changeTrader(BOB);
        vm.warp(block.timestamp + 2 hours);
        vm.expectRevert(bytes('RewardDistributor: time not over yet'));
        rd.executeChangeTrader();
        // GolomToken: first executeSetMinter has no delay (documented)
        GolomToken g2 = new GolomToken(address(this));
        g2.setMinter(ALICE);
        g2.executeSetMinter();
        eqA(g2.minter(), ALICE, 'instant first minter');
        g2.setMinter(BOB);
        vm.expectRevert(bytes('GolomToken: wait for timelock'));
        g2.executeSetMinter();
    }
}
