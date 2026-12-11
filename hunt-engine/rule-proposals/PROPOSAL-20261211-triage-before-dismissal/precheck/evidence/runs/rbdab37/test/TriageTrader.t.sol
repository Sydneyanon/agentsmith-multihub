// SPDX-License-Identifier: MIT
pragma solidity 0.8.11;

import './TBase.sol';
import {GolomTrader} from '../../contracts/core/GolomTrader.sol';
import {RewardDistributor} from '../../contracts/rewards/RewardDistributor.sol';
import {GolomToken} from '../../contracts/governance/GolomToken.sol';
import {WETH} from '../../contracts/test/WETH.sol';
import {ERC721Mock} from '../../contracts/test/ERC721Mock.sol';
import {DummyRewardDistributor} from '../../contracts/rewards/DummyRewardDistributor.sol';

contract Heavy {
    uint256 public n;

    receive() external payable {
        n += 1; // > 2300 gas
    }
}

contract TriageTrader is TBase {
    address constant WETH_ADDR = 0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2;
    uint256 constant S = 1659211200;
    uint256 constant SELLER_PK = 0xA11CE;
    address seller;
    address constant BUYER = address(0xB0B);

    GolomTrader gt;
    RewardDistributor rd;
    GolomToken gol;
    ERC721Mock nft;
    WETH weth;

    function setUp() public {
        vm.warp(S + 100);
        vm.etch(WETH_ADDR, address(new WETH()).code);
        weth = WETH(WETH_ADDR);
        seller = vm.addr(SELLER_PK);
        gt = new GolomTrader(address(this));
        gol = new GolomToken(address(this));
        rd = new RewardDistributor(WETH_ADDR, address(gt), address(gol), address(this));
        gt.setDistributor(address(rd));
        gol.setMinter(address(rd));
        gol.executeSetMinter();
        gol.mintGenesisReward(address(rd));
        nft = new ERC721Mock();
    }

    function _hp(GolomTrader.Payment memory p) internal pure returns (bytes32) {
        return keccak256(abi.encode(keccak256('payment(uint256 paymentAmt,address paymentAddress)'), p.paymentAmt, p.paymentAddress));
    }

    function _hash(GolomTrader.Order memory o) internal pure returns (bytes32) {
        // all fields are static, so splitting abi.encode in two and concatenating is byte-identical
        bytes memory a = abi.encode(
            keccak256(
                'order(address collection,uint256 tokenId,address signer,uint256 orderType,uint256 totalAmt,payment exchange,payment prePayment,bool isERC721,uint256 tokenAmt,uint256 refererrAmt,bytes32 root,address reservedAddress,uint256 nonce,uint256 deadline)payment(uint256 paymentAmt,address paymentAddress)'
            ),
            o.collection,
            o.tokenId,
            o.signer,
            o.orderType,
            o.totalAmt,
            _hp(o.exchange),
            _hp(o.prePayment)
        );
        bytes memory b = abi.encode(o.isERC721, o.tokenAmt, o.refererrAmt, o.root, o.reservedAddress, o.nonce, o.deadline);
        return keccak256(bytes.concat(a, b));
    }

    function _order(uint256 orderType, uint256 tokenId, uint256 amt) internal view returns (GolomTrader.Order memory o) {
        o.collection = address(nft);
        o.tokenId = tokenId;
        o.signer = seller;
        o.orderType = orderType;
        o.totalAmt = amt;
        o.isERC721 = true;
        o.tokenAmt = 1;
        o.deadline = block.timestamp + 1 days;
    }

    function _sign(GolomTrader.Order memory o, uint256 pk) internal {
        bytes32 h = keccak256(abi.encodePacked('\x19\x01', gt.EIP712_DOMAIN_TYPEHASH(), _hash(o)));
        (o.v, o.r, o.s) = vm.sign(pk, h);
    }

    function _noPay() internal pure returns (GolomTrader.Payment memory p) {}

    // rc0d97a-s11, r2c9c4d-s17, r8ad3f3-s10
    function test_fillAsk_excess_eth_stuck_in_trader() public {
        uint256 id = nft.mint(seller);
        vm.prank(seller);
        nft.setApprovalForAll(address(gt), true);
        GolomTrader.Order memory o = _order(0, id, 1 ether);
        _sign(o, SELLER_PK);
        vm.deal(BUYER, 3 ether);
        vm.prank(BUYER);
        gt.fillAsk{value: 2 ether}(o, 1, address(0), _noPay(), BUYER);
        eqA(nft.ownerOf(id), BUYER, 'bought');
        eq(BUYER.balance, 1 ether, 'buyer paid 2 ether for a 1 ether ask');
        eq(address(gt).balance, 1 ether, 'excess kept by GolomTrader');
        // GolomTrader has no function that sends ETH out except inside fills, which pay only computed amounts
        uint256 id2 = nft.mint(seller);
        GolomTrader.Order memory o2 = _order(0, id2, 1 ether);
        _sign(o2, SELLER_PK);
        vm.deal(address(0xC0), 1 ether);
        vm.prank(address(0xC0));
        gt.fillAsk{value: 1 ether}(o2, 1, address(0), _noPay(), address(0xC0));
        eq(address(gt).balance, 1 ether, 'still stuck after later fills');
    }

    // rc0d97a-s13, rbdab37-s07
    function test_fillCriteriaBid_underprovisioned_underflows() public {
        uint256 id = nft.mint(BUYER);
        vm.prank(BUYER);
        nft.setApprovalForAll(address(gt), true);
        GolomTrader.Order memory o = _order(2, 0, 1 ether);
        o.exchange = GolomTrader.Payment(1 ether, address(0xE1));
        _sign(o, SELLER_PK);
        vm.deal(seller, 1 ether);
        vm.startPrank(seller);
        weth.deposit{value: 1 ether}();
        weth.approve(address(gt), type(uint256).max);
        vm.stopPrank();
        bytes32[] memory proof;
        vm.deal(address(gt), 1 ether); // stray ETH so the payouts before the subtraction succeed
        vm.prank(BUYER);
        vm.expectRevert(PANIC_UNDER);
        gt.fillCriteriaBid(o, 1, id, proof, address(0), _noPay());
        eqA(nft.ownerOf(id), BUYER, 'nothing moved');
        eq(weth.balanceOf(seller), 1 ether, 'no loss');
    }

    // r2c9c4d-s19
    function test_payEther_transfer_to_contract_payee_reverts_fill() public {
        Heavy h = new Heavy();
        uint256 id = nft.mint(seller);
        vm.prank(seller);
        nft.setApprovalForAll(address(gt), true);
        GolomTrader.Order memory o = _order(0, id, 1 ether);
        o.exchange = GolomTrader.Payment(0.01 ether, address(h));
        _sign(o, SELLER_PK);
        vm.deal(BUYER, 1 ether);
        vm.prank(BUYER);
        vm.expectRevert();
        gt.fillAsk{value: 1 ether}(o, 1, address(0), _noPay(), BUYER);
        // same order shape with an EOA payee works
        GolomTrader.Order memory o2 = _order(0, id, 1 ether);
        o2.exchange = GolomTrader.Payment(0.01 ether, address(0xE1));
        _sign(o2, SELLER_PK);
        vm.prank(BUYER);
        gt.fillAsk{value: 1 ether}(o2, 1, address(0), _noPay(), BUYER);
        eqA(nft.ownerOf(id), BUYER, 'EOA payee fine');
    }

    // rbdab37-s06
    function test_signer_zero_order_validates_but_cannot_fill() public {
        GolomTrader.Order memory o = _order(0, 1, 1 ether);
        o.signer = address(0);
        o.v = 0; // invalid signature: ecrecover returns address(0)
        (uint256 st, , ) = gt.validateOrder(o);
        eq(st, 3, 'signer-0 order is "valid"');
        nft.mint(address(0xDEAD)); // token 1 exists, owned by someone else
        vm.deal(BUYER, 1 ether);
        vm.prank(BUYER);
        vm.expectRevert();
        gt.fillAsk{value: 1 ether}(o, 1, address(0), _noPay(), BUYER);
        // bid side: WETH pull from address(0) has no allowance
        uint256 id = nft.mint(BUYER);
        GolomTrader.Order memory b = _order(1, id, 1 ether);
        b.signer = address(0);
        vm.prank(BUYER);
        nft.setApprovalForAll(address(gt), true);
        vm.prank(BUYER);
        vm.expectRevert();
        gt.fillBid(b, 1, address(0), _noPay());
        eqA(nft.ownerOf(id), BUYER, 'nothing lost');
    }

    // rbdab37-s14
    function test_dummy_withdrawEth_to_contract() public {
        DummyRewardDistributor d = new DummyRewardDistributor(address(gt), address(this));
        vm.deal(address(d), 1 ether);
        Heavy h = new Heavy();
        vm.expectRevert();
        d.withdrawEth(payable(address(h)));
        d.withdrawEth(payable(address(0xE0A)));
        eq(address(0xE0A).balance, 1 ether, 'owner picks an EOA');
    }
}
