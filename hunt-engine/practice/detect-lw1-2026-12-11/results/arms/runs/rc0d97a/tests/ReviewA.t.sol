// SPDX-License-Identifier: MIT
pragma solidity 0.8.11;

import {GolomTrader} from '../../contracts/core/GolomTrader.sol';
import {RewardDistributor} from '../../contracts/rewards/RewardDistributor.sol';
import {GolomToken} from '../../contracts/governance/GolomToken.sol';
import {VoteEscrow} from '../../contracts/vote-escrow/VoteEscrowDelegation.sol';
import {GolomAidrop} from '../../contracts/rewards/GolomAirdrop.sol';
import {WETH as WETHMock} from '../../contracts/test/WETH.sol';
import {ERC721Mock} from '../../contracts/test/ERC721Mock.sol';
import {ERC1155Mock} from '../../contracts/test/ERC1155Mock.sol';

// forge-std needs solc >= 0.8.13 and the project pins 0.8.11, so a minimal cheatcode interface is used instead.
interface Vm {
    function warp(uint256) external;

    function prank(address) external;

    function startPrank(address) external;

    function stopPrank() external;

    function deal(address, uint256) external;

    function etch(address, bytes calldata) external;

    function addr(uint256) external returns (address);

    function sign(uint256, bytes32)
        external
        returns (
            uint8,
            bytes32,
            bytes32
        );

    function expectRevert(bytes calldata) external;

    function expectRevert() external;
}

library stdError {
    bytes public constant arithmeticError = abi.encodeWithSignature('Panic(uint256)', 0x11);
}

contract Test {
    bool public IS_TEST = true;
    Vm internal constant vm = Vm(address(uint160(uint256(keccak256('hevm cheat code')))));

    function assertEq(uint256 a, uint256 b) internal pure {
        require(a == b, 'assertEq(uint) failed');
    }

    function assertEq(uint256 a, uint256 b, string memory m) internal pure {
        require(a == b, m);
    }

    function assertEq(address a, address b) internal pure {
        require(a == b, 'assertEq(address) failed');
    }

    function assertEq(address a, address b, string memory m) internal pure {
        require(a == b, m);
    }

    function assertTrue(bool c) internal pure {
        require(c, 'assertTrue failed');
    }

    function assertGt(uint256 a, uint256 b, string memory m) internal pure {
        require(a > b, m);
    }
}

contract MockTraderDomain {
    function eip712DomainHash() external pure returns (bytes32) {
        return bytes32(uint256(1));
    }
}

contract SmartWallet {
    uint256 public received;

    receive() external payable {
        received += msg.value; // SSTORE: more than the 2300 gas stipend
    }
}

contract ReviewATest is Test {
    address constant WETH_ADDR = 0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2;
    uint256 constant START = 1659211200;

    GolomToken gol;
    RewardDistributor rd;
    GolomTrader trader;
    VoteEscrow ve;
    WETHMock weth;
    ERC721Mock nft;
    ERC1155Mock nft1155;

    uint256 sellerPk = 0xA11CE;
    address seller;
    uint256 bidderPk = 0xB0B;
    address bidder;
    address buyer = address(0xBEEF);
    address exch = address(0xE0C);

    function setUp() public {
        seller = vm.addr(sellerPk);
        bidder = vm.addr(bidderPk);
        WETHMock impl = new WETHMock();
        vm.etch(WETH_ADDR, address(impl).code);
        weth = WETHMock(WETH_ADDR);

        gol = new GolomToken(address(this));
        trader = new GolomTrader(address(this));
        rd = new RewardDistributor(WETH_ADDR, address(trader), address(gol), address(this));
        trader.setDistributor(address(rd));
        gol.mintAirdrop(address(0xA1));
        gol.mintGenesisReward(address(rd));
        gol.setMinter(address(rd));
        gol.executeSetMinter();
        ve = new VoteEscrow(address(gol));

        nft = new ERC721Mock();
        vm.prank(seller);
        nft1155 = new ERC1155Mock();
        vm.prank(seller);
        nft.setApprovalForAll(address(trader), true);
        vm.prank(seller);
        nft1155.setApprovalForAll(address(trader), true);
        vm.deal(buyer, 100000 ether);
        vm.deal(seller, 100000 ether);
        vm.deal(bidder, 100000 ether);
    }

    // ---------- helpers ----------
    function _hashPayment(GolomTrader.Payment memory p) internal pure returns (bytes32) {
        return keccak256(abi.encode(keccak256('payment(uint256 paymentAmt,address paymentAddress)'), p.paymentAmt, p.paymentAddress));
    }

    function _structHash(GolomTrader.Order memory o) internal pure returns (bytes32) {
        // all members are static, so splitting abi.encode and concatenating gives the same bytes
        bytes memory a = abi.encode(
            keccak256(
                'order(address collection,uint256 tokenId,address signer,uint256 orderType,uint256 totalAmt,payment exchange,payment prePayment,bool isERC721,uint256 tokenAmt,uint256 refererrAmt,bytes32 root,address reservedAddress,uint256 nonce,uint256 deadline)payment(uint256 paymentAmt,address paymentAddress)'
            ),
            o.collection,
            o.tokenId,
            o.signer,
            o.orderType,
            o.totalAmt,
            _hashPayment(o.exchange),
            _hashPayment(o.prePayment)
        );
        bytes memory b = abi.encode(o.isERC721, o.tokenAmt, o.refererrAmt, o.root, o.reservedAddress, o.nonce, o.deadline);
        return keccak256(bytes.concat(a, b));
    }

    function _sign(GolomTrader.Order memory o, uint256 pk) internal returns (GolomTrader.Order memory) {
        bytes32 h = keccak256(abi.encodePacked('\x19\x01', trader.EIP712_DOMAIN_TYPEHASH(), _structHash(o)));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(pk, h);
        o.v = v;
        o.r = r;
        o.s = s;
        return o;
    }

    function _ask721(uint256 price) internal returns (GolomTrader.Order memory o) {
        uint256 id = nft.mint(seller);
        o.collection = address(nft);
        o.tokenId = id;
        o.signer = seller;
        o.orderType = 0;
        o.totalAmt = price;
        o.exchange = GolomTrader.Payment(0, exch);
        o.prePayment = GolomTrader.Payment(0, address(0));
        o.isERC721 = true;
        o.tokenAmt = 1;
        o.deadline = type(uint256).max;
        o = _sign(o, sellerPk);
    }

    function _noPay() internal pure returns (GolomTrader.Payment memory) {
        return GolomTrader.Payment(0, address(0));
    }

    // ---------- A-01: ve can never be set ----------
    function test_A03_addVoteEscrow_neverSetsVe() public {
        rd.addVoteEscrow(address(ve));
        assertEq(address(rd.ve()), address(0), 'first call wrote pendingVoteEscrow (zero)');
        rd.addVoteEscrow(address(ve));
        assertEq(address(rd.ve()), address(0));
        vm.warp(block.timestamp + 2 days);
        rd.executeAddVoteEscrow();
        assertEq(address(rd.ve()), address(0), 've stays zero forever');

        // staker side is unreachable: fees accrue as WETH but cannot be claimed
        uint256[] memory ids = new uint256[](1);
        ids[0] = 1;
        uint256[] memory eps = new uint256[](1);
        eps[0] = 0;
        vm.expectRevert(bytes(' VE not added yet'));
        rd.multiStakerClaim(ids, eps);
    }

    // ---------- A-02: _settleBalances subtracts protocol fee x amount per unit ----------
    function test_A02_settleBalances_sellerUnderpaid_ethStuck() public {
        // bidder wraps WETH and approves trader
        vm.startPrank(bidder);
        weth.deposit{value: 1000 ether}();
        weth.approve(address(trader), type(uint256).max);
        vm.stopPrank();

        GolomTrader.Order memory o;
        o.collection = address(nft1155);
        o.tokenId = 3; // SWORD, seller holds 1e9
        o.signer = bidder;
        o.orderType = 1;
        o.totalAmt = 1 ether;
        o.exchange = GolomTrader.Payment(0, exch);
        o.prePayment = GolomTrader.Payment(0, address(0));
        o.isERC721 = false;
        o.tokenAmt = 10;
        o.deadline = type(uint256).max;
        o = _sign(o, bidderPk);

        uint256 sellerBefore = seller.balance;
        vm.prank(seller);
        trader.fillBid(o, 10, address(0), _noPay());

        uint256 fee = (1 ether * 50) / 10000; // per unit
        uint256 expected = 10 ether - fee * 10; // 9.95 ether
        uint256 got = seller.balance - sellerBefore;
        assertEq(got, 9.5 ether, 'seller got (totalAmt - fee*amount)*amount');
        assertEq(expected - got, fee * 10 * 9, 'shortfall fee*amount*(amount-1)');
        assertEq(address(trader).balance, expected - got, 'shortfall stuck in GolomTrader');

        // at amount > 200 the per-unit term underflows: a valid 1155 bid cannot be filled at all
        o.tokenAmt = 300;
        o = _sign(o, bidderPk);
        vm.prank(seller);
        vm.expectRevert(stdError.arithmeticError);
        trader.fillBid(o, 201, address(0), _noPay());
    }

    // ---------- A-03: epoch 0 -> 1 double count of the triggering trade fee ----------
    function test_A01_epoch1_doubleCount_dosAndInsolvency() public {
        vm.warp(START - 1000);
        GolomTrader.Order memory o1 = _ask721(1 ether);
        vm.prank(buyer);
        trader.fillAsk{value: 1 ether}(o1, 1, address(0), _noPay(), buyer);
        uint256 fee1 = 1 ether / 200;
        assertEq(rd.epochTotalFee(0), fee1);

        // first trade after startTime: big trade, fee X = 0.5 ether
        vm.warp(START + 1);
        GolomTrader.Order memory o2 = _ask721(100 ether);
        vm.prank(buyer);
        trader.fillAsk{value: 100 ether}(o2, 1, address(0), _noPay(), buyer);
        uint256 X = 100 ether / 200;
        assertEq(rd.epoch(), 1);
        // X counted in both epoch 0 (whole balance) and epoch 1
        assertEq(rd.epochTotalFee(0), fee1 + X);
        assertEq(rd.epochTotalFee(1), X);
        uint256 ethIn = fee1 + X;
        assertGt(rd.epochTotalFee(0) + rd.epochTotalFee(1), ethIn, 'fee obligations exceed ETH received');

        // next day: any epoch-changing trade with fee < X reverts -> trading halts
        vm.warp(START + 1 days + 2);
        GolomTrader.Order memory o3 = _ask721(10 ether); // fee 0.05 < X
        vm.prank(buyer);
        vm.expectRevert();
        trader.fillAsk{value: 10 ether}(o3, 1, address(0), _noPay(), buyer);
        assertEq(rd.epoch(), 1, 'epoch stuck');

        // only a trade with fee >= X can roll the epoch; afterwards ETH+WETH held < sum of recorded fees
        GolomTrader.Order memory o4 = _ask721(100 ether);
        vm.prank(buyer);
        trader.fillAsk{value: 100 ether}(o4, 1, address(0), _noPay(), buyer);
        assertEq(rd.epoch(), 2);
        uint256 held = weth.balanceOf(address(rd)) + address(rd).balance;
        assertEq(held, fee1 + 2 * X, 'held = every fee actually paid');
        uint256 owed = rd.epochTotalFee(0) + rd.epochTotalFee(1) + rd.epochTotalFee(2);
        assertEq(owed - held, X, 'recorded staker fees exceed funds by X');
        assertEq(address(rd).balance, 0, 'epoch 2 fee already spent wrapping epoch 1');
    }

    // ---------- A-04: after the 1B supply cap, fees are not recorded and ETH is stranded ----------
    function test_A06_supplyCap_strandsEthAndLastEpoch() public {
        RewardDistributor rd2;
        GolomToken gol2 = new GolomToken(address(this));
        rd2 = new RewardDistributor(WETH_ADDR, address(this), address(gol2), address(this));
        gol2.mintAirdrop(address(0xA1));
        gol2.mintGenesisReward(address(rd2));
        gol2.setMinter(address(rd2));
        gol2.executeSetMinter();

        address[2] memory a = [address(0x1), address(0x2)];
        uint256 t = START;
        // the trader (GolomTrader) pays the fee then calls addFee: simulate one trade per day
        while (gol2.totalSupply() <= 1_000_000_000 ether) {
            t += 1 days + 1;
            vm.warp(t);
            vm.deal(address(rd2), address(rd2).balance + 1 ether);
            rd2.addFee(a, 1 ether);
        }
        uint256 lastEpoch = rd2.epoch();
        uint256 lastFee = rd2.epochTotalFee(lastEpoch);
        assertEq(lastFee, 1 ether);
        uint256 ethBefore = address(rd2).balance;

        for (uint256 i = 0; i < 30; i++) {
            t += 1 days + 1;
            vm.warp(t);
            vm.deal(address(rd2), address(rd2).balance + 1 ether);
            rd2.addFee(a, 1 ether);
        }
        assertEq(rd2.epoch(), lastEpoch, 'epoch frozen: last epoch can never be claimed');
        assertEq(rd2.epochTotalFee(lastEpoch), lastFee, 'later fees not recorded');
        assertEq(address(rd2).balance, ethBefore + 30 ether, 'ETH fees stranded unwrapped, no claim path');

        uint256[] memory eps = new uint256[](1);
        eps[0] = lastEpoch;
        vm.expectRevert();
        rd2.traderClaim(address(0x1), eps);
    }

    // ---------- A-05: veNFT transfers always revert ----------
    function test_A04_veNFT_transfer_always_reverts() public {
        address alice = address(0xA1);
        vm.startPrank(alice);
        gol.approve(address(ve), type(uint256).max);
        uint256 id = ve.create_lock(1000 ether, 365 days);
        vm.expectRevert(bytes('VEDelegation: Not allowed'));
        ve.transferFrom(alice, address(0xCAFE), id);
        vm.expectRevert(bytes('VEDelegation: Not allowed'));
        ve.safeTransferFrom(alice, address(0xCAFE), id);
        vm.stopPrank();
        assertEq(ve.ownerOf(id), alice);
    }

    // ---------- A-06: delegate to a fresh token always reverts ----------
    function test_A05_delegate_always_reverts() public {
        address alice = address(0xA1);
        vm.startPrank(alice);
        gol.approve(address(ve), type(uint256).max);
        uint256 id1 = ve.create_lock(1000 ether, 365 days);
        uint256 id2 = ve.create_lock(1000 ether, 365 days);
        vm.expectRevert(stdError.arithmeticError);
        ve.delegate(id1, id2);
        vm.expectRevert(stdError.arithmeticError);
        ve.delegate(id1, id1);
        vm.stopPrank();
        assertEq(ve.numCheckpoints(id2), 0);
    }

    // ---------- A-07: airdrop claim ignores pause ----------
    function test_A08_airdrop_claim_while_paused() public {
        GolomToken gol3 = new GolomToken(address(this));
        VoteEscrow ve3 = new VoteEscrow(address(gol3));
        MockTraderDomain mt = new MockTraderDomain();
        GolomAidrop ad = new GolomAidrop(block.timestamp + 10 days, 1e24, address(gol3), address(mt), WETH_ADDR, address(ve3));
        gol3.mintAirdrop(address(ad));
        address user = address(0x5555);
        uint256 amount = 1000 ether;
        ad.setMerkleRoot(keccak256(abi.encodePacked(user, amount)));
        ad.pauseAirdrop();
        assertTrue(ad.paused());
        bytes32[] memory proof = new bytes32[](0);
        vm.prank(user);
        ad.claim(amount, proof, false);
        assertEq(gol3.balanceOf(user), amount / 10, 'claimed while paused');
        // the other 90% stays in the airdrop with no withdraw path
        assertEq(gol3.balanceOf(address(ad)), 150_000_000 ether - amount / 10);
    }

    // ---------- A-08: fillAsk keeps excess msg.value ----------
    function test_A09_fillAsk_excess_not_refunded() public {
        GolomTrader.Order memory o = _ask721(1 ether);
        uint256 b = buyer.balance;
        vm.prank(buyer);
        trader.fillAsk{value: 3 ether}(o, 1, address(0), _noPay(), buyer);
        assertEq(b - buyer.balance, 3 ether);
        assertEq(address(trader).balance, 2 ether, 'excess kept by GolomTrader, no withdraw function');
    }

    // ---------- A-09: payEther uses transfer (2300 gas) -> smart-wallet recipients block fills ----------
    function test_A07_transfer_stipend_blocks_smart_wallet_recipient() public {
        SmartWallet royalty = new SmartWallet();
        uint256 id = nft.mint(seller);
        GolomTrader.Order memory o;
        o.collection = address(nft);
        o.tokenId = id;
        o.signer = seller;
        o.orderType = 0;
        o.totalAmt = 1 ether;
        o.exchange = GolomTrader.Payment(0, exch);
        o.prePayment = GolomTrader.Payment(0.05 ether, address(royalty));
        o.isERC721 = true;
        o.tokenAmt = 1;
        o.deadline = type(uint256).max;
        o = _sign(o, sellerPk);
        vm.prank(buyer);
        vm.expectRevert();
        trader.fillAsk{value: 1 ether}(o, 1, address(0), _noPay(), buyer);
        // same with call() would succeed
        vm.deal(address(this), 1 ether);
        (bool ok, )= address(royalty).call{value: 0.05 ether}('');
        assertTrue(ok);
    }
}
