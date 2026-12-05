// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

interface INonfungiblePositionManager {
    struct DecreaseLiquidityParams {
        uint256 tokenId;
        uint128 liquidity;
        uint256 amount0Min;
        uint256 amount1Min;
        uint256 deadline;
    }

    struct CollectParams {
        uint256 tokenId;
        address recipient;
        uint128 amount0Max;
        uint128 amount1Max;
    }

    function factory() external view returns (address);
    function positions(uint256 tokenId)
        external
        view
        returns (
            uint96 nonce,
            address operator,
            address token0,
            address token1,
            uint24 fee,
            int24 tickLower,
            int24 tickUpper,
            uint128 liquidity,
            uint256 feeGrowthInside0LastX128,
            uint256 feeGrowthInside1LastX128,
            uint128 tokensOwed0,
            uint128 tokensOwed1
        );
    function decreaseLiquidity(DecreaseLiquidityParams calldata params)
        external
        payable
        returns (uint256 amount0, uint256 amount1);
    function collect(CollectParams calldata params) external payable returns (uint256 amount0, uint256 amount1);
    function permit(address spender, uint256 tokenId, uint256 deadline, uint8 v, bytes32 r, bytes32 s) external payable;
    function safeTransferFrom(address from, address to, uint256 tokenId, bytes calldata data) external;
    function approve(address to, uint256 tokenId) external;
    function ownerOf(uint256 tokenId) external view returns (address);
}

interface IMockToken {
    function transfer(address to, uint256 amount) external returns (bool);
}

interface IMockERC721Receiver {
    function onERC721Received(address operator, address from, uint256 tokenId, bytes calldata data)
        external
        returns (bytes4);
}

/// @dev Minimal position manager mock with the same deadline semantics as Uniswap's
/// NonfungiblePositionManager (checkDeadline: block.timestamp <= deadline). Liquidity is
/// redeemed 1:1 into token0 and token1. Records the deadline it was given.
contract MockPositionManager {
    struct Pos {
        address token0;
        address token1;
        uint128 liquidity;
        uint128 owed0;
        uint128 owed1;
    }

    mapping(uint256 => Pos) public pos;
    mapping(uint256 => address) public ownerOf;
    uint256 public lastDecreaseDeadline;
    uint256 public decreaseCount;

    function factory() external view returns (address) {
        return address(this);
    }

    function mintPosition(address to, uint256 tokenId, address t0, address t1, uint128 liquidity) external {
        ownerOf[tokenId] = to;
        pos[tokenId] = Pos(t0, t1, liquidity, 0, 0);
    }

    function positions(uint256 tokenId)
        external
        view
        returns (uint96, address, address, address, uint24, int24, int24, uint128, uint256, uint256, uint128, uint128)
    {
        Pos memory p = pos[tokenId];
        return (0, address(0), p.token0, p.token1, 3000, -600, 600, p.liquidity, 0, 0, p.owed0, p.owed1);
    }

    function decreaseLiquidity(INonfungiblePositionManager.DecreaseLiquidityParams calldata params)
        external
        payable
        returns (uint256 amount0, uint256 amount1)
    {
        require(block.timestamp <= params.deadline, "Transaction too old");
        require(msg.sender == ownerOf[params.tokenId], "Not approved");
        Pos storage p = pos[params.tokenId];
        require(p.liquidity >= params.liquidity, "liquidity");
        p.liquidity -= params.liquidity;
        p.owed0 += params.liquidity;
        p.owed1 += params.liquidity;
        lastDecreaseDeadline = params.deadline;
        decreaseCount += 1;
        amount0 = params.liquidity;
        amount1 = params.liquidity;
        require(amount0 >= params.amount0Min && amount1 >= params.amount1Min, "Price slippage check");
    }

    function collect(INonfungiblePositionManager.CollectParams calldata params)
        external
        payable
        returns (uint256 amount0, uint256 amount1)
    {
        require(msg.sender == ownerOf[params.tokenId], "Not approved");
        Pos storage p = pos[params.tokenId];
        uint128 a0 = params.amount0Max < p.owed0 ? params.amount0Max : p.owed0;
        uint128 a1 = params.amount1Max < p.owed1 ? params.amount1Max : p.owed1;
        p.owed0 -= a0;
        p.owed1 -= a1;
        if (a0 > 0) IMockToken(p.token0).transfer(params.recipient, a0);
        if (a1 > 0) IMockToken(p.token1).transfer(params.recipient, a1);
        return (a0, a1);
    }

    function permit(address, uint256, uint256, uint8, bytes32, bytes32) external payable {}

    function approve(address, uint256) external {}

    function safeTransferFrom(address from, address to, uint256 tokenId, bytes calldata data) external {
        require(ownerOf[tokenId] == from, "not owner");
        ownerOf[tokenId] = to;
        // recipients in this harness are always ERC721 receivers (the vault)
        require(
            IMockERC721Receiver(to).onERC721Received(msg.sender, from, tokenId, data)
                == IMockERC721Receiver.onERC721Received.selector,
            "receiver"
        );
    }
}
