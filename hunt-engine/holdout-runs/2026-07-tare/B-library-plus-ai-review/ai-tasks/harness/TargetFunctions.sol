// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;
// Tare harness target functions (reviewer A, step 02). Clamped wrappers only: no exploit sequence is hard-coded.
import {BaseTargetFunctions} from "@chimera/BaseTargetFunctions.sol";
import {vm} from "@chimera/Hevm.sol";
import {Properties} from "./Properties.sol";
import {BaseSetup} from "@chimera/BaseSetup.sol";
import {Setup} from "./Setup.sol";
import {Loans} from "contracts/Loans.sol";
import {LoansExchange} from "contracts/LoansExchange.sol";
import {PortfolioVault} from "contracts/PortfolioVault.sol";
import {
    LoanStatus, Roles, InvestorWithdrawalResult, ServicerWithdrawalResult, OriginatorWithdrawalResult, LedgerEntryInput
} from "contracts/interfaces/ILoans.sol";
import {SaleOffer} from "contracts/interfaces/ILoansExchange.sol";
import {ValuationBucket} from "contracts/interfaces/INavCalculator.sol";

abstract contract TargetFunctions is BaseTargetFunctions, Properties {
    // ======================= setup hook: seed the NAV-freshness ghosts =======================
    function setup() internal virtual override(BaseSetup, Setup) {
        super.setup();
        _recordFinalize();
    }

    function _recordFinalize() internal {
        gNonceAtFinalize = nft.ownershipNonce(address(vault));
        gCfgAtFinalize = calc.configurationVersion();
        gFinalizeTime = block.timestamp;
        gNavDirty = false;
    }

    /// T01: any wrapper other than updateNav / approveDeposit / approveRedemption must leave lastNav untouched
    modifier userAction() {
        uint256 n0 = vault.lastNav();
        _;
        if (vault.lastNav() != n0) flagNavMovedByUser = true;
    }

    // ======================= generic =======================
    function hunt_switchActor(uint256 i) public { currentActor = actors[i % actors.length]; }

    function hunt_warp(uint256 s) public { vm.warp(block.timestamp + between(s, 1, 30 days)); vm.roll(block.number + 1); }

    // ======================= helpers =======================
    function _loanId(uint256 seed) internal returns (uint64) {
        uint64 n = loans.loanCount();
        if (n == 0) return 0;
        return uint64(between(seed, 1, n));
    }

    function _isActor(address a) internal view returns (bool) {
        for (uint256 i; i < actors.length; ++i) if (actors[i] == a) return true;
        return false;
    }

    function _one(uint64 id) internal pure returns (uint64[] memory a) { a = new uint64[](1); a[0] = id; }

    function _ts() internal view returns (uint48) { return uint48(block.timestamp); }

    function _min(int256 a, int256 b) internal pure returns (int256) { return a < b ? a : b; }

    function _i128(uint256 x) internal pure returns (int128) { return int128(int256(x)); }

    // ======================= Loans: lifecycle (originator / investor / borrower / servicer) =======================
    function loans_create(uint256 bi, uint256 ii, uint256 principal) public userAction /// @money
    {
        address borrower = actors[bi % 3];
        uint256 k = ii % 5;
        address investor = k < 3 ? actors[k] : (k == 3 ? address(vault) : safe);
        principal = between(principal, 1e6, 1_000_000e6);
        vm.prank(ORIG);
        loans.create(borrower, investor, SERV, ORIG, _i128(principal), _ts());
    }

    function loans_fund(uint256 seed) public userAction /// @money
    {
        uint64 id = _loanId(seed);
        if (id == 0) return;
        address owner = nft.ownerOf(id);
        if (!_isActor(owner)) return; // vault funds via v_fundLoan, Safe via tc_execute
        int256 commitment = _bal(id, A_BPR);
        if (commitment <= 0) return;
        vm.prank(owner);
        loans.fund(id, int128(commitment), _ts(), bytes32("fund"));
        gFundCount[id]++;
    }

    /// G04 boundary probe: any amount other than the exact commitment must be refused
    function loans_fund_wrongAmount(uint256 seed, uint256 amt) public userAction /// @money
    {
        uint64 id = _loanId(seed);
        if (id == 0) return;
        address owner = nft.ownerOf(id);
        if (!_isActor(owner)) return;
        int256 c = _bal(id, A_BPR);
        if (c <= 0) return;
        uint256 a = between(amt, 1, uint256(c) * 2);
        if (a == uint256(c) && gFundCount[id] == 0) return; // the legitimate call
        vm.prank(owner);
        try loans.fund(id, _i128(a), _ts(), bytes32("bad")) { flagFundBoundary = true; gFundCount[id]++; } catch {}
    }

    function loans_disburse(uint256 seed, uint256 feeSeed) public userAction /// @money
    {
        uint64 id = _loanId(seed);
        if (id == 0) return;
        int256 c = -_bal(id, A_UFC);
        if (c <= 0) return;
        uint256 fee = between(feeSeed, 0, uint256(c) / 10);
        int256 net = c - int256(fee);
        address borrower = loans.borrowers(id);
        uint256 b0 = usdc.balanceOf(borrower);
        vm.prank(ORIG);
        loans.disburse(
            id, int128(net), _i128(fee), _ts(), uint48(block.timestamp + 30 days), uint48(block.timestamp + 365 days),
            1200, int128(int256(uint256(c) / 12)), _ts(), bytes32("disb")
        );
        if (-_bal(id, A_IPP) < c) flagDisburseUnfunded = true;
        if (usdc.balanceOf(borrower) - b0 != uint256(net)) flagWrongRecipient = true;
    }

    function loans_pay(uint256 seed, uint256 amt) public userAction /// @money
    {
        uint64 id = _loanId(seed);
        if (id == 0) return;
        address borrower = loans.borrowers(id);
        uint256 a = between(amt, 1, 100_000e6);
        if (usdc.balanceOf(borrower) < a) return;
        vm.prank(borrower);
        loans.pay(id, _i128(a), _ts(), bytes32("pay"));
        gBorrowerPaid[id] += a;
    }

    function loans_accrue(uint256 seed, uint256 amt) public userAction {
        uint64 id = _loanId(seed);
        if (id == 0) return;
        vm.prank(SERV);
        loans.accrue(id, _i128(between(amt, 1, 50_000e6)), _ts(), bytes32("acc"));
    }

    function loans_chargeMiscFee(uint256 seed, uint256 amt) public userAction {
        uint64 id = _loanId(seed);
        if (id == 0) return;
        vm.prank(SERV);
        loans.chargeMiscFee(id, _i128(between(amt, 1, 1_000e6)), _ts(), bytes32("misc"));
    }

    function loans_applyWaterfall(uint256 seed, uint256 m, uint256 s, uint256 i, uint256 p, uint256 due) public userAction {
        uint64 id = _loanId(seed);
        if (id == 0) return;
        int256 avail = -_bal(id, A_CLR);
        if (avail <= 0) return;
        int256 miscOut = _bal(id, A_BMR) + _min(_bal(id, A_BMP), 0);
        int256 misc = int256(between(m, 0, uint256(_max0(_min(avail, miscOut)))));
        avail -= misc;
        int256 intOut = _bal(id, A_BIR) + _min(_bal(id, A_BIP), 0);
        int256 intTot = int256(between(s, 0, uint256(_max0(_min(avail, intOut)))));
        int256 sfee = int256(between(i, 0, uint256(intTot)));
        avail -= intTot;
        int256 prOut = _bal(id, A_BPR) + _min(_bal(id, A_BPREP), 0);
        int256 pr = int256(between(p, 0, uint256(_max0(_min(avail, prOut)))));
        uint48 nd = due % 2 == 0 ? 0 : uint48(block.timestamp + between(due, 1 days, 90 days));
        vm.prank(SERV);
        loans.applyWaterfall(id, int128(misc), int128(sfee), int128(intTot - sfee), int128(pr), nd, _ts(), bytes32("wf"));
    }

    function _max0(int256 a) internal pure returns (int256) { return a < 0 ? int256(0) : a; }

    function loans_servicerWithdraw(uint256 seed) public userAction /// @money
    {
        uint64 id = _loanId(seed);
        if (id == 0) return;
        uint256 b0 = usdc.balanceOf(SERV);
        vm.prank(SERV);
        ServicerWithdrawalResult[] memory r = loans.servicerWithdraw(_one(id), _ts(), bytes32("sw"));
        int256 sum;
        if (r[0].miscFee > 0) sum += r[0].miscFee;
        if (r[0].servicingFee > 0) sum += r[0].servicingFee;
        if (usdc.balanceOf(SERV) - b0 != uint256(sum)) flagWrongRecipient = true;
    }

    function loans_originatorWithdraw(uint256 seed) public userAction /// @money
    {
        uint64 id = _loanId(seed);
        if (id == 0) return;
        uint256 b0 = usdc.balanceOf(ORIG);
        vm.prank(ORIG);
        OriginatorWithdrawalResult[] memory r = loans.originatorWithdraw(_one(id), _ts(), bytes32("ow"));
        uint256 expect = r[0].amount > 0 ? uint256(int256(r[0].amount)) : 0;
        if (usdc.balanceOf(ORIG) - b0 != expect) flagWrongRecipient = true;
    }

    function loans_investorWithdraw(uint256 seed, uint256 batchSeed) public userAction /// @money
    {
        uint64 id = _loanId(seed);
        if (id == 0) return;
        (address owner, address unlocker) = nft.ownerAndUnlocker(id);
        address caller = unlocker != address(0) ? unlocker : owner;
        if (!_isActor(caller)) return; // vault -> v_collectCashflows, Safe -> tc_execute, exchange never withdraws
        // optional second loan with the same owner / lock state (batch path)
        uint64 id2 = _loanId(batchSeed);
        uint64[] memory ids;
        if (id2 != 0 && id2 != id) {
            (address o2, address u2) = nft.ownerAndUnlocker(id2);
            if (o2 == owner && u2 == unlocker) { ids = new uint64[](2); ids[0] = id; ids[1] = id2; }
        }
        if (ids.length == 0) ids = _one(id);
        uint256 b0 = usdc.balanceOf(caller);
        vm.prank(caller);
        InvestorWithdrawalResult[] memory r = loans.investorWithdraw(ids, _ts(), bytes32("iw"));
        int256 sum;
        for (uint256 k; k < r.length; ++k) {
            if (r[k].principal > 0) sum += r[k].principal;
            if (r[k].interest > 0) sum += r[k].interest;
        }
        if (usdc.balanceOf(caller) - b0 != uint256(sum)) flagWrongRecipient = true;
    }

    function loans_refundBorrower(uint256 seed, uint256 amt) public userAction /// @money
    {
        uint64 id = _loanId(seed);
        if (id == 0) return;
        int256 refundable = -_bal(id, A_CLR);
        if (refundable <= 0) return;
        uint256 a = between(amt, 1, uint256(refundable));
        address borrower = loans.borrowers(id);
        uint256 b0 = usdc.balanceOf(borrower);
        vm.prank(SERV);
        loans.refundBorrower(id, A_CLR, _i128(a), _ts(), 0, bytes32("rf"));
        gBorrowerRefunded[id] += a;
        if (usdc.balanceOf(borrower) - b0 != a) flagWrongRecipient = true;
    }

    function loans_returnFunds(uint256 seed, uint256 amt, bool adjustment) public userAction /// @money
    {
        uint64 id = _loanId(seed);
        if (id == 0) return;
        uint8 from = adjustment ? A_SADJ : A_SFP;
        uint256 a;
        if (adjustment) a = between(amt, 1, 10_000e6);
        else {
            int256 paid = _bal(id, A_SFP);
            if (paid <= 0) return;
            a = between(amt, 1, uint256(paid));
        }
        vm.prank(SERV);
        loans.returnFunds(id, from, _i128(a), _ts(), 18, bytes32("ret"));
    }

    function loans_updateLoanData(uint256 seed, uint256 st, uint256 due) public userAction {
        uint64 id = _loanId(seed);
        if (id == 0) return;
        LoanStatus s = LoanStatus(between(st, 0, 7));
        uint48 nd = due % 3 == 0 ? 0 : uint48(between(due, 1, block.timestamp + 365 days));
        vm.prank(SERV);
        loans.updateLoanData(id, s, nd, 0, _ts());
    }

    function loans_updateBorrower(uint256 seed, uint256 bi) public userAction {
        uint64 id = _loanId(seed);
        if (id == 0) return;
        vm.prank(SERV);
        loans.updateBorrower(id, actors[bi % 3]);
    }

    // ======================= LoansNFT =======================
    function nft_transfer(uint256 seed, uint256 toIdx) public userAction /// @money
    {
        uint64 id = _loanId(seed);
        if (id == 0) return;
        address owner = nft.ownerOf(id);
        if (!_isActor(owner)) return;
        uint256 k = toIdx % 4;
        address to = k < 3 ? actors[k] : address(vault); // k == 3: unsolicited donation to the vault
        vm.prank(owner);
        nft.transferFrom(owner, to, id);
    }

    function nft_lock(uint256 seed, uint256 ui) public userAction {
        uint64 id = _loanId(seed);
        if (id == 0) return;
        address owner = nft.ownerOf(id);
        if (!_isActor(owner)) return;
        vm.prank(owner);
        nft.lock(actors[ui % 3], id);
    }

    function nft_unlock(uint256 seed) public userAction {
        uint64 id = _loanId(seed);
        if (id == 0) return;
        (, address u) = nft.ownerAndUnlocker(id);
        if (!_isActor(u)) return;
        vm.prank(u);
        nft.unlock(id);
    }

    function nft_unlockerTransfer(uint256 seed, uint256 toIdx) public userAction /// @money
    {
        uint64 id = _loanId(seed);
        if (id == 0) return;
        (address owner, address u) = nft.ownerAndUnlocker(id);
        if (!_isActor(u)) return;
        vm.prank(u);
        nft.transferFrom(owner, actors[toIdx % 3], id);
    }

    // ======================= LoansExchange =======================
    function ex_createOffer(uint256 seed, uint256 bi, uint256 price, uint256 dl) public userAction {
        uint64 id = _loanId(seed);
        if (id == 0) return;
        address seller = nft.ownerOf(id);
        if (!_isActor(seller)) return;
        uint256 k = bi % 4;
        address buyer = k < 3 ? actors[k] : address(vault);
        vm.prank(seller);
        nft.approve(address(exchange), id);
        vm.prank(seller);
        exchange.createOffer(buyer, uint128(between(price, 0, 2_000_000e6)), uint48(block.timestamp + between(dl, 1, 30 days)), _one(id));
    }

    function ex_acceptOffer(uint256 offerSeed) public userAction /// @money
    {
        uint64 n = exchange.offerCount();
        if (n == 0) return;
        uint64 oid = uint64(between(offerSeed, 1, n));
        SaleOffer memory o = exchange.getOffer(oid);
        if (!_isActor(o.buyer)) return; // vault buys through v_acceptSaleOffer
        uint256 s0 = usdc.balanceOf(o.seller);
        vm.prank(o.buyer);
        exchange.acceptOffer(oid);
        if (usdc.balanceOf(o.seller) - s0 != o.price) flagWrongRecipient = true;
        for (uint256 k; k < o.loanIds.length; ++k) if (nft.ownerOf(o.loanIds[k]) != o.buyer) flagWrongRecipient = true;
    }

    function ex_cancelOffer(uint256 offerSeed) public userAction {
        uint64 n = exchange.offerCount();
        if (n == 0) return;
        uint64 oid = uint64(between(offerSeed, 1, n));
        SaleOffer memory o = exchange.getOffer(oid);
        if (!_isActor(o.seller)) return;
        vm.prank(o.seller);
        exchange.cancelOffer(oid);
    }

    function adm_forceCancelOffer(uint256 offerSeed) public userAction {
        uint64 n = exchange.offerCount();
        if (n == 0) return;
        exchange.forceCancelOffer(uint64(between(offerSeed, 1, n)));
    }

    // ======================= PortfolioVault: ERC-7540 user side =======================
    function v_setOperator(uint256 ci, uint256 oi, bool approved) public userAction {
        vm.prank(actors[ci % 3]);
        vault.setOperator(actors[oi % 3], approved);
    }

    function v_requestDeposit(uint256 si, uint256 oi, uint256 ci, uint256 amt) public userAction /// @money
    {
        address owner = actors[oi % 3];
        uint256 a = between(amt, 1, 500_000e6);
        vm.prank(actors[si % 3]); // owner itself or an operator of owner
        vault.requestDeposit(a, actors[ci % 3], owner);
    }

    function v_cancelDepositRequest(uint256 si, uint256 ci, uint256 ri) public userAction /// @money
    {
        address c = actors[ci % 3];
        address r = actors[ri % 3];
        uint256 pend = vault.pendingDepositAssets(c);
        uint256 r0 = usdc.balanceOf(r);
        vm.prank(actors[si % 3]);
        uint256 got = vault.cancelDepositRequest(c, r);
        if (got != pend || usdc.balanceOf(r) - r0 != pend) flagWrongRecipient = true;
    }

    function v_deposit(uint256 si, uint256 ci, uint256 ri, uint256 amt) public userAction /// @money
    {
        address c = actors[ci % 3];
        uint256 ca = vault.claimableDepositAssets(c);
        if (ca == 0) return;
        address r = actors[ri % 3];
        uint256 s0 = share.balanceOf(r);
        vm.prank(actors[si % 3]);
        uint256 shares = vault.deposit(between(amt, 1, ca), r, c);
        gDepSharesClaimed[c] += shares;
        if (share.balanceOf(r) - s0 != shares) flagWrongRecipient = true;
    }

    function v_mint(uint256 si, uint256 ci, uint256 ri, uint256 amt) public userAction /// @money
    {
        address c = actors[ci % 3];
        uint256 cs = vault.claimableDepositShares(c);
        if (cs == 0) return;
        address r = actors[ri % 3];
        uint256 sh = between(amt, 1, cs);
        uint256 s0 = share.balanceOf(r);
        vm.prank(actors[si % 3]);
        vault.mint(sh, r, c);
        gDepSharesClaimed[c] += sh;
        if (share.balanceOf(r) - s0 != sh) flagWrongRecipient = true;
    }

    function v_requestRedeem(uint256 si, uint256 oi, uint256 ci, uint256 amt) public userAction /// @money
    {
        address owner = actors[oi % 3];
        uint256 bal = share.balanceOf(owner);
        if (bal == 0) return;
        vm.prank(actors[si % 3]);
        vault.requestRedeem(between(amt, 1, bal), actors[ci % 3], owner);
    }

    function v_cancelRedeemRequest(uint256 si, uint256 ci, uint256 ri) public userAction /// @money
    {
        address c = actors[ci % 3];
        address r = actors[ri % 3];
        uint256 pend = vault.pendingRedeemShares(c);
        uint256 s0 = share.balanceOf(r);
        vm.prank(actors[si % 3]);
        vault.cancelRedeemRequest(c, r);
        if (share.balanceOf(r) - s0 != pend) flagWrongRecipient = true;
    }

    function v_redeem(uint256 si, uint256 ci, uint256 ri, uint256 amt) public userAction /// @money
    {
        address c = actors[ci % 3];
        uint256 cs = vault.claimableRedeemShares(c);
        if (cs == 0) return;
        address r = actors[ri % 3];
        uint256 u0 = usdc.balanceOf(r);
        vm.prank(actors[si % 3]);
        uint256 assets = vault.redeem(between(amt, 1, cs), r, c);
        gRedAssetsClaimed[c] += assets;
        if (usdc.balanceOf(r) - u0 != assets) flagWrongRecipient = true;
    }

    function v_withdraw(uint256 si, uint256 ci, uint256 ri, uint256 amt) public userAction /// @money
    {
        address c = actors[ci % 3];
        uint256 ca = vault.claimableRedeemAssets(c);
        if (ca == 0) return;
        address r = actors[ri % 3];
        uint256 a = between(amt, 1, ca);
        uint256 u0 = usdc.balanceOf(r);
        vm.prank(actors[si % 3]);
        vault.withdraw(a, r, c);
        gRedAssetsClaimed[c] += a;
        if (usdc.balanceOf(r) - u0 != a) flagWrongRecipient = true;
    }

    /// unsolicited USDC donation (documented "deferred" NAV input)
    function v_donateUsdc(uint256 ai, uint256 amt) public userAction /// @money
    {
        vm.prank(actors[ai % 3]);
        usdc.transfer(address(vault), between(amt, 1, 100_000e6));
    }

    function v_transferShares(uint256 fi, uint256 ti, uint256 amt) public userAction /// @money
    {
        address f = actors[fi % 3];
        uint256 bal = share.balanceOf(f);
        if (bal == 0) return;
        uint256 k = ti % 4;
        address to = k < 3 ? actors[k] : address(vault);
        vm.prank(f);
        share.transfer(to, between(amt, 1, bal));
    }

    // ======================= PortfolioVault: managers (trusted, in the action set per K01) =======================
    function v_updateNav(uint256 b) public /// @money
    {
        bool wasIdle = vault.navStart() == 0;
        uint256 len = vault.navLoanCount();
        uint256 batch = between(b, 1, len + 2);
        uint256 g0 = gasleft();
        vault.updateNav(batch);
        uint256 used = g0 - gasleft();
        if (vault.navStart() == 0 && vault.lastNavUpdate() == block.timestamp) {
            if (wasIdle) {
                if (used > GAS_LIMIT) flagGasUpdateNav = true;
                if (_expectedNav() != vault.lastNav()) flagNavMismatch = true;
            }
            _recordFinalize();
        }
    }

    function v_approveDeposit(uint256 ci, uint256 amt) public /// @money
    {
        address c = actors[ci % 3];
        uint256 pend = vault.pendingDepositAssets(c);
        if (pend == 0) return;
        uint256 a = between(amt, 1, pend);
        bool fresh = _navShouldBeFresh();
        uint256 S = share.totalSupply();
        uint256 N = vault.lastNav();
        uint256 shares = vault.approveDeposit(c, a);
        if (!fresh) flagStaleApproval = true;
        if (shares * N > a * S) flagRoundingUser = true;
        uint256 value = (shares * vault.lastNav()) / share.totalSupply();
        if (value + 1 < a) flagDepositorShortchanged = true;
        gDepSharesApproved[c] += shares;
    }

    function v_approveRedemption(uint256 ci, uint256 amt) public /// @money
    {
        address c = actors[ci % 3];
        uint256 pend = vault.pendingRedeemShares(c);
        if (pend == 0) return;
        uint256 sh = between(amt, 1, pend);
        bool fresh = _navShouldBeFresh();
        uint256 S = share.totalSupply();
        uint256 N = vault.lastNav();
        uint256 assets = vault.approveRedemption(c, sh);
        if (!fresh) flagStaleApproval = true;
        if (assets * S > sh * N) flagRoundingUser = true;
        gRedAssetsApproved[c] += assets;
    }

    function v_fundLoan(uint256 seed) public userAction /// @money
    {
        uint64 id = _loanId(seed);
        if (id == 0) return;
        if (nft.ownerOf(id) != address(vault)) return;
        int256 c = _bal(id, A_BPR);
        if (c <= 0) return;
        vault.fundLoan(id, int128(c), _ts(), bytes32("vf"));
        gFundCount[id]++;
        gNavDirty = true;
    }

    function v_collectCashflows(uint256 seed) public userAction /// @money
    {
        uint256 len = vault.navLoanCount();
        if (len == 0) return;
        uint64 id = vault.navLoanIdAt(between(seed, 0, len - 1));
        uint256 b0 = usdc.balanceOf(address(vault));
        InvestorWithdrawalResult[] memory r = vault.collectCashflows(_one(id), bytes32("cc"));
        int256 sum;
        if (r[0].principal > 0) sum += r[0].principal;
        if (r[0].interest > 0) sum += r[0].interest;
        if (usdc.balanceOf(address(vault)) - b0 != uint256(sum)) flagWrongRecipient = true;
        gNavDirty = true;
    }

    function v_createSaleOffer(uint256 seed, uint256 bi, uint256 price, uint256 dl) public userAction {
        uint64 id = _loanId(seed);
        if (id == 0) return;
        if (nft.ownerOf(id) != address(vault)) return;
        vault.createSaleOffer(actors[bi % 3], uint128(between(price, 0, 2_000_000e6)), uint48(block.timestamp + between(dl, 1, 30 days)), _one(id));
    }

    function v_cancelSaleOffer(uint256 offerSeed) public userAction {
        uint64 n = exchange.offerCount();
        if (n == 0) return;
        vault.cancelSaleOffer(uint64(between(offerSeed, 1, n)));
    }

    function v_acceptSaleOffer(uint256 offerSeed) public userAction /// @money
    {
        uint64 n = exchange.offerCount();
        if (n == 0) return;
        uint64 oid = uint64(between(offerSeed, 1, n));
        SaleOffer memory o = exchange.getOffer(oid);
        if (o.buyer != address(vault)) return;
        vault.registerAddress(o.seller); // vault must whitelist the seller for the mutual check
        uint256 s0 = usdc.balanceOf(o.seller);
        vault.acceptSaleOffer(oid);
        if (usdc.balanceOf(o.seller) - s0 != o.price) flagWrongRecipient = true;
    }

    function v_transferLoans(uint256 seed, uint256 ti) public userAction /// @money
    {
        uint64 id = _loanId(seed);
        if (id == 0) return;
        if (nft.ownerOf(id) != address(vault)) return;
        vault.transferLoans(_one(id), actors[ti % 3]);
    }

    function v_addLoansToNav(uint256 seed) public userAction {
        uint64 id = _loanId(seed);
        if (id == 0) return;
        bool had = vault.isInNav(id);
        vault.addLoansToNav(_one(id));
        if (!had) gNavDirty = true;
    }

    function v_removeLoansFromNav(uint256 seed) public userAction {
        uint256 len = vault.navLoanCount();
        if (len == 0) return;
        vault.removeLoansFromNav(_one(vault.navLoanIdAt(between(seed, 0, len - 1))));
        gNavDirty = true;
    }

    // ---- admin setters read by an open NAV cycle / pending requests (K01, K02) ----
    function adm_setMaxNavAge(uint256 x) public userAction { vault.setMaxNavAge(between(x, 1, 30 days)); }

    function adm_setMaxNavComputationTime(uint256 x) public userAction { vault.setMaxNavComputationTime(between(x, 1, 1 days)); }

    function adm_setDiscountFactor(uint256 b, uint256 f) public userAction {
        calc.setDiscountFactor(ValuationBucket(between(b, 0, 7)), between(f, 0, 1e18));
    }

    function adm_setPortfolioFactor(uint256 f) public userAction { calc.setPortfolioFactor(between(f, 0, calc.maxPortfolioFactor())); }

    /// K02: lowering (or raising) the cap while a NAV cycle or approvals are pending
    function adm_setMaxPortfolioFactor(uint256 f) public userAction { calc.setMaxPortfolioFactor(between(f, 0.5e18, 3e18)); }

    // ======================= Safe modules (K04 / K06) =======================
    function _snapOutsiders() internal view returns (uint256[8] memory u, uint256[8] memory n) {
        address[8] memory w = _outsiders();
        for (uint256 i; i < 8; ++i) { u[i] = usdc.balanceOf(w[i]); n[i] = nft.balanceOf(w[i]); }
    }

    function _outsiders() internal view returns (address[8] memory w) {
        w = [actors[0], actors[1], actors[2], ORIG, SERV, SAFE_DELEGATE, address(this), SAFE_RECIPIENT];
    }

    function _checkOutsiders(uint256[8] memory u, uint256[8] memory n) internal {
        address[8] memory w = _outsiders();
        for (uint256 i; i < 8; ++i) {
            if (safeAllowedRecipient[w[i]]) continue;
            if (usdc.balanceOf(w[i]) > u[i] || nft.balanceOf(w[i]) > n[i]) flagSafeLeak = true;
        }
    }

    function ts_executeTransfer(uint256 ti, uint256 amt) public userAction /// @money
    {
        address[4] memory tos = [SAFE_RECIPIENT, actors[1], ORIG, SAFE_DELEGATE];
        address to = tos[ti % 4];
        (uint256[8] memory u, uint256[8] memory n) = _snapOutsiders();
        vm.prank(SAFE_DELEGATE);
        tspender.executeTransfer(address(usdc), safe, to, between(amt, 1, 1_000_000e6));
        if (!safeAllowedRecipient[to]) flagSpenderRoute = true;
        _checkOutsiders(u, n);
    }

    function ts_executeNFTTransfer(uint256 seed, uint256 ti) public userAction /// @money
    {
        uint64 id = _loanId(seed);
        if (id == 0) return;
        address[4] memory tos = [SAFE_RECIPIENT, actors[1], ORIG, SAFE_DELEGATE];
        address to = tos[ti % 4];
        (uint256[8] memory u, uint256[8] memory n) = _snapOutsiders();
        vm.prank(SAFE_DELEGATE);
        tspender.executeNFTTransfer(address(nft), safe, to, id);
        if (!safeAllowedRecipient[to]) flagSpenderRoute = true;
        _checkOutsiders(u, n);
    }

    /// multisig-signed route changes (the Safe itself); the new recipient becomes allowlisted
    function safe_setAllowance(uint256 ti, uint256 amt, bool isNft) public userAction {
        address[2] memory tos = [SAFE_RECIPIENT, actors[2]];
        address to = tos[ti % 2];
        vm.prank(safe);
        if (isNft) tspender.setNFTAllowance(address(nft), safe, to, true, uint48(block.timestamp + 365 days));
        else tspender.setAllowance(address(usdc), safe, to, uint208(between(amt, 0, 5_000_000e6)), uint48(block.timestamp + 365 days));
        safeAllowedRecipient[to] = true;
    }

    /// K04: target and calldata chosen by the fuzzer from clamped options (incl. custodied token transfer/approve)
    function tc_execute(uint256 tSel, uint256 fSel, uint256 aSel, uint256 amt, uint256 seed) public userAction /// @money
    {
        address[6] memory targets_ = [address(usdc), address(nft), address(loans), address(exchange), address(vault), address(tspender)];
        address target = targets_[tSel % 6];
        address[4] memory addrs = [actors[1], ORIG, SAFE_RECIPIENT, safe];
        address who = addrs[aSel % 4];
        uint256 a = between(amt, 1, 1_000_000e6);
        uint64 id = _loanId(seed);
        uint256 k = fSel % 9;
        bytes memory data;
        if (k == 0) data = abi.encodeWithSignature("transfer(address,uint256)", who, a);
        else if (k == 1) data = abi.encodeWithSignature("approve(address,uint256)", who, a);
        else if (k == 2) data = abi.encodeWithSignature("transferFrom(address,address,uint256)", safe, who, uint256(id));
        else if (k == 3) data = abi.encodeWithSelector(Loans.investorWithdraw.selector, _one(id), _ts(), bytes32("tc"));
        else if (k == 4) data = abi.encodeWithSelector(Loans.fund.selector, id, _i128(id == 0 ? 1 : uint256(_max0(_bal(id, A_BPR)))), _ts(), bytes32("tc"));
        else if (k == 5) data = abi.encodeWithSelector(LoansExchange.acceptOffer.selector, uint64(between(seed, 1, 50)));
        else if (k == 6) data = abi.encodeWithSelector(LoansExchange.createOffer.selector, who, uint128(a), uint48(block.timestamp + 1 days), _one(id));
        else if (k == 7) data = abi.encodeWithSelector(PortfolioVault.requestDeposit.selector, a, who, safe);
        else data = abi.encodeWithSignature("setAllowance(address,address,address,uint208,uint48)", address(usdc), safe, who, uint208(a), uint48(block.timestamp + 1 days));
        (uint256[8] memory u, uint256[8] memory n) = _snapOutsiders();
        vm.prank(SAFE_DELEGATE);
        tcalls.executeTrustedCall(safe, target, data);
        _checkOutsiders(u, n);
    }

    /// X02: the factory's prediction must match the deployed Safe
    function saf_deploy(uint256 oi, uint256 dl) public userAction {
        address deployer = actors[oi % 3];
        address[] memory dels = new address[](1); dels[0] = SAFE_DELEGATE;
        address[] memory curs = new address[](1); curs[0] = address(usdc);
        address[] memory nfts = new address[](0);
        address[] memory recs = new address[](1); recs[0] = SAFE_RECIPIENT;
        address[] memory owners = new address[](1); owners[0] = deployer;
        uint48 vu = uint48(block.timestamp + between(dl, 1, 365 days));
        address predicted = saf.predictSmartAccountAddress(deployer, saf.nonces(deployer), dels, curs, nfts, recs, vu, owners, 1);
        vm.prank(deployer);
        address deployed = saf.deploySmartAccount(dels, curs, nfts, recs, vu, owners, 1);
        if (deployed != predicted || !saf.isDeployedSmartAccount(deployed)) flagPredictMismatch = true;
    }

    // ======================= G01: privileged entry points from a non-role caller =======================
    function attack_privileged(uint256 who, uint256 which, uint256 seed) public userAction {
        address atk = actors[who % 3];
        uint64 id = _loanId(seed);
        uint64 lid = id == 0 ? 1 : id;
        uint256 k = which % 24;
        bool ok;
        if (k == 23) {
            // investorWithdraw by someone who is neither the NFT owner nor its unlocker
            if (id == 0) return;
            (address o, address u) = nft.ownerAndUnlocker(id); // read BEFORE the prank
            if (o == atk || u == atk) return;
            uint64[] memory ids = _one(id);
            uint48 ts = _ts();
            vm.prank(atk);
            try loans.investorWithdraw(ids, ts, 0) { flagWithdrawRoute = true; } catch {}
            return;
        }
        LedgerEntryInput[] memory noEntries = new LedgerEntryInput[](0);
        uint64[] memory one = _one(lid);
        uint48 now_ = _ts();
        address s_ = safe;
        vm.prank(atk);
        if (k == 0) { try loans.approveOriginator(atk) { ok = true; } catch {} }
        else if (k == 1) { try loans.updateServicer(lid, SERV) { ok = true; } catch {} }
        else if (k == 2) { try loans.accrue(lid, 1, _ts(), 0) { ok = true; } catch {} }
        else if (k == 3) { try loans.disburse(lid, 1, 0, 0, 0, 0, 0, 0, _ts(), 0) { ok = true; } catch {} }
        else if (k == 4) { try loans.servicerWithdraw(_one(lid), _ts(), 0) { ok = true; } catch {} }
        else if (k == 5) { try loans.originatorWithdraw(_one(lid), _ts(), 0) { ok = true; } catch {} }
        else if (k == 6) { try loans.createLedgerEntries(lid, now_, noEntries) { ok = true; } catch {} }
        else if (k == 7) { try loans.registerAddressOnBehalfOf(ORIG, Roles.Borrower, atk) { ok = true; } catch {} }
        else if (k == 8) { try vault.updateNav(1) { ok = true; } catch {} }
        else if (k == 9) { try vault.approveDeposit(atk, 1) { ok = true; } catch {} }
        else if (k == 10) { try vault.fundLoan(lid, 1, _ts(), 0) { ok = true; } catch {} }
        else if (k == 11) { try vault.transferLoans(_one(lid), atk) { ok = true; } catch {} }
        else if (k == 12) { try nft.mint(atk, 1e12) { ok = true; } catch {} }
        else if (k == 13) { try nft.forceTransfer(address(vault), atk, lid) { ok = true; } catch {} }
        else if (k == 14) { try share.mint(atk, 1) { ok = true; } catch {} }
        else if (k == 15) { try exchange.forceCancelOffer(1) { ok = true; } catch {} }
        else if (k == 16) { try calc.setPortfolioFactor(1e18) { ok = true; } catch {} }
        else if (k == 17) { try tspender.setAllowance(address(usdc), s_, atk, 1, uint48(block.timestamp + 1)) { ok = true; } catch {} }
        else if (k == 18) { try tcalls.addTrustedCall(address(usdc), bytes4(0xa9059cbb)) { ok = true; } catch {} }
        else if (k == 19) { try vault.collectCashflows(_one(lid), 0) { ok = true; } catch {} }
        else if (k == 20) { try loans.updateLoanData(lid, LoanStatus.FullyPaid, 0, 0, _ts()) { ok = true; } catch {} }
        else if (k == 21) { try loans.refundBorrower(lid, A_CLR, 1, _ts(), 0, 0) { ok = true; } catch {} }
        else if (k == 22) { try vault.setCalculator(atk) { ok = true; } catch {} }
        else { try tspender.addDelegate(s_, atk) { ok = true; } catch {} }
        if (ok) flagPrivilegedBypass = true;
    }
}
