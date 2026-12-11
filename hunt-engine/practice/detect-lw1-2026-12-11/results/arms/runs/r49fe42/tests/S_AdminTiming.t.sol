// SPDX-License-Identifier: MIT
pragma solidity 0.8.13;

import "./BaseC.sol";
import {Bribe} from "contracts/Bribes.sol";
import {GenesisPoolManager} from "contracts/GenesisPoolManager.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

contract TokS is ERC20 {
    constructor() ERC20("T", "T") { _mint(msg.sender, 1e30); }
}

contract S_AdminTiming is BaseC {
    function setUp() public {
        _deployCore(1_000_000e18, 1_000_000e18);
    }

    /// Bribe.notifyRewardAmount books rewards at epochStart(now) but recoverERC20AndUpdateData edits
    /// active_period + WEEK (the next epoch): the owner can never correct the epoch that holds the rewards.
    function test_S_bribeRecoverWrongEpoch() public {
        TokS t0 = new TokS();
        TokS t1 = new TokS();
        Bribe b = new Bribe(admin, address(voter), address(gm), address(0xBF), address(dummy), address(t0), address(t1), "x");
        _toNextEpoch();
        minter.update_period(); // active_period = current epoch start
        t0.approve(address(b), 100e18);
        b.notifyRewardAmount(address(t0), 100e18);
        uint256 nowEpoch = BlackTimeLibrary.epochStart(block.timestamp);
        assertEq(b.tokenRewardsPerEpoch(address(t0), nowEpoch), 100e18);
        vm.expectRevert(stdError.arithmeticError);
        b.recoverERC20AndUpdateData(address(t0), 100e18);
    }

    /// GenesisPoolManager.setRouter only accepts the zero address (inverted check)
    function test_S_setRouterInverted() public {
        GenesisPoolManager gpm = new GenesisPoolManager();
        gpm.initialize(address(1), address(dummy), address(reg), address(gm), address(dummy), address(dummy), address(dummy), address(dummy));
        vm.expectRevert(bytes("ZA"));
        gpm.setRouter(address(0x1234));
        gpm.setRouter(address(0));
        assertEq(gpm.router(), address(0));
    }
}
