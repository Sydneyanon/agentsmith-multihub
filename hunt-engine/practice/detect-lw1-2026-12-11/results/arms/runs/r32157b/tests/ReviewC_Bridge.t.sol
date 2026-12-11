// SPDX-License-Identifier: MIT
pragma solidity 0.8.19;

import "./ReviewCBase.sol";
import "../../contracts/Bridge/L2/xRenzoDeposit.sol";
import "../../contracts/Bridge/L2/Oracle/RenzoOracleL2.sol";
import "../../contracts/Bridge/L1/xRenzoBridge.sol";

contract MockWETHC is ERC20 {
    constructor() ERC20("WETH", "WETH") {}
    function deposit() external payable { _mint(msg.sender, msg.value); }
    function withdraw(uint256 a) external { _burn(msg.sender, a); payable(msg.sender).transfer(a); }
    function mint(address to, uint256 a) external { _mint(to, a); }
}

contract MockXezC is ERC20 {
    constructor() ERC20("xezETH", "xezETH") {}
    function mint(address to, uint256 a) external { _mint(to, a); }
    function burn(address from, uint256 a) external { _burn(from, a); }
}

/// Connext stand-in for the L2 swap leg: pulls assetIn, pays assetOut 1:1.
contract MockConnextC {
    function swapExact(bytes32, uint256 amountIn, address assetIn, address assetOut, uint256, uint256) external payable returns (uint256) {
        IERC20(assetIn).transferFrom(msg.sender, address(this), amountIn);
        MockTokenC(assetOut).mint(msg.sender, amountIn);
        return amountIn;
    }
}

contract MockLockboxC {
    IERC20 public ez;
    MockXezC public xez;
    constructor(IERC20 _ez, MockXezC _xez) { ez = _ez; xez = _xez; }
    function deposit(uint256 a) external { ez.transferFrom(msg.sender, address(this), a); xez.mint(msg.sender, a); }
}

contract ReviewC_Bridge is ReviewCBase {
    /// C-07: when an L2 Chainlink oracle is configured and its round goes older than 24h+60s,
    /// RenzoOracleL2.getMintRate reverts, so xRenzoDeposit.getMintRate never reaches its own fallback to
    /// the fresh CCIP/Connext lastPrice: every L2 deposit reverts although a fresh price is on chain.
    function test_C07_staleL2OracleBlocksDepositsDespiteFreshPushedPrice() public {
        MockWETHC weth = new MockWETHC();
        MockTokenC nextWETH = new MockTokenC("nextWETH");
        MockXezC xez = new MockXezC();
        MockConnextC connext = new MockConnextC();
        MockFeedC l2Feed = new MockFeedC();
        l2Feed.setPrice(1.05e18);

        RenzoOracleL2 l2oracle = RenzoOracleL2(_proxy(address(new RenzoOracleL2())));
        l2oracle.initialize(AggregatorV3Interface(address(l2Feed)));

        xRenzoDeposit dep = xRenzoDeposit(payable(_proxy(address(new xRenzoDeposit()))));
        dep.initialize(
            1.05e18,
            IERC20(address(xez)),
            IERC20(address(weth)),
            IERC20(address(nextWETH)),
            IConnext(address(connext)),
            bytes32(uint256(1)),
            address(this), // price receiver middleware (CCIP / Connext receiver)
            1,
            address(0xB1D6E),
            IRenzoOracleL2(address(l2oracle))
        );

        // L2 Chainlink round stops updating
        l2Feed.freeze(block.timestamp);
        vm.warp(block.timestamp + 2 days);

        // the L1 price keeps arriving through the receiver: fresh lastPrice on chain
        dep.updatePrice(1.06e18, block.timestamp);
        assertEq(dep.lastPriceTimestamp(), block.timestamp);

        vm.prank(alice);
        vm.expectRevert(OraclePriceExpired.selector);
        dep.depositETH{ value: 1 ether }(0, block.timestamp);

        // control: the fresh pushed price alone was enough to price the deposit
        dep.setOraclePriceFeed(IRenzoOracleL2(address(0)));
        vm.prank(alice);
        uint256 out = dep.depositETH{ value: 1 ether }(0, block.timestamp);
        assertGt(out, 0);
    }

    /// C-08: L1 xRenzoBridge.xReceive deposits the bridged ETH through RestakeManager.depositETH, which
    /// enforces maxDepositTVL. L2 deposits are not capped, so once L1 TVL nears the cap the sweep from L2
    /// cannot be processed: xReceive reverts and the bridged WETH sits unprocessed in xRenzoBridge while the
    /// L2 xezETH already minted for it stays unbacked by locked ezETH.
    function test_C08_xReceiveRevertsWhenL1DepositCapReached() public {
        MockWETHC weth = new MockWETHC();
        MockXezC xez = new MockXezC();
        MockLockboxC lockbox = new MockLockboxC(IERC20(address(ezETH)), xez);
        MockTokenC link = new MockTokenC("LINK");
        address connext = address(0xC0EC7);

        xRenzoBridge bridge = xRenzoBridge(payable(_proxy(address(new xRenzoBridge()))));
        bridge.initialize(
            IERC20(address(ezETH)),
            IERC20(address(xez)),
            IRestakeManager(address(rm)),
            IERC20(address(weth)),
            IXERC20Lockbox(address(lockbox)),
            IConnext(connext),
            IRouterClient(address(0x1111)),
            IRateProvider(address(0x2222)),
            LinkTokenInterface(address(link)),
            IRoleManager(address(roles))
        );

        rm.setMaxDepositTVL(150 ether);
        _depositETH(alice, 100 ether);

        // 60 WETH swept from L2 arrives (Connext transfers the asset before calling xReceive)
        vm.deal(address(weth), 60 ether);
        weth.mint(address(bridge), 60 ether);
        vm.prank(connext);
        vm.expectRevert(MaxTVLReached.selector);
        bridge.xReceive(bytes32(0), 60 ether, address(weth), address(0xB1D6E), 1, "");
        assertEq(weth.balanceOf(address(bridge)), 60 ether);
    }
}
