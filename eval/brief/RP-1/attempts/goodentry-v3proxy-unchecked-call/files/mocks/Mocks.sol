// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.19;

import "../contracts/helper/V3Proxy.sol";
import "../contracts/openzeppelin-solidity/contracts/token/ERC20/ERC20.sol";

// A plain ERC20 used as the input token of a swap.
contract MockToken is ERC20 {
    constructor() ERC20("Mock Token", "MCK") {}

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }
}

// Minimal WETH9: wraps/unwraps ETH 1:1. `withdraw` sends ETH back to the caller.
contract MockWETH is ERC20 {
    constructor() ERC20("Wrapped Ether", "WETH") {}

    function deposit() external payable {
        _mint(msg.sender, msg.value);
    }

    function withdraw(uint256 amount) external {
        _burn(msg.sender, amount);
        payable(msg.sender).call{value: amount}("");
    }

    receive() external payable {
        _mint(msg.sender, msg.value);
    }
}

// Minimal Uniswap-v3-style router. Pulls the input token from the proxy and
// delivers WETH (backed by real ETH held by the router) to the recipient 1:1.
contract MockRouter {
    address public wethAddr;

    constructor(address weth_) {
        wethAddr = weth_;
    }

    function WETH9() external view returns (address) {
        return wethAddr;
    }

    function exactInputSingle(ISwapRouter.ExactInputSingleParams calldata params)
        external
        payable
        returns (uint256 amountOut)
    {
        ERC20(params.tokenIn).transferFrom(msg.sender, address(this), params.amountIn);
        MockWETH(payable(wethAddr)).deposit{value: params.amountIn}();
        ERC20(wethAddr).transfer(params.recipient, params.amountIn);
        return params.amountIn;
    }
}

// A caller/recipient contract that cannot accept ETH: its receive() reverts.
// It still performs the token->ETH swap through the proxy.
contract EthRejecter {
    V3Proxy public proxy;
    MockToken public token;
    address public weth;

    constructor(V3Proxy proxy_, MockToken token_, address weth_) {
        proxy = proxy_;
        token = token_;
        weth = weth_;
    }

    function attack(uint256 amountIn) external {
        token.approve(address(proxy), amountIn);
        address[] memory path = new address[](2);
        path[0] = address(token);
        path[1] = weth;
        proxy.swapExactTokensForETH(amountIn, 0, path, address(this), block.timestamp + 1000);
    }

    receive() external payable {
        revert("cannot accept eth");
    }
}
