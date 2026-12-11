// SPDX-License-Identifier: BSD-3-Clause
pragma solidity 0.8.13;

import "./TriageBase.sol";

interface ITriageVault {
    function hSetup(address token, address rewardToken, address store) external;

    function hSeedPreUpgrade(address rewardToken, address user, uint256 amount, uint256 req, bool counted) external;

    function setPrimeToken(address p, address rewardToken, uint256 pid) external;

    function deposit(address rewardToken, uint256 pid, uint256 amount) external;

    function requestWithdrawal(address rewardToken, uint256 pid, uint256 amount) external;

    function executeWithdrawal(address rewardToken, uint256 pid) external;

    function getUserInfo(address, uint256, address) external view returns (uint256, uint256, uint256);

    function xvsAddress() external view returns (address);
}

contract MockStore {
    function safeRewardTransfer(address token, address to, uint256 amount) external {
        if (amount > 0) TToken(token).transfer(to, amount);
    }

    function setRewardToken(address, bool) external {}
}

contract T_Vault is TriageBase {
    ITriageVault rv;

    function _realVault() internal {
        rv = ITriageVault(deployCode("TriageVault.sol:TriageVault"));
        MockStore store = new MockStore();
        rv.hSetup(address(xvs), address(xvs), address(store));
    }

    function _xvsStake(address u) internal view returns (uint256) {
        (uint256 a, , uint256 p) = rv.getUserInfo(address(xvs), 0, u);
        return a - p;
    }

    // r71c70b-d03, raff726-s05
    function test_preUpgradeExecuteKeepsPrimeStake() public {
        _realVault();
        xvs.mint(address(rv), 2_000e18);
        rv.hSeedPreUpgrade(address(xvs), alice, 2_000e18, 1_500e18, true);
        uint256 before = _xvsStake(alice);
        vm.prank(alice);
        rv.executeWithdrawal(address(xvs), 0);
        assertEq(xvs.balanceOf(alice), 1_500e18);
        assertEq(_xvsStake(alice), before, "amount - pendingWithdrawals unchanged");
        // if the old request had not been counted, execution reverts (SafeMath underflow): it cannot lower amount silently
        xvs.mint(address(rv), 2_000e18);
        rv.hSeedPreUpgrade(address(xvs), bob, 2_000e18, 1_500e18, false);
        vm.prank(bob);
        vm.expectRevert();
        rv.executeWithdrawal(address(xvs), 0);
    }

    function _primeOnRealVault() internal {
        _realVault();
        prime = _deployPrime(address(rv), address(psr));
        psr.setPrime(address(prime));
        plp.setPrimeToken(address(prime));
        prime.addMarket(address(vA), 2e18, 2e18);
        rv.setPrimeToken(address(prime), address(xvs), 0);
        xvs.mint(alice, 10_000e18);
        vm.prank(alice);
        xvs.approve(address(rv), type(uint256).max);
        vm.prank(alice);
        rv.deposit(address(xvs), 0, 5_000e18);
        prime.issue(false, _one(alice));
    }

    // r398c65-s06 (and vault-level effect of r71c70b-s10 / rda2bff-s05)
    function test_unInitPLPMarketBlocksXVSVault() public {
        _primeOnRealVault();
        prime.addMarket(address(vB), 2e18, 2e18); // dai not initialised in PLP
        vm.prank(alice);
        vm.expectRevert();
        rv.deposit(address(xvs), 0, 1e18);
        vm.prank(alice);
        vm.expectRevert();
        rv.requestWithdrawal(address(xvs), 0, 5_000e18); // XVS cannot even be queued for withdrawal
        // non-holders are unaffected
        xvs.mint(bob, 10e18);
        vm.prank(bob);
        xvs.approve(address(rv), type(uint256).max);
        vm.prank(bob);
        rv.deposit(address(xvs), 0, 10e18);
    }

    // r398c65-s06 oracle branch
    function test_oracleRevertBlocksXVSVault() public {
        _primeOnRealVault();
        oracle.setBroken(true);
        vm.prank(alice);
        vm.expectRevert(bytes("oracle broken"));
        rv.deposit(address(xvs), 0, 1e18);
        vm.prank(alice);
        vm.expectRevert(bytes("oracle broken"));
        rv.requestWithdrawal(address(xvs), 0, 1_000e18); // partial request (stays eligible) blocked
        // a full exit still works: the burn path does not price anything
        vm.prank(alice);
        rv.requestWithdrawal(address(xvs), 0, 5_000e18);
        (bool ex, ) = prime.tokens(alice);
        assertFalse(ex);
    }
}
