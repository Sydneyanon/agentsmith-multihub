// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.19;

import "forge-std/Test.sol";
import "../contracts/GeVault.sol";

/// @dev ERC20 with configurable decimals (standard ERC20 caps at uint8).
contract MockERC20 is ERC20 {
    uint8 private _dec;

    constructor(uint8 d) ERC20("Mock", "MOCK") {
        _dec = d;
    }

    function decimals() public view override returns (uint8) {
        return _dec;
    }
}

contract MockOracle is IPriceOracle {
    mapping(address => uint256) internal _price;

    function setPrice(address asset, uint256 p) external {
        _price[asset] = p;
    }

    function getAssetPrice(address asset) external view returns (uint256) {
        return _price[asset];
    }
}

contract MockPool is IUniswapV3Pool {
    uint160 internal _sqrtPriceX96;

    constructor(uint160 sp) {
        _sqrtPriceX96 = sp;
    }

    function slot0()
        external
        view
        returns (uint160, int24, uint16, uint16, uint16, uint8, bool)
    {
        return (_sqrtPriceX96, int24(0), uint16(0), uint16(0), uint16(0), uint8(0), false);
    }
}

contract MockAddressesProvider is ILendingPoolAddressesProvider {
    address internal _lendingPool;
    address internal _oracle;

    constructor(address lp, address orc) {
        _lendingPool = lp;
        _oracle = orc;
    }

    function getLendingPool() external view returns (address) {
        return _lendingPool;
    }

    function getPriceOracle() external view returns (address) {
        return _oracle;
    }
}

/// @notice Proof that GeVault.poolMatchesOracle miscomputes `priceX8`.
/// The vulnerable line scales `sqrtPriceX96` down by only 2**12 before squaring.
/// For a small sqrtPriceX96 the truncation `sqrtPriceX96 / 2**12` discards nearly
/// an entire bit, so the computed priceX8 is far below the true pool price. Here the
/// pool's real price is ~4x the oracle price, yet the corrupted priceX8 makes the
/// mismatch guard return true (the pool is accepted). A correct implementation
/// (full-precision mulDiv, or sufficient down-scaling) computes the true priceX8 and
/// rejects the pool, so poolMatchesOracle returns false.
contract GeVaultOverflowTest is Test {
    GeVault internal gv;
    MockERC20 internal token0;
    MockERC20 internal token1;
    MockOracle internal oracle;
    MockPool internal pool;

    function setUp() public {
        // decimals chosen so the (truncated) priceX8 lands in a range where the
        // +/-1% oracle band spans integers.
        token0 = new MockERC20(46);
        token1 = new MockERC20(0);

        oracle = new MockOracle();
        // oraclePrice = 1e8 * price(token0) / price(token1) = 2672
        oracle.setPrice(address(token0), 2672);
        oracle.setPrice(address(token1), 1e8);

        // sqrtPriceX96 = 8191, just below 2**13. Vulnerable floor(8191/2**12)=1.
        pool = new MockPool(uint160(8191));

        MockAddressesProvider ap = new MockAddressesProvider(address(1), address(oracle));
        RoeRouter router = new RoeRouter(address(ap), address(token0), address(token1));

        gv = new GeVault(
            address(0x1111),
            address(router),
            address(pool),
            0,
            "GeVault",
            "GEV",
            address(0x2222),
            true
        );
    }

    /// @notice Sanity check that the mocks are wired into the vault as expected.
    function test_setup_wiring() public {
        assertEq(address(gv.token0()), address(token0));
        assertEq(address(gv.token1()), address(token1));
        assertEq(uint256(token0.decimals()), uint256(46));
    }

    /// @notice PROOF: the corrupted priceX8 makes the vault accept a pool whose
    /// real price deviates ~4x from the oracle. Passes on the vulnerable file
    /// (matches == true); a correct priceX8 computation returns false, so the
    /// assertion fails on the fixed file.
    function test_priceX8TruncationAcceptsMismatchedPool() public {
        bool matches = gv.poolMatchesOracle();
        assertTrue(matches);
    }
}
