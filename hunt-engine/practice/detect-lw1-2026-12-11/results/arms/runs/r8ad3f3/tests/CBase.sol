// SPDX-License-Identifier: MIT
pragma solidity 0.8.11;

// forge-std needs solc >= 0.8.13 and the code is pinned to 0.8.11, so tests use a minimal cheatcode interface.
interface Vm {
    function warp(uint256) external;

    function roll(uint256) external;

    function prank(address) external;

    function startPrank(address) external;

    function stopPrank() external;

    function deal(address, uint256) external;

    function addr(uint256) external returns (address);

    function sign(uint256, bytes32) external returns (uint8, bytes32, bytes32);

    function load(address, bytes32) external view returns (bytes32);

    function label(address, string calldata) external;
}

import {GolomTrader} from '../../contracts/core/GolomTrader.sol';
import {GolomToken} from '../../contracts/governance/GolomToken.sol';
import {RewardDistributor} from '../../contracts/rewards/RewardDistributor.sol';
import {WETH} from '../../contracts/test/WETH.sol';
import {ERC721Mock} from '../../contracts/test/ERC721Mock.sol';

contract CBase {
    Vm internal constant vm = Vm(0x7109709ECfa91a80626fF3989D68f67F5b1DD12D);
    uint256 internal constant START = 1659211200; // RewardDistributor.startTime

    GolomToken internal token;
    RewardDistributor internal rd;
    GolomTrader internal gt;
    WETH internal weth;
    ERC721Mock internal nft;

    uint256 internal sellerKey = 0xA11CE;
    address internal seller;
    address internal buyer = address(0xB0B);
    uint256 internal nonceSalt;

    function deployStack() internal {
        seller = vm.addr(sellerKey);
        token = new GolomToken(address(this));
        weth = new WETH();
        gt = new GolomTrader(address(this));
        rd = new RewardDistributor(address(weth), address(gt), address(token), address(this));
        gt.setDistributor(address(rd)); // first call: immediate, by design
        token.setMinter(address(rd));
        token.executeSetMinter(); // first call: no timelock, by design
        token.mintGenesisReward(address(rd)); // non-zero supply so addFee can divide
        nft = new ERC721Mock();
        vm.prank(seller);
        nft.setApprovalForAll(address(gt), true);
        vm.deal(buyer, 1_000_000 ether);
    }

    function _hashPayment(GolomTrader.Payment memory p) internal pure returns (bytes32) {
        return keccak256(abi.encode(keccak256('payment(uint256 paymentAmt,address paymentAddress)'), p.paymentAmt, p.paymentAddress));
    }

    function _hashOrder(GolomTrader.Order memory o) internal pure returns (bytes32) {
        uint256[2] memory extra = [o.nonce, o.deadline];
        return
            keccak256(
                abi.encode(
                    keccak256(
                        'order(address collection,uint256 tokenId,address signer,uint256 orderType,uint256 totalAmt,payment exchange,payment prePayment,bool isERC721,uint256 tokenAmt,uint256 refererrAmt,bytes32 root,address reservedAddress,uint256 nonce,uint256 deadline)payment(uint256 paymentAmt,address paymentAddress)'
                    ),
                    o.collection,
                    o.tokenId,
                    o.signer,
                    o.orderType,
                    o.totalAmt,
                    _hashPayment(o.exchange),
                    _hashPayment(o.prePayment),
                    o.isERC721,
                    o.tokenAmt,
                    o.refererrAmt,
                    o.root,
                    o.reservedAddress,
                    extra
                )
            );
    }

    /// seller lists a freshly minted NFT for `price` wei; exchange payment address = `exchangeAddr` (amount 0)
    function makeAsk(uint256 price, address exchangeAddr) internal returns (GolomTrader.Order memory o) {
        uint256 id = nft.mint(seller);
        o.collection = address(nft);
        o.tokenId = id;
        o.signer = seller;
        o.orderType = 0;
        o.totalAmt = price;
        o.exchange = GolomTrader.Payment(0, exchangeAddr);
        o.prePayment = GolomTrader.Payment(0, address(0));
        o.isERC721 = true;
        o.tokenAmt = 1;
        o.refererrAmt = 0;
        o.root = bytes32(0);
        o.reservedAddress = address(0);
        o.nonce = 0;
        o.deadline = type(uint256).max - (nonceSalt++);
        bytes32 h = keccak256(abi.encodePacked('\x19\x01', gt.EIP712_DOMAIN_TYPEHASH(), _hashOrder(o)));
        (o.v, o.r, o.s) = vm.sign(sellerKey, h);
    }

    /// buyer fills the ask; returns success
    function fill(GolomTrader.Order memory o) internal returns (bool ok) {
        vm.prank(buyer);
        (ok, ) = address(gt).call{value: o.totalAmt}(
            abi.encodeWithSelector(gt.fillAsk.selector, o, 1, address(0), GolomTrader.Payment(0, address(0)), buyer)
        );
    }

    function trade(uint256 price) internal returns (bool) {
        return fill(makeAsk(price, seller));
    }

    receive() external payable {}
}
