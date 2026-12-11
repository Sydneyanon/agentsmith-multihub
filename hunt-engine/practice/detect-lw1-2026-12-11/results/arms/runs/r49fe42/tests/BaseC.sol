// SPDX-License-Identifier: MIT
pragma solidity 0.8.13;

import "forge-std/Test.sol";
import {Black} from "contracts/Black.sol";
import {VotingEscrow} from "contracts/VotingEscrow.sol";
import {MinterUpgradeable} from "contracts/MinterUpgradeable.sol";
import {GaugeManager} from "contracts/GaugeManager.sol";
import {VoterV3} from "contracts/VoterV3.sol";
import {RewardsDistributor} from "contracts/RewardsDistributor.sol";
import {PermissionsRegistry} from "contracts/PermissionsRegistry.sol";
import {BlackTimeLibrary} from "contracts/libraries/BlackTimeLibrary.sol";

contract DummyCode {
    // any contract with code; returns false/zero for unknown calls
    fallback() external payable {
        assembly {
            mstore(0, 0)
            return(0, 32)
        }
    }
}

/// Real core stack: Black, VotingEscrow, VoterV3, GaugeManager, MinterUpgradeable, RewardsDistributor, PermissionsRegistry.
/// Only the gauge/pair factories and token handler are placeholders (never reached by the tested paths).
abstract contract BaseC is Test {
    uint256 internal WEEK = BlackTimeLibrary.WEEK;

    Black internal black;
    VotingEscrow internal ve;
    MinterUpgradeable internal minter;
    GaugeManager internal gm;
    VoterV3 internal voter;
    RewardsDistributor internal rd;
    PermissionsRegistry internal reg;
    DummyCode internal dummy;

    address internal admin = address(this);
    address internal alice = address(0xA11CE);
    address internal bob = address(0xB0B);
    address internal carol = address(0xCA201);

    function _deployCore(uint256 aliceAmt, uint256 bobAmt) internal {
        // realistic chain clock (Avalanche-like)
        vm.warp(1_700_000_000);
        vm.roll(40_000_000);

        dummy = new DummyCode();
        black = new Black();
        black.mint(alice, aliceAmt);
        black.mint(bob, bobAmt);

        ve = new VotingEscrow(address(black), address(0), address(0));
        reg = new PermissionsRegistry();
        reg.setRoleFor(admin, "GAUGE_ADMIN");
        reg.setRoleFor(admin, "GOVERNANCE");
        reg.setRoleFor(admin, "VOTER_ADMIN");

        gm = new GaugeManager();
        gm.initialize(address(ve), address(dummy), address(dummy), address(dummy), address(dummy), address(dummy), address(reg));

        voter = new VoterV3();
        voter.initialize(address(ve), address(dummy), address(gm), address(reg));
        ve.setVoter(address(voter));
        gm.setVoter(address(voter));

        rd = new RewardsDistributor(address(ve));

        minter = new MinterUpgradeable();
        minter.initialize(address(gm), address(ve), address(rd));
        rd.setDepositor(address(minter));
        gm.setMinter(address(minter));
        black.setMinter(address(minter));
        address[] memory c = new address[](0);
        uint256[] memory a = new uint256[](0);
        minter._initialize(c, a, 0); // starts emissions schedule
    }

    function _toNextEpoch() internal {
        vm.warp(BlackTimeLibrary.epochNext(block.timestamp) + 1);
        vm.roll(block.number + 1000);
    }
}
