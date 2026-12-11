pragma solidity 0.5.16;
pragma experimental ABIEncoderV2;

import "../../contracts/XVSVault/XVSVault.sol";

// Test-only harness: seeds storage directly (pool, store, pre-upgrade requests) on the unmodified XVSVault logic.
contract TriageVault is XVSVault {
    function hSetup(address token, address rewardToken, address store) external {
        _notEntered = true;
        xvsStore = store;
        xvsAddress = token;
        poolInfos[rewardToken].push(
            PoolInfo({ token: IBEP20(token), allocPoint: 1, lastRewardBlock: block.number, accRewardPerShare: 0, lockPeriod: 0 })
        );
        totalAllocPoints[rewardToken] = 1;
    }

    // a request made before the vault upgrade (afterUpgrade == 0); `counted` mirrors whether the old vault added it
    // to pendingWithdrawals
    function hSeedPreUpgrade(address rewardToken, address user, uint256 amount, uint256 req, bool counted) external {
        UserInfo storage u = userInfos[rewardToken][0][user];
        u.amount = amount;
        withdrawalRequests[rewardToken][0][user].push(WithdrawalRequest(req, uint128(block.timestamp), 0));
        if (counted) u.pendingWithdrawals = u.pendingWithdrawals.add(req);
    }
}
