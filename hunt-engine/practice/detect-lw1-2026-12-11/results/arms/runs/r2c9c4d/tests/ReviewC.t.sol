// SPDX-License-Identifier: MIT
pragma solidity 0.8.11;
pragma experimental ABIEncoderV2;

import {Test, stdError} from "./MiniTest.sol";
import {GolomToken} from '../../contracts/governance/GolomToken.sol';
import {RewardDistributor} from '../../contracts/rewards/RewardDistributor.sol';
import {GolomTrader} from '../../contracts/core/GolomTrader.sol';
import {VoteEscrow} from '../../contracts/vote-escrow/VoteEscrowDelegation.sol';
import {GovernorAlpha} from '../../contracts/governance/GovernerBravo.sol';
import {Timelock} from '../../contracts/governance/Timlock.sol';

contract MockWETH {
    mapping(address => uint256) public balanceOf;

    function deposit() external payable {
        balanceOf[msg.sender] += msg.value;
    }

    function transfer(address to, uint256 a) external returns (bool) {
        balanceOf[msg.sender] -= a;
        balanceOf[to] += a;
        return true;
    }
}

contract MockNFT {
    mapping(uint256 => address) public ownerOf;
    mapping(address => mapping(address => bool)) public isApprovedForAll;

    function mint(address to, uint256 id) external {
        ownerOf[id] = to;
    }

    function setApprovalForAll(address op, bool a) external {
        isApprovedForAll[msg.sender][op] = a;
    }

    function transferFrom(address from, address to, uint256 id) external {
        require(ownerOf[id] == from, 'not owner');
        require(msg.sender == from || isApprovedForAll[from][msg.sender], 'not approved');
        ownerOf[id] = to;
    }
}

// Stand-in vote source for the governor queue test only: isolates the queue liveness bug from the
// (separately claimed) delegation bugs that make real VoteEscrow votes always 0.
contract MockComp {
    function getPriorVotes(uint256, uint256) external pure returns (uint96) {
        return uint96(500_000e18);
    }
}

contract ReviewCBase is Test {
    uint256 constant START = 1659211200; // RewardDistributor.startTime
    address gov = address(0xA11CE);
    GolomToken token;
    MockWETH weth;
    GolomTrader trader;
    RewardDistributor rd;
    MockNFT nft;
    uint256 nextNftId = 1;

    function setUp() public virtual {
        vm.roll(15_000_000);
        vm.warp(START - 2 days);
        token = new GolomToken(gov);
        weth = new MockWETH();
        trader = new GolomTrader(gov);
        rd = new RewardDistributor(address(weth), address(trader), address(token), gov);
        nft = new MockNFT();
        vm.startPrank(gov);
        token.setMinter(address(rd));
        token.executeSetMinter();
        trader.setDistributor(address(rd));
        token.mintAirdrop(address(0xA1D));
        token.mintGenesisReward(address(rd));
        vm.stopPrank();
    }

    function _hashPayment(GolomTrader.Payment memory p) internal pure returns (bytes32) {
        return keccak256(abi.encode(keccak256('payment(uint256 paymentAmt,address paymentAddress)'), p.paymentAmt, p.paymentAddress));
    }

    function _orderHash(GolomTrader.Order memory o) internal pure returns (bytes32) {
        // all members are static, so encoding in two halves equals the contract's single abi.encode
        // (split only to avoid stack-too-deep without via-ir)
        bytes memory a = abi.encode(
            keccak256(
                'order(address collection,uint256 tokenId,address signer,uint256 orderType,uint256 totalAmt,payment exchange,payment prePayment,bool isERC721,uint256 tokenAmt,uint256 refererrAmt,bytes32 root,address reservedAddress,uint256 nonce,uint256 deadline)payment(uint256 paymentAmt,address paymentAddress)'
            ),
            o.collection,
            o.tokenId,
            o.signer,
            o.orderType,
            o.totalAmt,
            _hashPayment(o.exchange)
        );
        bytes memory b = abi.encode(
            _hashPayment(o.prePayment),
            o.isERC721,
            o.tokenAmt,
            o.refererrAmt,
            o.root,
            o.reservedAddress,
            o.nonce,
            o.deadline
        );
        return keccak256(abi.encodePacked(a, b));
    }

    // Builds and signs an ask (orderType 0) by `sellerPk`, with `exchangeAddr` as the exchange (0 payment).
    function _ask(uint256 sellerPk, uint256 price, address exchangeAddr) internal returns (GolomTrader.Order memory o) {
        address seller = vm.addr(sellerPk);
        uint256 id = nextNftId++;
        nft.mint(seller, id);
        vm.prank(seller);
        nft.setApprovalForAll(address(trader), true);
        o.collection = address(nft);
        o.tokenId = id;
        o.signer = seller;
        o.orderType = 0;
        o.totalAmt = price;
        o.exchange = GolomTrader.Payment(0, exchangeAddr);
        o.prePayment = GolomTrader.Payment(0, address(0xBEEF));
        o.isERC721 = true;
        o.tokenAmt = 1;
        o.nonce = trader.nonces(seller);
        o.deadline = type(uint256).max;
        bytes32 digest = keccak256(abi.encodePacked('\x19\x01', trader.EIP712_DOMAIN_TYPEHASH(), _orderHash(o)));
        (o.v, o.r, o.s) = vm.sign(sellerPk, digest);
    }

    function _fill(address buyer, GolomTrader.Order memory o) internal {
        vm.deal(buyer, buyer.balance + o.totalAmt);
        vm.prank(buyer);
        trader.fillAsk{value: o.totalAmt}(o, 1, address(0), GolomTrader.Payment(0, address(0)), buyer);
    }

    function _trade(uint256 sellerPk, uint256 price, address exchangeAddr, address buyer) internal {
        _fill(buyer, _ask(sellerPk, price, exchangeAddr));
    }
}

contract ReviewC_RewardDistributor is ReviewCBase {
    uint256 constant HONEST = 0x1111;
    uint256 constant ATTACKER = 0xA77;

    /// claim C-04
    /// After any period without trades (or after deployment later than startTime) the epoch counter lags
    /// wall-clock time by one epoch per missed day; each next trade opens a full new epoch, so one actor can
    /// open several epochs back to back in ONE block with dust trades and be the only fee payer in each,
    /// taking the whole trader + exchange emission of every one of them.
    function test_C04_catchUpEpochsCapturedInOneBlock() public {
        address attacker = vm.addr(ATTACKER);
        address honestEx = address(0xE1);
        // day 1 and day 2: normal trading
        vm.warp(START + 1);
        _trade(HONEST, 10 ether, honestEx, address(0xB1));
        vm.warp(START + 1 days + 1);
        _trade(HONEST, 10 ether, honestEx, address(0xB1));
        assertEq(rd.epoch(), 2);

        // 5 quiet days. Then, in a single block, the attacker makes 5 dust self-trades (fee = 1 wei each).
        vm.warp(START + 7 days + 1);
        uint256 blk = block.number;
        for (uint256 i = 0; i < 5; i++) {
            _trade(ATTACKER, 200, attacker, address(uint160(0xC0 + i)));
        }
        assertEq(rd.epoch(), 7, 'five epochs opened in one block');
        for (uint256 e = 3; e <= 7; e++) {
            assertEq(rd.epochBeginTime(e), blk);
            assertEq(rd.epochTotalFee(e), 1, 'attacker is sole fee payer');
        }
        // any later trade moves the epoch on so epoch 7 becomes claimable
        vm.warp(START + 8 days + 1);
        _trade(HONEST, 10 ether, honestEx, address(0xB1));

        uint256[] memory eps = new uint256[](5);
        for (uint256 i = 0; i < 5; i++) eps[i] = 3 + i;
        rd.traderClaim(attacker, eps);
        rd.exchangeClaim(attacker, eps);
        uint256 got = token.balanceOf(attacker);
        // the honest trader who paid 0.05 ETH x2 in fees over two real days
        uint256[] memory hEps = new uint256[](2);
        hEps[0] = 1;
        hEps[1] = 2;
        rd.traderClaim(vm.addr(HONEST), hEps);
        uint256 honestGot = token.balanceOf(vm.addr(HONEST));
        emit LogUint('attacker GOL for 5 wei of fees, one block', got);
        emit LogUint('honest   GOL for 0.1 ETH of fees, two days', honestGot);
        // the attacker received ~5 days of non-staker emission inside one block
        assertGt(got, 4 * 600000e18 * 99 / 100);
        assertGt(got, 2 * honestGot);
    }

    /// claim C-05
    /// At the 0 -> 1 transition epochTotalFee[0] is set to the WHOLE ETH balance, which already contains the
    /// fee F1 of the transition trade itself; that ETH is wrapped, and F1 is also counted in epochTotalFee[1].
    /// At every later transition weth.deposit{value: epochTotalFee[prev]} needs F1 more ETH than the contract
    /// holds from that epoch, so every trade whose own fee is < F1 reverts once the day rolls over: the market
    /// is frozen until somebody makes a trade with fee >= F1 or donates ETH.
    function test_C05_firstEpochFeeDoubleCountFreezesTrading() public {
        // a trade before startTime (epoch 0) - allowed and documented ("for epoch 0 all contract ETH balance
        // is converted to staker rewards")
        _trade(HONEST, 1 ether, address(0xE1), address(0xB1));
        // first trade after startTime is large: price 100 ETH, fee F1 = 0.5 ETH
        vm.warp(START + 1);
        _trade(HONEST, 100 ether, address(0xE1), address(0xB2));
        assertEq(rd.epoch(), 1);
        assertEq(rd.epochTotalFee(0), 0.005 ether + 0.5 ether, 'epoch-0 total swallowed F1');
        assertEq(rd.epochTotalFee(1), 0.5 ether, 'F1 counted again in epoch 1');
        assertEq(address(rd).balance, 0);

        // next day: ordinary trades of 1 ETH, 10 ETH, 99 ETH all revert
        vm.warp(START + 1 days + 1);
        uint256[3] memory prices = [uint256(1 ether), 10 ether, 99 ether];
        for (uint256 i = 0; i < 3; i++) {
            GolomTrader.Order memory o = _ask(HONEST, prices[i], address(0xE1));
            vm.deal(address(0xB3), prices[i]);
            vm.expectRevert();
            vm.prank(address(0xB3));
            trader.fillAsk{value: prices[i]}(o, 1, address(0), GolomTrader.Payment(0, address(0)), address(0xB3));
        }
        // still frozen a week later
        vm.warp(START + 8 days);
        GolomTrader.Order memory o2 = _ask(HONEST, 1 ether, address(0xE1));
        vm.deal(address(0xB3), 1 ether);
        vm.expectRevert();
        vm.prank(address(0xB3));
        trader.fillAsk{value: 1 ether}(o2, 1, address(0), GolomTrader.Payment(0, address(0)), address(0xB3));
        assertEq(rd.epoch(), 1);
    }

    /// claim C-06
    /// addVoteEscrow's first-set branch (ve == 0) assigns `pendingVoteEscrow` instead of the argument.
    /// pendingVoteEscrow is only written in the else branch, which needs ve != 0, so ve can NEVER become
    /// non-zero: every addVoteEscrow / executeAddVoteEscrow leaves it 0, multiStakerClaim reverts forever and
    /// all staker GOL rewards and all wrapped ETH fees stay locked in the distributor.
    function test_C06_veCanNeverBeSetStakerRewardsLocked() public {
        address veAddr = address(new VoteEscrow(address(token)));
        // trading produces staker-side value (pre-start fee, then epoch transitions wrap it to WETH)
        _trade(0x1111, 1 ether, address(0xE1), address(0xB1));
        vm.warp(START + 1);
        _trade(0x1111, 1 ether, address(0xE1), address(0xB1));
        assertGt(weth.balanceOf(address(rd)), 0, 'staker ETH fees wrapped');

        for (uint256 i = 0; i < 3; i++) {
            vm.prank(gov);
            rd.addVoteEscrow(veAddr);
            assertEq(address(rd.ve()), address(0), 've still unset');
            assertEq(rd.pendingVoteEscrow(), address(0), 'pending never written');
        }
        vm.warp(block.timestamp + 30 days);
        vm.prank(gov);
        rd.executeAddVoteEscrow();
        assertEq(address(rd.ve()), address(0), 'execute also leaves ve unset');

        uint256[] memory a = new uint256[](1);
        vm.expectRevert(bytes(' VE not added yet'));
        rd.multiStakerClaim(a, a);
    }

    /// claim C-07
    /// Once GOL supply passes 1e27 addFee returns early forever, but GolomTrader keeps sending the 0.5% protocol
    /// fee to the distributor on every trade. That ETH is never wrapped, never added to any epoch and the
    /// contract has no other way out for ETH: all protocol fees from then on are locked permanently.
    function test_C07_feesLockedAfterSupplyCap() public {
        vm.warp(START + 1);
        // ordinary operation: one trade per day (fee 0 keeps the loop cheap) until emissions pass 1e9 GOL
        uint256 d;
        while (token.totalSupply() <= 1_000_000_000e18) {
            vm.warp(START + 1 + d * 1 days);
            vm.prank(address(trader));
            rd.addFee([address(0xD1), address(0xD2)], 0);
            d++;
        }
        emit LogUint('days until cap', d);
        uint256 epochBefore = rd.epoch();
        uint256 balBefore = address(rd).balance;
        vm.warp(block.timestamp + 1 days);
        _trade(HONEST, 100 ether, address(0xE1), address(0xB1));
        vm.warp(block.timestamp + 1 days);
        _trade(HONEST, 100 ether, address(0xE1), address(0xB1));
        assertEq(rd.epoch(), epochBefore, 'no more epochs');
        assertEq(address(rd).balance - balBefore, 1 ether, '1 ETH of fees received');
        assertEq(rd.epochTotalFee(epochBefore), 0, 'fees not accounted to any epoch');
        assertEq(weth.balanceOf(address(rd)), 0, 'nothing wrapped for stakers');
    }
}

contract ReviewC_VoteEscrow is Test {
    GolomToken token;
    VoteEscrow ve;
    address alice = address(0xA11);
    address bob = address(0xB0B);

    function setUp() public {
        vm.roll(15_000_000);
        vm.warp(1659211200);
        token = new GolomToken(address(this));
        token.setMinter(address(this));
        token.executeSetMinter();
        ve = new VoteEscrow(address(token));
        token.mint(alice, 1_000_000e18);
        token.mint(bob, 1_000_000e18);
        vm.prank(alice);
        token.approve(address(ve), type(uint256).max);
        vm.prank(bob);
        token.approve(address(ve), type(uint256).max);
    }

    /// claim C-02
    /// The first delegation to any token reverts: _writeCheckpoint reads checkpoints[to][nCheckpoints - 1] with
    /// nCheckpoints == 0 (checked underflow). numCheckpoints can therefore never leave 0, so getPriorVotes is 0
    /// for every token forever and nobody can reach the governor's proposal threshold or quorum.
    function test_C02_firstDelegationAlwaysReverts() public {
        vm.prank(alice);
        uint256 a = ve.create_lock(500_000e18, 4 * 365 days);
        vm.prank(bob);
        uint256 b = ve.create_lock(500_000e18, 4 * 365 days);
        vm.roll(block.number + 1);
        vm.warp(block.timestamp + 12);

        vm.expectRevert(stdError.arithmeticError);
        vm.prank(alice);
        ve.delegate(a, a);
        vm.expectRevert(stdError.arithmeticError);
        vm.prank(alice);
        ve.delegate(a, b);
        assertEq(ve.numCheckpoints(a), 0);
        assertEq(ve.numCheckpoints(b), 0);
        vm.roll(block.number + 10);
        assertGt(ve.balanceOfAtNFT(a, block.number - 1), 100_000e18);
        assertEq(ve.getPriorVotes(a, block.number - 1), 0, 'lock has power but zero votes');

        // with the real VoteEscrow as vote source the governor cannot accept any proposal
        Timelock tl = new Timelock(address(this), 2 days);
        GovernorAlpha g = new GovernorAlpha(address(tl), address(ve), address(this), address(ve));
        address[] memory t = new address[](1);
        uint256[] memory v = new uint256[](1);
        string[] memory s = new string[](1);
        bytes[] memory c = new bytes[](1);
        t[0] = address(0x1);
        vm.expectRevert(bytes('GovernorAlpha::propose: proposer votes below proposal threshold'));
        vm.prank(alice);
        g.propose(a, t, v, s, c, 'x');
    }

    /// claim C-03
    /// VoteEscrow._transferFrom calls `this.removeDelegation(_tokenId)`, an external self-call whose
    /// msg.sender is the VoteEscrow contract, so `ownerOf(tokenId) == msg.sender` fails: every veNFT
    /// transferFrom / safeTransferFrom reverts, for owners and approved operators alike.
    function test_C03_veNFTTransfersAlwaysRevert() public {
        vm.prank(alice);
        uint256 a = ve.create_lock(1e18, 365 days);
        vm.expectRevert(bytes('VEDelegation: Not allowed'));
        vm.prank(alice);
        ve.transferFrom(alice, bob, a);
        vm.expectRevert(bytes('VEDelegation: Not allowed'));
        vm.prank(alice);
        ve.safeTransferFrom(alice, bob, a);
        vm.prank(alice);
        ve.approve(bob, a);
        vm.expectRevert(bytes('VEDelegation: Not allowed'));
        vm.prank(bob);
        ve.transferFrom(alice, bob, a);
        assertEq(ve.ownerOf(a), alice);
    }
}

contract ReviewC_Governor is Test {
    /// claim C-01
    /// The governor constructor seeds proposalLatestBlock with block.timestamp (~1.66e9) and queue() requires
    /// proposalLatestBlock < block.number (~1.5e7). A proposal that has passed can never be queued (for
    /// ~1.6e9 blocks), so no proposal can ever reach the Timelock: governance cannot execute anything.
    function test_C01_succeededProposalCanNeverBeQueued() public {
        vm.roll(15_000_000);
        vm.warp(1659211200);
        GolomToken token = new GolomToken(address(this));
        token.setMinter(address(this));
        token.executeSetMinter();
        VoteEscrow ve = new VoteEscrow(address(token));
        token.mint(address(this), 1e18);
        token.approve(address(ve), 1e18);
        uint256 id = ve.create_lock(1e18, 365 days);

        MockComp comp = new MockComp();
        address predicted = computeCreateAddress(address(this), vm.getNonce(address(this)) + 1);
        Timelock tl = new Timelock(predicted, 2 days);
        GovernorAlpha g = new GovernorAlpha(address(tl), address(comp), address(this), address(ve));
        assertEq(tl.admin(), address(g));

        address[] memory t = new address[](1);
        uint256[] memory v = new uint256[](1);
        string[] memory s = new string[](1);
        bytes[] memory c = new bytes[](1);
        t[0] = address(tl);
        s[0] = 'setDelay(uint256)';
        c[0] = abi.encode(3 days);
        uint256 pid = g.propose(id, t, v, s, c, 'raise delay');
        vm.roll(block.number + 2);
        g.castVote(id, pid, true);
        vm.roll(block.number + 17281);
        assertEq(uint256(g.state(pid)), 4, 'Succeeded');

        vm.expectRevert(bytes('cannot queue in same block'));
        g.queue(pid);
        // ten years of blocks later, still impossible
        vm.roll(block.number + 26_000_000);
        vm.warp(block.timestamp + 3650 days);
        vm.expectRevert(bytes('cannot queue in same block'));
        g.queue(pid);
    }
}
