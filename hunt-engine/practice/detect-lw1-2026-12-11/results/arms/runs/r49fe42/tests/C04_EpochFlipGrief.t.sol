// SPDX-License-Identifier: MIT
pragma solidity 0.8.13;

import "./BaseC.sol";
import {EpochController} from "contracts/chainlink/EpochController.sol";
import {GenesisPoolManager} from "contracts/GenesisPoolManager.sol";

contract RecordingGenesisManager {
    uint256 public atFlipCalls;
    function checkAtEpochFlip() external { atFlipCalls++; }
    function check() external pure returns (bool) { return false; }
    function checkBeforeEpochFlip() external {}
}

/// C-04: EpochController.performUpkeep() is the only path that runs GenesisPoolManager.checkAtEpochFlip()
/// (which is restricted to msg.sender == epochController). performUpkeep requires minter.check(), which turns
/// false as soon as anyone calls the permissionless GaugeManager.distribute*/distributeAll (they call
/// minter.update_period first). Any user calling distribute at the epoch flip before the keeper makes the
/// keeper revert, so that epoch's genesis transitions (PRE_LISTING->PRE_LAUNCH, PRE_LAUNCH_DEPOSIT_DISABLED->launch)
/// never happen. Repeating it every epoch keeps genesis pools (and their depositors' funds) frozen.
contract C04_EpochFlipGrief is BaseC {
    EpochController internal ec;
    RecordingGenesisManager internal rec;
    address internal keeper = address(0x4EE9E2);

    function setUp() public {
        _deployCore(1_000_000e18, 1_000_000e18);
        ec = new EpochController();
        ec.initialize(address(minter), address(reg), address(gm));
        rec = new RecordingGenesisManager();
        ec.setGenesisManager(address(rec));
        ec.setAutomationRegistry(keeper);
    }

    function test_C04_control_keeperRunsGenesisAtFlip() public {
        _toNextEpoch();
        vm.prank(keeper);
        ec.performUpkeep("");
        assertEq(rec.atFlipCalls(), 1, "keeper path runs genesis flip");
    }

    function test_C04_anyoneFrontRunsKeeper_genesisFlipSkipped() public {
        for (uint256 e = 0; e < 3; e++) {
            _toNextEpoch();
            assertTrue(minter.check(), "upkeep due");
            // unprivileged user calls the public distribution entry point first
            address[] memory none = new address[](0);
            vm.prank(carol);
            gm.distribute(none);

            vm.prank(keeper);
            vm.expectRevert(bytes("condition not met"));
            ec.performUpkeep("");
        }
        assertEq(rec.atFlipCalls(), 0, "genesis epoch-flip transitions never ran");

        // and nobody else can run the genesis flip directly
        GenesisPoolManager gpm = new GenesisPoolManager();
        gpm.initialize(address(ec), address(dummy), address(reg), address(gm), address(dummy), address(dummy), address(dummy), address(dummy));
        vm.prank(carol);
        vm.expectRevert(bytes("NA"));
        gpm.checkAtEpochFlip();
        vm.prank(keeper);
        vm.expectRevert(bytes("NA"));
        gpm.checkAtEpochFlip();
    }
}
