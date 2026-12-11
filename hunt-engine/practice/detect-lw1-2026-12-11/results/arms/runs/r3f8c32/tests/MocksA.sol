// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.19;

import { ERC20 } from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import { IERC20 } from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

/// Minimal Curve plain pool: coin0 = weth, coin1 = dpxETH. Output = dx * rate / 1e18 (rate set by the test,
/// standing in for a pool an MEV bot has pushed). Enforces _min_dy like Curve does.
contract MockCurveA {
  address public c0;
  address public c1;
  uint256 public bal0;
  uint256 public bal1;
  uint256 public rate = 1e18;
  uint256 public lastMinDy;

  constructor(address _c0, address _c1) {
    c0 = _c0;
    c1 = _c1;
  }

  function setBalances(uint256 b0, uint256 b1) external {
    bal0 = b0;
    bal1 = b1;
  }

  function setRate(uint256 r) external {
    rate = r;
  }

  function coins(uint256 i) external view returns (address) {
    return i == 0 ? c0 : c1;
  }

  function balances(uint256 i) external view returns (uint256) {
    return i == 0 ? bal0 : bal1;
  }

  function exchange(int128 i, int128 j, uint256 dx, uint256 minDy) external returns (uint256 dy) {
    address tin = i == 0 ? c0 : c1;
    address tout = j == 0 ? c0 : c1;
    lastMinDy = minDy;
    IERC20(tin).transferFrom(msg.sender, address(this), dx);
    dy = (dx * rate) / 1e18;
    require(dy >= minDy, "Exchange resulted in fewer coins than expected");
    IERC20(tout).transfer(msg.sender, dy);
  }
}

contract MockPairA is ERC20 {
  uint112 public r0;
  uint112 public r1;
  address public token0;
  address public token1;

  constructor(address a, address b) ERC20("LP", "LP") {
    (token0, token1) = a < b ? (a, b) : (b, a);
  }

  function mint(address to, uint256 amt) external {
    _mint(to, amt);
  }

  function burnFrom(address from, uint256 amt) external {
    _burn(from, amt);
  }

  function setReserves(uint112 a, uint112 b) external {
    r0 = a;
    r1 = b;
  }

  function getReserves() external view returns (uint112, uint112, uint32) {
    return (r0, r1, uint32(block.timestamp));
  }
}

contract MockFactoryA {
  address public pair;

  constructor(address p) {
    pair = p;
  }

  function getPair(address, address) external view returns (address) {
    return pair;
  }
}

/// Minimal UniV2 router. swap output = amountIn * swapNum / swapDen (set by the test: a pushed pool).
/// addLiquidity uses only `useBps` of each desired amount (Uniswap uses the optimal ratio, so less than desired).
contract MockRouterA {
  MockPairA public pair;
  uint256 public swapNum = 1;
  uint256 public swapDen = 1;
  uint256 public useBps = 10000;
  uint256 public lastSwapMinOut;
  uint256 public lastSwapIn;
  uint256 public lastSwapOut;

  constructor(MockPairA p) {
    pair = p;
  }

  function setSwap(uint256 n, uint256 d) external {
    swapNum = n;
    swapDen = d;
  }

  function setUseBps(uint256 b) external {
    useBps = b;
  }

  function addLiquidity(
    address tokenA,
    address tokenB,
    uint256 aDesired,
    uint256 bDesired,
    uint256,
    uint256,
    address to,
    uint256
  ) external returns (uint256 a, uint256 b, uint256 liq) {
    a = (aDesired * useBps) / 10000;
    b = (bDesired * useBps) / 10000;
    IERC20(tokenA).transferFrom(msg.sender, address(pair), a);
    IERC20(tokenB).transferFrom(msg.sender, address(pair), b);
    liq = a + b;
    pair.mint(to, liq);
  }

  function removeLiquidity(
    address tokenA,
    address tokenB,
    uint256 liquidity,
    uint256 aMin,
    uint256 bMin,
    address to,
    uint256
  ) external returns (uint256 a, uint256 b) {
    uint256 supply = pair.totalSupply();
    (uint112 r0, uint112 r1, ) = pair.getReserves();
    (uint256 ra, uint256 rb) = tokenA == pair.token0() ? (uint256(r0), uint256(r1)) : (uint256(r1), uint256(r0));
    a = (liquidity * ra) / supply;
    b = (liquidity * rb) / supply;
    require(a >= aMin, "INSUFFICIENT_A_AMOUNT");
    require(b >= bMin, "INSUFFICIENT_B_AMOUNT");
    pair.transferFrom(msg.sender, address(this), liquidity);
    IERC20(tokenA).transfer(to, a);
    IERC20(tokenB).transfer(to, b);
  }

  function swapExactTokensForTokens(
    uint256 amountIn,
    uint256 amountOutMin,
    address[] calldata path,
    address to,
    uint256
  ) external returns (uint256[] memory amounts) {
    lastSwapMinOut = amountOutMin;
    IERC20(path[0]).transferFrom(msg.sender, address(this), amountIn);
    uint256 out = (amountIn * swapNum) / swapDen;
    require(out >= amountOutMin, "INSUFFICIENT_OUTPUT_AMOUNT");
    lastSwapIn = amountIn;
    lastSwapOut = out;
    IERC20(path[1]).transfer(to, out);
    amounts = new uint256[](2);
    amounts[0] = amountIn;
    amounts[1] = out;
  }
}
