// SPDX-License-Identifier: MIT
pragma solidity 0.8.11;

import './CBase.sol';

contract RewardDistributorCTest is CBase {
    function setUp() public {
        deployStack();
    }

    /// C-01: the documented way to add the vote escrow can never set it; staker rewards stay unclaimable.
    function test_C01_addVoteEscrow_neverSetsVe() public {
        address someVe = address(0x5E5E);
        rd.addVoteEscrow(someVe); // ve == 0 -> ve = pendingVoteEscrow (== 0)
        require(address(rd.ve()) == address(0), 've unexpectedly set');
        rd.addVoteEscrow(someVe); // still ve == 0 branch
        require(address(rd.ve()) == address(0), 've unexpectedly set (2)');
        vm.warp(block.timestamp + 2 days);
        rd.executeAddVoteEscrow(); // pendingVoteEscrow was never written
        require(address(rd.ve()) == address(0), 've unexpectedly set (3)');

        // meanwhile staker ETH fees accrue as WETH and cannot be claimed
        vm.warp(START - 100);
        require(trade(1 ether), 'epoch0 trade');
        vm.warp(START + 1);
        require(trade(1 ether), 'epoch1 trade');
        require(weth.balanceOf(address(rd)) > 0, 'no weth wrapped');
        uint256[] memory ids = new uint256[](1);
        uint256[] memory eps = new uint256[](1);
        (bool ok, ) = address(rd).call(abi.encodeWithSelector(rd.multiStakerClaim.selector, ids, eps));
        require(!ok, 'staker claim should revert: VE not added');
    }

    /// C-05: the epoch-1 switch wraps the whole ETH balance, including the fee of the trade that opened epoch 1.
    /// Every later epoch switch then needs the opening trade's fee to be >= that first fee, else addFee
    /// (and with it every fillAsk/fillBid/fillCriteriaBid) reverts.
    function test_C05_epochSwitchRevertsAfterEpoch1WrapsCurrentFee() public {
        vm.warp(START - 1000);
        require(trade(1 ether), 'epoch0 trade'); // epochTotalFee[0] > 0
        vm.warp(START + 1);
        require(trade(100 ether), 'epoch1 opening trade'); // fee 0.5 ETH, wrapped at once
        require(rd.epoch() == 1, 'not epoch 1');
        require(address(rd).balance == 0, 'all ETH wrapped, incl. epoch-1 fee');

        vm.warp(START + 1 days + 1);
        // any trade with fee < 0.5 ETH can no longer open epoch 2
        require(!trade(10 ether), 'trade should revert');
        require(!trade(99 ether), 'trade should revert (99)');
        require(rd.epoch() == 1, 'epoch moved');
        // hours later still blocked
        vm.warp(START + 1 days + 12 hours);
        require(!trade(50 ether), 'still blocked');
        // control: only a trade whose fee covers the 0.5 ETH deficit can open epoch 2
        require(trade(100 ether), 'large trade should pass');
        require(rd.epoch() == 2, 'epoch 2 not opened');
        // the deficit carries over: epoch 3 again needs an opening fee >= 0.5 ETH
        vm.warp(START + 2 days + 1);
        require(!trade(10 ether), 'epoch 3 opening blocked again');
    }

    /// seen-low C-S02: traderRewards / exchangeRewards views divide by epochTotalFee[0], which is 0 when no trade
    /// happened before startTime (the normal launch), so they always revert.
    function test_CS02_rewardViewsRevertWhenEpoch0Empty() public {
        vm.warp(START + 1);
        require(trade(1 ether), 'epoch1 trade');
        vm.warp(START + 1 days + 1);
        require(trade(1 ether), 'epoch2 trade');
        (bool ok, ) = address(rd).call(abi.encodeWithSelector(rd.traderRewards.selector, seller));
        require(!ok, 'traderRewards should revert');
        (ok, ) = address(rd).call(abi.encodeWithSelector(rd.exchangeRewards.selector, seller));
        require(!ok, 'exchangeRewards should revert');
        uint256[] memory eps = new uint256[](1);
        eps[0] = 1;
        rd.traderClaim(seller, eps); // the real claim works
    }

    /// seen-low C-S03: the execute half of each 1-day timelock runs with no pending value (enable date 0),
    /// setting the trader / distributor to address(0) at once. Owner-only.
    function test_CS03_executeWithoutPendingZeroesTarget() public {
        rd.executeChangeTrader();
        require(rd.trader() == address(0), 'trader not zeroed');
        gt.executeSetDistributor();
        require(address(gt.distributor()) == address(0), 'distributor not zeroed');
    }

    /// C-08: epochs are anchored to startTime + epoch*1 day; after a quiet period, each addFee in the same
    /// block opens a new epoch with a fresh dailyEmission. One actor wash-trades k times in one block and is
    /// the only fee contributor of k-1 full epochs.
    function test_C08_epochCompressionOneBlockManyEmissions() public {
        vm.warp(START + 1);
        require(trade(1 ether), 'epoch1 honest trade');
        // four quiet days
        vm.warp(START + 4 days + 10);
        uint256 blk = block.number;
        uint256 e0 = rd.epoch();
        for (uint256 i = 0; i < 4; i++) {
            require(trade(0.01 ether), 'wash trade'); // fee 0.00005 ETH each
        }
        require(block.number == blk, 'same block');
        require(rd.epoch() == e0 + 4, 'four epochs opened in one block');

        uint256[] memory eps = new uint256[](3);
        eps[0] = e0 + 1;
        eps[1] = e0 + 2;
        eps[2] = e0 + 3;
        uint256 before = token.balanceOf(seller);
        rd.traderClaim(seller, eps);
        rd.exchangeClaim(seller, eps);
        uint256 got = token.balanceOf(seller) - before;
        // ~ 3 * (600k * 67%/33% share) minus rounding: 3 full days of trader+exchange emission in one block
        require(got > 3 * 590_000 ether, 'did not capture three epochs');
    }
}
