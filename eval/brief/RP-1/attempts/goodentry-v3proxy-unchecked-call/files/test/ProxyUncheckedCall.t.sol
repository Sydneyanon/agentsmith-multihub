// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.19;

import "forge-std/Test.sol";
import "../contracts/helper/V3Proxy.sol";
import "../mocks/Mocks.sol";

contract ProxyUncheckedCallTest is Test {
    V3Proxy internal proxy;
    MockToken internal token;
    MockWETH internal weth;
    MockRouter internal router;
    EthRejecter internal attacker;

    uint24 internal constant FEE = 3000;

    function setUp() public {
        token = new MockToken();
        weth = new MockWETH();
        router = new MockRouter(address(weth));
        proxy = new V3Proxy(ISwapRouter(address(router)), IQuoter(address(0)), FEE);
        // Router needs real ETH to back the WETH it mints during a swap.
        deal(address(router), 100 ether);
        attacker = new EthRejecter(proxy, token, address(weth));
    }

    // PROOF: swapExactTokensForETH sends the swapped-out ETH to msg.sender with a
    // low-level call whose return value is never checked. When the recipient cannot
    // accept ETH, the send silently fails but the swap "succeeds": the user's tokens
    // are consumed and the ETH is permanently locked inside the proxy.
    //
    // On the vulnerable file the proxy ends up holding `amountIn` worth of ETH.
    // A corrected file that handles the failed transfer (reverting, or re-routing the
    // funds to the user) does NOT leave that ETH stranded in the proxy, so this
    // assertion on the proxy's locked balance no longer holds.
    function test_uncheckedCallLocksEthInProxy() public {
        uint256 amountIn = 5 ether;
        token.mint(address(attacker), amountIn);

        uint256 proxyEthBefore = address(proxy).balance;

        attacker.attack(amountIn);

        // The swapped ETH (1:1 with amountIn) is stuck in the proxy: the unchecked
        // refund call to the attacker failed silently and nobody can retrieve it
        // (there is no ETH-withdrawal path on the proxy).
        assertEq(address(proxy).balance, proxyEthBefore + amountIn);
    }

    // SUPPORT: a swap to a recipient that CAN accept ETH behaves normally. This runs
    // on both versions and shows the mocks wire up a working happy path, so the proof
    // test's failure is specific to the unchecked-call bug, not broken scaffolding.
    function test_normalRecipientReceivesEth() public {
        uint256 amountIn = 3 ether;
        address user = address(0xBEEF);
        token.mint(user, amountIn);

        vm.startPrank(user);
        token.approve(address(proxy), amountIn);
        address[] memory path = new address[](2);
        path[0] = address(token);
        path[1] = address(weth);
        proxy.swapExactTokensForETH(amountIn, 0, path, user, block.timestamp + 1000);
        vm.stopPrank();

        assertEq(user.balance, amountIn);
        assertEq(address(proxy).balance, 0);
    }
}
