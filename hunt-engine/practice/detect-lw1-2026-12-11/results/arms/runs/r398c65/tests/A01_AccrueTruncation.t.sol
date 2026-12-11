// SPDX-License-Identifier: BSD-3-Clause
pragma solidity 0.8.13;

import "./BaseA.sol";
import { Scores } from "../../contracts/Tokens/Prime/libs/Scores.sol";

/// A-01: accrueInterest floors delta = income*1e18/sumOfMembersScore but still advances unreleasedPLPIncome /
/// unreleasedPSRIncome by the full income. The remainder is never distributed and Prime has no sweep.
/// _calculateScore scales capital by 10**(18 - vToken.decimals()) = 1e10 for every 18-decimal underlying, which
/// inflates every score (and the per-accrual loss bound sum/1e18) by 1e10^(1-alpha) = 1e5 for alpha = 0.5.
/// Anyone can call accrueInterest each block (and organic mint/redeem/borrow hooks do the same).
contract A01_AccrueTruncation is BaseA {
    uint256 constant N = 200;

    function _setupMany() internal {
        for (uint256 i = 0; i < N; i++) {
            address u = _user(i);
            _setupUser(u, 100_000e18, 33e18); // 100k XVS, 33 BTC (just under the $1M supply cap)
            _issue(u, false);
        }
    }

    function _distributed() internal returns (uint256 sum) {
        for (uint256 i = 0; i < N; i++) {
            sum += prime.getInterestAccrued(address(vBTC), _user(i));
            (uint256 accrued, , ) = prime.interests(address(vBTC), _user(i));
            sum += accrued;
        }
    }

    function _run(uint256 speed, bool accrueEveryBlock) internal returns (uint256 income, uint256 distributed) {
        _deploy(address(0), speed);
        btc.mint(address(plp), 1_000e18);
        _setupMany();
        prime.accrueInterest(address(vBTC));
        uint256 startAccrued = plp.tokenAmountAccrued(address(btc));
        uint256 blocks = 100;
        for (uint256 b = 0; b < blocks; b++) {
            vm.roll(block.number + 1);
            if (accrueEveryBlock) prime.accrueInterest(address(vBTC)); // permissionless
        }
        distributed = _distributed();
        income = plp.tokenAmountAccrued(address(btc)) - startAccrued;
    }

    function test_A01_scoreInflatedBy1e5() public {
        _deploy(address(0), 0);
        address u = _user(0);
        _setupUser(u, 100_000e18, 33e18);
        _issue(u, false);
        (, uint256 stored, ) = prime.interests(address(vBTC), u);
        uint256 correct = Scores.calculateScore(100_000e18, 33e18, 1, 2); // 18-dec underlying: no scaling
        emit log_named_uint("stored score", stored);
        emit log_named_uint("score with underlying decimals", correct);
        assertGt(stored, correct * 99_000); // ~1e5 x
    }

    /// $9.5k/yr PLP stream in BTCB (3e10 wei/block): every wei is lost if anyone accrues every block.
    function test_A01_allIncomeLostWhenAccruedEachBlock() public {
        (uint256 income, uint256 distributed) = _run(3e10, true);
        (, , , uint256 sumScore, ) = prime.markets(address(vBTC));
        emit log_named_uint("sumOfMembersScore", sumScore);
        emit log_named_uint("PLP income accrued to Prime (wei)", income);
        emit log_named_uint("distributed to members (wei)", distributed);
        assertEq(income, 3e10 * 100);
        assertEq(distributed, 0);
        assertEq(prime.unreleasedPLPIncome(address(btc)), plp.tokenAmountAccrued(address(btc))); // marked as distributed
    }

    function test_A01_controlSingleAccrualDistributes() public {
        (uint256 income, uint256 distributed) = _run(3e10, false);
        emit log_named_uint("income", income);
        emit log_named_uint("distributed", distributed);
        assertGt(distributed, (income * 99) / 100);
    }

    /// $31k/yr stream (1e11 wei/block): a large share is still lost.
    function test_A01_partialLossHigherSpeed() public {
        (uint256 income, uint256 distributed) = _run(1e11, true);
        emit log_named_uint("income", income);
        emit log_named_uint("distributed", distributed);
        assertLt(distributed, (income * 80) / 100);
    }
}
