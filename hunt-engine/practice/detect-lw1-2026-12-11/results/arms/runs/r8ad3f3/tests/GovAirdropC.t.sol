// SPDX-License-Identifier: MIT
pragma solidity 0.8.11;

import './CBase.sol';
import {GovernorAlpha} from '../../contracts/governance/GovernerBravo.sol';
import {Timelock} from '../../contracts/governance/Timlock.sol';
import {GolomAidrop} from '../../contracts/rewards/GolomAirdrop.sol';

// stand-ins: VoteEscrow delegation cannot produce votes at all (C-02), so votes come from a stub
contract VotesStub {
    function getPriorVotes(uint256, uint256) external pure returns (uint256) {
        return 500_000e18; // above quorum 400k and threshold 100k
    }
}

contract OwnerStub {
    address public o;

    constructor(address _o) {
        o = _o;
    }

    function ownerOf(uint256) external view returns (address) {
        return o;
    }
}

contract TraderStub {
    function eip712DomainHash() external pure returns (bytes32) {
        return bytes32(uint256(1));
    }
}

contract Target {
    uint256 public x;

    function set(uint256 v) external {
        x = v;
    }
}

contract GovAirdropCTest is CBase {
    /// C-04: GovernorAlpha sets proposalLatestBlock = block.timestamp in the constructor and queue() requires
    /// proposalLatestBlock < block.number. On any chain where timestamp >> block number, no proposal can
    /// ever be queued, so no proposal can ever execute.
    function test_C04_queueBlockedForever() public {
        vm.roll(15_000_000);
        vm.warp(1_660_000_000);
        Timelock tl = new Timelock(address(this), 2 days);
        GovernorAlpha gov = new GovernorAlpha(address(tl), address(new VotesStub()), address(this), address(new OwnerStub(address(this))));
        Target t = new Target();

        address[] memory targets = new address[](1);
        targets[0] = address(t);
        uint256[] memory values = new uint256[](1);
        string[] memory sigs = new string[](1);
        sigs[0] = 'set(uint256)';
        bytes[] memory datas = new bytes[](1);
        datas[0] = abi.encode(uint256(7));
        uint256 pid = gov.propose(1, targets, values, sigs, datas, 'p');
        vm.roll(block.number + 2);
        gov.castVote(1, pid, true);
        vm.roll(block.number + 17_281);
        vm.warp(block.timestamp + 3 days);
        require(uint8(gov.state(pid)) == 4, 'not Succeeded');

        (bool ok, bytes memory ret) = address(gov).call(abi.encodeWithSelector(gov.queue.selector, pid));
        require(!ok, 'queue should revert');
        require(keccak256(ret) == keccak256(abi.encodeWithSignature('Error(string)', 'cannot queue in same block')), 'other reason');
        // still blocked a year of blocks later
        vm.roll(block.number + 2_600_000);
        vm.warp(block.timestamp + 365 days);
        (ok, ) = address(gov).call(abi.encodeWithSelector(gov.queue.selector, pid));
        require(!ok, 'queue should still revert');
    }

    /// C-07: pauseAirdrop() exists so the owner can stop claims, but claim() has no whenNotPaused.
    function test_C07_claimIgnoresPause() public {
        token = new GolomToken(address(this));
        GolomAidrop ad = new GolomAidrop(block.timestamp + 10 days, 1_000_000 ether, address(token), address(new TraderStub()), address(1), address(0xDEAD));
        token.mintAirdrop(address(ad));
        address user = address(0x1234);
        uint256 amount = 1000 ether;
        bytes32 leaf = keccak256(abi.encodePacked(user, amount));
        ad.setMerkleRoot(leaf);
        ad.pauseAirdrop();
        require(ad.paused(), 'not paused');
        vm.prank(user);
        ad.claim(amount, new bytes32[](0), false);
        require(token.balanceOf(user) == amount / 10, 'claim did not pay');
        require(ad.hasClaimed(user), 'not claimed');
    }

    /// seen-low C-S01: GolomAidrop's constructor calls trader.eip712DomainHash(), which GolomTrader does not
    /// have (it exposes EIP712_DOMAIN_TYPEHASH); its payable fallback returns empty data and decoding reverts.
    function test_CS01_airdropCannotDeployWithRealTrader() public {
        token = new GolomToken(address(this));
        GolomTrader realTrader = new GolomTrader(address(this));
        bool deployed;
        try new GolomAidrop(block.timestamp + 10 days, 1 ether, address(token), address(realTrader), address(1), address(0xDEAD)) returns (GolomAidrop) {
            deployed = true;
        } catch {}
        require(!deployed, 'deployed');
    }
}
