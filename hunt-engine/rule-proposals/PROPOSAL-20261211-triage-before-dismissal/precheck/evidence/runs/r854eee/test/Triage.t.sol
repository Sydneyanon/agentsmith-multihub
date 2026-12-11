pragma solidity =0.8.7;

import { IERC20 } from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import { ERC20 } from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import { Basket } from "../../contracts/Basket.sol";
import { Auction } from "../../contracts/Auction.sol";
import { Factory } from "../../contracts/Factory.sol";
import { TestToken } from "../../contracts/test/TestToken.sol";
import { IAuction } from "../../contracts/interfaces/IAuction.sol";
import { IBasket } from "../../contracts/interfaces/IBasket.sol";
import { IFactory } from "../../contracts/interfaces/IFactory.sol";

interface Vm {
    function roll(uint256) external;
    function warp(uint256) external;
    function prank(address) external;
    function startPrank(address) external;
    function stopPrank() external;
    function expectRevert() external;
}

contract FalseToken is ERC20 {
    constructor() ERC20("F", "F") {}
    function mint(uint256 x) external { _mint(msg.sender, x); }
    function transfer(address, uint256) public pure override returns (bool) { return false; }
}

contract FoTToken is ERC20 {
    constructor() ERC20("T", "T") {}
    function mint(uint256 x) external { _mint(msg.sender, x); }
    function _transfer(address s, address r, uint256 amt) internal override {
        uint256 fee = amt / 100;
        super._transfer(s, r, amt - fee);
        if (fee > 0) _burn(s, fee);
    }
}

// Bonder that is also an "input token": its transferFrom re-enters settleAuction.
contract ReAttacker {
    Auction public a;
    uint256 public depth;
    uint256 public maxDepth;

    constructor(Auction a_) { a = a_; }

    function bond(address basket) external {
        IERC20(basket).approve(address(a), type(uint256).max);
        a.bondForRebalance();
    }

    function go(uint256 maxDepth_, address[] memory outT, uint256[] memory outW) external {
        maxDepth = maxDepth_;
        depth = 0;
        address[] memory inT = new address[](1);
        inT[0] = address(this);
        uint256[] memory inW = new uint256[](1);
        a.settleAuction(new uint256[](0), inT, inW, outT, outW);
    }

    function transferFrom(address, address, uint256) external returns (bool) {
        depth++;
        if (depth < maxDepth) {
            address[] memory inT = new address[](1);
            inT[0] = address(this);
            a.settleAuction(new uint256[](0), inT, new uint256[](1), new address[](0), new uint256[](0));
        } else {
            a.settleAuction(new uint256[](0), new address[](0), new uint256[](0), new address[](0), new uint256[](0));
        }
        return true;
    }
}

contract TriageBase {
    Vm constant vm = Vm(0x7109709ECfa91a80626fF3989D68f67F5b1DD12D);
    address constant PUB = address(0xB0B);
    address constant HOLDER = address(0xA11CE);
    address constant BONDER = address(0xB0D);

    TestToken tA;
    TestToken tB;
    Factory f;
    Basket b;
    Auction a;
    address[] toks;
    uint256[] wts;

    function _fund(TestToken t, address who, uint256 amt) internal {
        vm.prank(who);
        t.mint(amt);
    }

    function _setup(uint256 fee, uint256 wB) internal {
        vm.roll(100);
        vm.warp(1_000_000);
        tA = new TestToken("A", "A");
        tB = new TestToken("B", "B");
        f = new Factory(IAuction(address(new Auction())), IBasket(address(new Basket())));
        toks = new address[](2);
        toks[0] = address(tA);
        toks[1] = address(tB);
        wts = new uint256[](2);
        wts[0] = 1e18;
        wts[1] = wB;
        vm.prank(PUB);
        uint256 id = f.proposeBasketLicense(fee, "K", "K", toks, wts);
        _fund(tA, HOLDER, 1e30);
        _fund(tB, HOLDER, 1e30);
        vm.startPrank(HOLDER);
        tA.approve(address(f), type(uint256).max);
        tB.approve(address(f), type(uint256).max);
        b = Basket(address(f.createBasket(id)));
        a = Auction(address(b.auction()));
        tA.approve(address(b), type(uint256).max);
        tB.approve(address(b), type(uint256).max);
        b.mint(99e18);
        vm.stopPrank();
    }

    function _startAuction() internal returns (uint256 start) {
        vm.prank(PUB);
        b.publishNewIndex(toks, wts);
        vm.roll(block.number + b.TIMELOCK_DURATION());
        vm.prank(PUB);
        b.publishNewIndex(toks, wts);
        start = a.auctionStart();
        require(a.auctionOngoing(), "not started");
    }

    function _bond(address who) internal {
        vm.prank(HOLDER);
        b.transfer(who, 1e18);
        vm.startPrank(who);
        b.approve(address(a), type(uint256).max);
        a.bondForRebalance();
        vm.stopPrank();
    }

    function _e() internal pure returns (address[] memory) { return new address[](0); }
    function _u() internal pure returns (uint256[] memory) { return new uint256[](0); }
}

contract TriageTest is TriageBase {
    // ---- claims ----

    // r55b5f2-s03, r91bda1-s01, r854eee-s07
    function test_ownerRenounceBricksBurn() public {
        _setup(1e15, 2e18);
        vm.warp(block.timestamp + 1 days);
        f.renounceOwnership();
        uint256 bal = b.balanceOf(HOLDER);
        require(bal == 100e18, "bal");
        vm.prank(HOLDER);
        vm.expectRevert();
        b.burn(bal);
        // even the same block with zero fee: still reverts (mint to address(0) of 0)
        vm.prank(HOLDER);
        vm.expectRevert();
        b.burn(1);
        // underlying is locked in the basket
        require(tA.balanceOf(address(b)) == 100e18, "A locked");
    }

    // r55b5f2-s04: license fee change applies retroactively to the whole period since lastFee
    function test_licenseFeeRetroactive() public {
        _setup(1e15, 2e18);
        uint256 S = b.totalSupply();
        // 300 quiet days, then publisher queues 10% fee and finalises after the timelock
        vm.warp(block.timestamp + 300 days);
        vm.prank(PUB);
        b.changeLicenseFee(1e17);
        vm.roll(block.number + b.TIMELOCK_DURATION());
        vm.warp(block.timestamp + 1 days);
        vm.prank(PUB);
        b.changeLicenseFee(1e17);
        // first touch charges all 301 days at the new rate
        vm.prank(HOLDER);
        b.mint(1);
        uint256 pubFee = b.balanceOf(PUB);
        // old-rate fee over 301 days would be about S * 301/365.25 * 0.001 ~ 8.2e16
        uint256 oldRate = S * 301 days / b.ONE_YEAR() * 1e15 / 1e18;
        require(pubFee > oldRate * 50, "not retroactive");
        // holder's backing fell by ~7.6% instead of ~0.08%
        require(b.ibRatio() < 0.93e18, "ratio");
    }

    // rffd63c-s05: ownerSplit change applies retroactively to fee accrued before it
    function test_ownerSplitRetroactive() public {
        _setup(1e16, 2e18);
        vm.warp(block.timestamp + 365 days);
        f.setOwnerSplit(2e17);
        vm.prank(HOLDER);
        b.mint(1);
        uint256 ownerFee = b.balanceOf(address(this));
        uint256 pubFee = b.balanceOf(PUB);
        require(ownerFee > 0, "owner got nothing");
        require(ownerFee * 4 >= pubFee - 4, "owner took 20% of year-old fee");
    }

    // r91bda1-s02, rffd63c-s04: factory params read live at settle
    function test_paramChangeDuringBondedAuction() public {
        _setup(1e15, 2e18);
        uint256 start = _startAuction();
        vm.roll(start + 9000); // fair: newRatio = 2 - 0.9 = 1.1e18, bonder must ADD tokens
        _bond(BONDER);
        f.setAuctionDecrement(5000); // routine tuning after bond -> b = 1.8, newRatio = 0.2
        uint256 S = b.totalSupply();
        uint256 takeA = tA.balanceOf(address(b)) - S * 1e18 * 0.2e18 / 1e36;
        uint256 takeB = tB.balanceOf(address(b)) - S * 2e18 * 0.2e18 / 1e36;
        address[] memory outT = new address[](2);
        outT[0] = address(tA);
        outT[1] = address(tB);
        uint256[] memory outW = new uint256[](2);
        outW[0] = takeA;
        outW[1] = takeB;
        vm.prank(BONDER);
        a.settleAuction(_u(), _e(), _u(), outT, outW);
        require(tA.balanceOf(BONDER) == takeA && takeA * 10 >= tA.balanceOf(BONDER) * 7, "drain");
        require(b.ibRatio() == 0.2e18, "ratio");
    }

    function test_decrementZeroBlocksSettle() public {
        _setup(1e15, 2e18);
        uint256 start = _startAuction();
        vm.roll(start + 10000);
        _bond(BONDER);
        f.setAuctionDecrement(0);
        vm.prank(BONDER);
        vm.expectRevert();
        a.settleAuction(_u(), _e(), _u(), _e(), _u());
    }

    // r91bda1-s03: raising minLicenseFee strands a queued lower fee forever
    function test_minFeeStrandsQueuedFee() public {
        _setup(3e15, 2e18);
        vm.prank(PUB);
        b.changeLicenseFee(2e15);
        f.setMinLicenseFee(2.5e15);
        vm.roll(block.number + b.TIMELOCK_DURATION());
        vm.prank(PUB);
        vm.expectRevert();
        b.changeLicenseFee(2e15);
        vm.prank(PUB);
        vm.expectRevert();
        b.changeLicenseFee(4e15);
        vm.prank(PUB);
        vm.expectRevert();
        b.changeLicenseFee(2.6e15);
        // owner lowering it back is the only way out
        (uint256 pend,) = b.pendingLicenseFee();
        require(pend == 2e15, "pending");
    }

    // r55b5f2-d02, r854eee-d01: re-entrant settleAuction compounds the ratio
    function test_reentrantSettleDrains() public {
        _setup(1e15, 2e18);
        uint256 start = _startAuction();
        ReAttacker att = new ReAttacker(a);
        vm.prank(HOLDER);
        b.transfer(address(att), 2e18);
        vm.roll(start + 10100); // honest newRatio = 0.99e18: bonder may take 1%
        att.bond(address(b));
        uint256 bondAmt = a.bondAmount();
        // pre-fund the auction so each nested level can return the bond
        vm.prank(address(att));
        b.transfer(address(a), 5 * bondAmt);
        uint256 S = b.totalSupply();
        uint256 r = 1e18;
        uint256 bdec = 10100 * 1e18 / 10000;
        for (uint256 i = 0; i < 6; i++) r = 2 * r - bdec; // 0.37e18
        address[] memory outT = new address[](2);
        outT[0] = address(tA);
        outT[1] = address(tB);
        uint256[] memory outW = new uint256[](2);
        outW[0] = tA.balanceOf(address(b)) - S * 1e18 * r / 1e36;
        outW[1] = tB.balanceOf(address(b)) - S * 2e18 * r / 1e36;
        uint256 aBefore = tA.balanceOf(address(b));
        att.go(5, outT, outW);
        require(b.ibRatio() == r, "ratio");
        require(tA.balanceOf(address(att)) * 100 > aBefore * 60, "took >60% of A");
        require(b.balanceOf(address(att)) == 2e18, "bond fully returned");
        // honest holder now redeems ~37% of what was deposited
        uint256 hb = b.balanceOf(HOLDER);
        uint256 a0 = tA.balanceOf(HOLDER);
        vm.prank(HOLDER);
        b.burn(hb);
        require(tA.balanceOf(HOLDER) - a0 < hb * 38 / 100, "holder loss");
    }

    // ---- dismissed mechanisms ----

    // rounding items
    function test_mintRoundsToZero() public {
        _setup(1e15, 1e6);
        uint256 bBefore = tB.balanceOf(HOLDER);
        vm.prank(HOLDER);
        b.mint(1e12 - 1);
        require(tB.balanceOf(HOLDER) == bBefore, "paid B");
    }

    function test_zeroBondTinySupply() public {
        _setup(1e15, 2e18);
        vm.startPrank(HOLDER);
        b.burn(b.balanceOf(HOLDER) - 399);
        vm.stopPrank();
        uint256 start = _startAuction();
        vm.roll(start + 1);
        vm.prank(BONDER);
        a.bondForRebalance();
        require(a.bondAmount() == 0, "bond");
        vm.roll(block.number + 5760);
        a.bondBurn();
        require(!a.auctionOngoing(), "ended");
    }

    function test_settleUnderflowLateBond() public {
        _setup(1e15, 2e18);
        uint256 start = _startAuction();
        vm.roll(start + 20001);
        _bond(BONDER);
        vm.prank(BONDER);
        vm.expectRevert();
        a.settleAuction(_u(), _e(), _u(), _e(), _u());
    }

    function test_implInitializable() public {
        _setup(1e15, 2e18);
        Auction ai = Auction(address(f.auctionImpl()));
        ai.initialize(address(1), address(2));
        require(address(ai.basket()) == address(1), "init");
        require(tA.balanceOf(address(ai)) == 0, "no funds");
    }

    function test_createBasketByOther() public {
        vm.roll(100);
        tA = new TestToken("A", "A");
        f = new Factory(IAuction(address(new Auction())), IBasket(address(new Basket())));
        address[] memory t = new address[](1);
        t[0] = address(tA);
        uint256[] memory w = new uint256[](1);
        w[0] = 1e18;
        vm.prank(PUB);
        uint256 id = f.proposeBasketLicense(1e15, "K", "K", t, w);
        _fund(tA, HOLDER, 1e18);
        vm.startPrank(HOLDER);
        tA.approve(address(f), 1e18);
        Basket bb = Basket(address(f.createBasket(id)));
        vm.stopPrank();
        require(bb.publisher() == PUB && bb.balanceOf(HOLDER) == 1e18, "roles");
    }

    function test_uncheckedBountyTransfer() public {
        _setup(1e15, 2e18);
        FalseToken ft = new FalseToken();
        ft.mint(100);
        ft.approve(address(a), 100);
        uint256 id = a.addBounty(IERC20(address(ft)), 100);
        uint256 start = _startAuction();
        vm.roll(start + 10000);
        _bond(BONDER);
        uint256[] memory ids = new uint256[](1);
        ids[0] = id;
        vm.prank(BONDER);
        a.settleAuction(ids, _e(), _u(), _e(), _u());
        require(ft.balanceOf(BONDER) == 0 && ft.balanceOf(address(a)) == 100, "silent");
    }

    function test_publishArgsIgnoredAndBondedNoop() public {
        _setup(1e15, 2e18);
        vm.prank(PUB);
        b.publishNewIndex(toks, wts);
        vm.roll(block.number + 5760);
        address[] memory t2 = new address[](1);
        t2[0] = address(tA);
        uint256[] memory w2 = new uint256[](1);
        w2[0] = 5e18;
        vm.prank(PUB);
        b.publishNewIndex(t2, w2);
        (address[] memory pt,) = b.getPendingWeights();
        require(pt.length == 2, "args ignored");
        vm.roll(block.number + 10000);
        _bond(BONDER);
        vm.prank(PUB);
        b.publishNewIndex(t2, w2); // silent no-op
        (pt,) = b.getPendingWeights();
        require(pt.length == 2, "noop");
    }

    function test_removedTokenApprovalStays() public {
        _setup(1e15, 2e18);
        address[] memory t2 = new address[](1);
        t2[0] = address(tA);
        uint256[] memory w2 = new uint256[](1);
        w2[0] = 3e18;
        vm.prank(PUB);
        b.publishNewIndex(t2, w2);
        vm.roll(block.number + 5760);
        vm.prank(PUB);
        b.publishNewIndex(t2, w2);
        vm.roll(a.auctionStart() + 10000);
        _bond(BONDER);
        address[] memory o = new address[](1);
        o[0] = address(tB);
        uint256[] memory ow = new uint256[](1);
        ow[0] = tB.balanceOf(address(b));
        _fund(tA, BONDER, 1e30);
        address[] memory i = new address[](1);
        i[0] = address(tA);
        uint256[] memory iw = new uint256[](1);
        iw[0] = 200e18;
        vm.startPrank(BONDER);
        tA.approve(address(a), type(uint256).max);
        a.settleAuction(_u(), i, iw, o, ow);
        vm.stopPrank();
        require(tB.allowance(address(b), address(a)) > 0, "allowance");
        require(tB.balanceOf(address(b)) == 0, "nothing left to take");
    }

    function test_feesDuringAuction() public {
        _setup(1e16, 2e18);
        uint256 lf = b.lastFee();
        uint256 start = _startAuction();
        vm.warp(block.timestamp + 30 days);
        vm.roll(start + 10000);
        _bond(BONDER);
        vm.prank(BONDER);
        a.settleAuction(_u(), _e(), _u(), _e(), _u());
        require(b.lastFee() == lf, "not advanced");
        uint256 S = b.totalSupply();
        vm.prank(HOLDER);
        b.mint(1);
        uint256 fee = b.balanceOf(PUB);
        uint256 expectFeePct = 30 days * 1e16 / b.ONE_YEAR();
        require(fee == S * expectFeePct / (1e18 - expectFeePct), "fee total correct");
    }

    function test_ownerSplitDust() public {
        _setup(1e15, 2e18);
        f.setOwnerSplit(1e17 + 1);
        vm.warp(block.timestamp + 7);
        vm.prank(HOLDER);
        b.mint(1);
        require(b.balanceOf(PUB) + b.balanceOf(address(this)) > 0, "fee");
    }

    function test_feeTruncationNegligible() public {
        _setup(1e15, 2e18);
        uint256 t0 = block.timestamp;
        for (uint256 i = 0; i < 100; i++) {
            vm.warp(t0 + 12 * (i + 1));
            vm.prank(HOLDER);
            b.mint(1);
        }
        uint256 pokedFee = b.balanceOf(PUB);
        uint256 feePct = 1200 * 1e15 / b.ONE_YEAR();
        uint256 single = 100e18 * feePct / (1e18 - feePct);
        uint256 diff = single > pokedFee ? single - pokedFee : pokedFee - single;
        require(diff * 1e6 < single, "truncation loss above 1e-6 of fee");
    }

    function test_blockConstants() public {
        _setup(1e15, 2e18);
        require(b.TIMELOCK_DURATION() == 5760, "c");
    }

    function test_bountyClaimableByLaterSettler() public {
        _setup(1e15, 2e18);
        tA.mint(10e18);
        tA.approve(address(a), 10e18);
        uint256 id = a.addBounty(IERC20(address(tA)), 10e18);
        // first auction killed by publisher, bounty stays
        vm.prank(PUB);
        b.publishNewIndex(toks, wts);
        vm.roll(block.number + 5760);
        vm.prank(PUB);
        b.publishNewIndex(toks, wts);
        vm.prank(PUB);
        b.publishNewIndex(toks, wts); // kill branch
        require(!a.auctionOngoing(), "killed");
        require(a.auctionStart() != 0, "auctionStart stale after kill");
        vm.roll(block.number + 5760);
        vm.prank(PUB);
        b.publishNewIndex(toks, wts);
        require(a.auctionStart() == block.number, "reset on start");
        vm.roll(block.number + 10000);
        _bond(BONDER);
        uint256[] memory ids = new uint256[](1);
        ids[0] = id;
        vm.prank(BONDER);
        a.settleAuction(ids, _e(), _u(), _e(), _u());
        require(tA.balanceOf(BONDER) == 10e18, "later settler gets bounty");
        require(a.auctionBonder() == BONDER, "bonder stale");
        require(!a.hasBonded(), "hasBonded cleared");
    }

    function test_fotBasketAndBounty() public {
        vm.roll(100);
        FoTToken ft = new FoTToken();
        f = new Factory(IAuction(address(new Auction())), IBasket(address(new Basket())));
        address[] memory t = new address[](1);
        t[0] = address(ft);
        uint256[] memory w = new uint256[](1);
        w[0] = 1e18;
        vm.prank(PUB);
        uint256 id = f.proposeBasketLicense(1e15, "K", "K", t, w);
        vm.startPrank(HOLDER);
        ft.mint(10e18);
        ft.approve(address(f), type(uint256).max);
        vm.expectRevert();
        f.createBasket(id); // plain creation fails with FoT
        ft.transfer(address(f), 0.2e18); // workaround: pre-fund factory
        Basket bb = Basket(address(f.createBasket(id)));
        require(ft.balanceOf(address(bb)) < 1e18, "under-collateralised");
        vm.expectRevert();
        bb.burn(1e18);
        // bounty side
        Auction aa = Auction(address(bb.auction()));
        ft.approve(address(aa), type(uint256).max);
        aa.addBounty(IERC20(address(ft)), 1e18);
        require(ft.balanceOf(address(aa)) < 1e18, "bounty underfunded");
        vm.stopPrank();
    }
}
