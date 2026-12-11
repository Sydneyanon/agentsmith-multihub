// SPDX-License-Identifier: MIT
pragma solidity 0.8.11;

import './CBase.sol';

contract SupplyCapCTest is CBase {
    function setUp() public {
        deployStack();
        token.mintAirdrop(address(0xA1D)); // documented 150M airdrop mint
    }

    /// C-06: once totalSupply passes 1e9 GOL through ordinary daily emissions, addFee returns early.
    /// GolomTrader still sends the 0.5% ETH fee first, so every later fee is stranded in RewardDistributor
    /// (no sweep), the epoch never advances, and the last epoch's fees are never wrapped nor claimable.
    function test_C06_feesStrandedAfterSupplyCap() public {
        uint256 cap = 1_000_000_000 ether;
        uint256 d = 0;
        // ordinary operation: one trade per day until emissions push supply over the cap
        while (token.totalSupply() <= cap) {
            vm.warp(START + d * 1 days + 1);
            require(trade(0.001 ether), 'daily trade');
            d++;
        }
        uint256 frozenEpoch = rd.epoch();
        uint256 lastEpochFee = rd.epochTotalFee(frozenEpoch);
        require(lastEpochFee > 0, 'last epoch has fees');

        uint256 ethBefore = address(rd).balance;
        for (uint256 i = 1; i <= 5; i++) {
            vm.warp(START + (d + i) * 1 days + 1);
            require(trade(10 ether), 'trade after cap'); // trading still works
        }
        // epoch frozen, fees not recorded, ETH accumulates with no way out
        require(rd.epoch() == frozenEpoch, 'epoch advanced');
        require(address(rd).balance == ethBefore + 5 * 0.05 ether, 'fees not stranded');
        require(rd.epochTotalFee(frozenEpoch) == lastEpochFee, 'fees recorded');
        // the last epoch can never be claimed: claims need epoch < rd.epoch()
        uint256[] memory eps = new uint256[](1);
        eps[0] = frozenEpoch;
        (bool ok, ) = address(rd).call(abi.encodeWithSelector(rd.traderClaim.selector, seller, eps));
        require(!ok, 'last epoch claimable');
        // days of operation it took
        require(d > 1000, 'cap reached unrealistically fast');
    }
}
