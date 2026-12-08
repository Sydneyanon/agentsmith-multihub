// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;
import {BaseTargetFunctions} from "@chimera/BaseTargetFunctions.sol";
import {vm} from "@chimera/Hevm.sol";
import {Properties} from "./Properties.sol";
import {ILoans, LoanStatus, LedgerEntryInput} from "contracts/interfaces/ILoans.sol";
import {ValuationBucket} from "contracts/interfaces/INavCalculator.sol";
import {SaleOffer} from "contracts/interfaces/ILoansExchange.sol";

abstract contract TargetFunctions is BaseTargetFunctions, Properties {
    uint64[] internal offerIds;

    receive() external payable {}

    // ───────────────────────── helpers ─────────────────────────
    function _pickLoan(uint256 seed) internal returns (uint64 id, bool ok) {
        uint64 n = loans.loanCount();
        if (n == 0) return (0, false);
        return (uint64(between(seed, 1, n)), true);
    }

    function _actor(uint256 seed) internal view returns (address) {
        return actors[seed % actors.length];
    }

    function _toI128(uint256 x) internal pure returns (int128) {
        return int128(int256(x));
    }

    function _pos(int256 x) internal pure returns (uint256) {
        return x > 0 ? uint256(x) : 0;
    }

    function _markDirtyIfCycleOpen() internal {
        if (vault.navStart() != 0) ghost_cycleDirty = true;
    }

    function _priceSnapshot() internal view returns (uint256 nav, uint256 supply) {
        return (vault.lastNav(), share.totalSupply());
    }

    function _navFresh() internal view returns (bool) {
        if (vault.navStart() != 0) return false;
        if (vault.lastNav() == 0) return false;
        if (nft.ownershipNonce(address(vault)) != vault.lastOwnershipNonce()) return false;
        if (calc.configurationVersion() != vault.lastCalculatorConfigurationVersion()) return false;
        if (block.timestamp - vault.lastNavUpdate() > vault.maxNavAge()) return false;
        return true;
    }

    function _vaultOwnedNavIds() internal view returns (uint64[] memory ids) {
        uint256 len = vault.navLoanCount();
        ids = new uint64[](len);
        uint256 k;
        for (uint256 i; i < len; ++i) {
            uint64 id = vault.navLoanIdAt(i);
            if (nft.ownerOf(id) == address(vault)) ids[k++] = id;
        }
        assembly {
            mstore(ids, k)
        }
    }

    // ───────────────────────── fuzz plumbing ─────────────────────────
    function hunt_warp(uint256 secs) public {
        secs = between(secs, 1, 45 days);
        _markDirtyIfCycleOpen(); // DPD buckets move with time
        vm.warp(block.timestamp + secs);
    }

    function hunt_switchActor(uint256 seed) public {
        currentActor = _actor(seed);
    }

    // ═════════════════════════ Loans ═════════════════════════

    function loans_create(uint256 investorSeed, uint256 principal, bool toVault, bool servicer2) public /// @money
    {
        principal = between(principal, 1e6, 10_000_000e6);
        address inv = toVault ? address(vault) : _actor(investorSeed);
        vm.prank(ORIGINATOR);
        uint64 id = loans.create(BORROWER, inv, servicer2 ? SERVICER2 : SERVICER, ORIGINATOR, _toI128(principal), uint48(block.timestamp));
        ghost_commitment[id] = int256(principal);
    }

    function loans_fund(uint256 seed, uint256 amount, bool exact) public /// @money
    {
        (uint64 id, bool ok) = _pickLoan(seed);
        if (!ok) return;
        address owner = nft.ownerOf(id);
        if (owner == address(vault)) return; // vault funds via mgr_fundLoan
        int256 commitment = _bal(id, A_BPR_RECV);
        int128 amt = exact ? int128(commitment) : _toI128(between(amount, 1, 20_000_000e6));
        _markDirtyIfCycleOpen();
        vm.prank(owner);
        loans.fund(id, amt, uint48(block.timestamp), bytes32("fund"));
    }

    function loans_disburse(uint256 seed, uint256 feeBps) public /// @money
    {
        (uint64 id, bool ok) = _pickLoan(seed);
        if (!ok) return;
        int256 commitment = -_bal(id, A_UNFUNDED);
        if (commitment <= 1) return;
        int256 fee = (commitment * int256(between(feeBps, 0, 500))) / 10_000;
        int256 net = commitment - fee;
        _markDirtyIfCycleOpen();
        vm.prank(ORIGINATOR);
        loans.disburse(
            id, int128(net), int128(fee), uint48(block.timestamp), uint48(block.timestamp + 30 days),
            uint48(block.timestamp + 365 days), 1200, int128(net / 12), uint48(block.timestamp), bytes32("disb")
        );
    }

    function loans_pay(uint256 seed, uint256 amount) public /// @money
    {
        (uint64 id, bool ok) = _pickLoan(seed);
        if (!ok) return;
        amount = between(amount, 1, 2_000_000e6);
        vm.prank(loans.borrowers(id));
        loans.pay(id, _toI128(amount), uint48(block.timestamp), bytes32("pay"));
        ghost_borrowerNetPaid[id] += int256(amount);
    }

    function loans_accrue(uint256 seed, uint256 amount) public {
        (uint64 id, bool ok) = _pickLoan(seed);
        if (!ok) return;
        amount = between(amount, 1, 500_000e6);
        vm.prank(loans.servicers(id));
        loans.accrue(id, _toI128(amount), uint48(block.timestamp), bytes32("acc"));
    }

    function loans_chargeMiscFee(uint256 seed, uint256 amount) public {
        (uint64 id, bool ok) = _pickLoan(seed);
        if (!ok) return;
        amount = between(amount, 1, 1_000e6);
        vm.prank(loans.servicers(id));
        loans.chargeMiscFee(id, _toI128(amount), uint48(block.timestamp), bytes32("nsf"));
    }

    /// Fractions (0..10000 bps) of what is actually allocatable, so the fuzzer reaches valid waterfalls.
    function loans_applyWaterfall(uint256 seed, uint256 miscBps, uint256 svcBps, uint256 invBps, uint256 prinBps) public {
        (uint64 id, bool ok) = _pickLoan(seed);
        if (!ok) return;
        uint256 avail = _pos(-_bal(id, A_CLEARING));
        if (avail == 0) return;
        uint256 miscOut = _pos(_bal(id, A_BMISC_RECV) + (_bal(id, A_BMISC_PAID) < 0 ? _bal(id, A_BMISC_PAID) : int256(0)));
        uint256 intOut = _pos(_bal(id, A_BINT_RECV) + (_bal(id, A_BINT_PAID) < 0 ? _bal(id, A_BINT_PAID) : int256(0)));
        uint256 prinOut = _pos(_bal(id, A_BPR_RECV) + (_bal(id, A_BPR_REPAID) < 0 ? _bal(id, A_BPR_REPAID) : int256(0)));
        uint256 misc = (_min(avail, miscOut) * between(miscBps, 0, 10_000)) / 10_000;
        avail -= misc;
        uint256 interest = _min(avail, intOut);
        uint256 svc = (interest * between(svcBps, 0, 10_000)) / 10_000;
        uint256 inv = ((interest - svc) * between(invBps, 0, 10_000)) / 10_000;
        avail -= svc + inv;
        uint256 prin = (_min(avail, prinOut) * between(prinBps, 0, 10_000)) / 10_000;
        if (inv > 0 || prin > 0) _markDirtyIfCycleOpen();
        vm.prank(loans.servicers(id));
        loans.applyWaterfall(id, _toI128(misc), _toI128(svc), _toI128(inv), _toI128(prin), 0, uint48(block.timestamp), bytes32("wf"));
    }

    function _min(uint256 a, uint256 b) internal pure returns (uint256) {
        return a < b ? a : b;
    }

    function loans_servicerWithdraw(uint256 seed) public /// @money
    {
        (uint64 id, bool ok) = _pickLoan(seed);
        if (!ok) return;
        uint64[] memory ids = new uint64[](1);
        ids[0] = id;
        vm.prank(loans.servicers(id));
        loans.servicerWithdraw(ids, uint48(block.timestamp), bytes32("sw"));
    }

    function loans_originatorWithdraw(uint256 seed) public /// @money
    {
        (uint64 id, bool ok) = _pickLoan(seed);
        if (!ok) return;
        uint64[] memory ids = new uint64[](1);
        ids[0] = id;
        vm.prank(ORIGINATOR);
        loans.originatorWithdraw(ids, uint48(block.timestamp), bytes32("ow"));
    }

    /// Investor (current actor) withdraws one or two loans; checks who got paid.
    function loans_investorWithdraw(uint256 seed, uint256 seed2, bool two) public /// @money
    {
        (uint64 id, bool ok) = _pickLoan(seed);
        if (!ok) return;
        uint64[] memory ids = new uint64[](two ? 2 : 1);
        ids[0] = id;
        if (two) (ids[1], ) = _pickLoan(seed2);
        (address owner, address unlocker) = nft.ownerAndUnlocker(id);
        address caller = currentActor;
        address expected = unlocker == address(0) ? owner : unlocker;
        uint256[3] memory before;
        for (uint256 i; i < 3; ++i) before[i] = usdc.balanceOf(actors[i]);
        vm.prank(caller);
        loans.investorWithdraw(ids, uint48(block.timestamp), bytes32("iw"));
        for (uint256 i; i < 3; ++i) {
            if (usdc.balanceOf(actors[i]) > before[i] && actors[i] != expected) ghost_wrongRecipient = true;
        }
    }

    function loans_returnFunds(uint256 seed, uint8 which, uint256 amount) public /// @money
    {
        (uint64 id, bool ok) = _pickLoan(seed);
        if (!ok) return;
        uint8 from = which % 3 == 0 ? A_SVC_ADJ : (which % 3 == 1 ? A_SVC_FEE_PAID : A_SVC_MISC_PAID);
        amount = between(amount, 1, 1_000_000e6);
        vm.prank(loans.servicers(id));
        loans.returnFunds(id, from, _toI128(amount), uint48(block.timestamp), 13, bytes32("rf"));
    }

    function loans_refundBorrower(uint256 seed, uint8 which, uint256 amount) public /// @money
    {
        (uint64 id, bool ok) = _pickLoan(seed);
        if (!ok) return;
        uint8 to = which % 3 == 0 ? A_CLEARING : (which % 3 == 1 ? A_BINT_PAID : A_BMISC_PAID);
        amount = between(amount, 1, 1_000_000e6);
        vm.prank(loans.servicers(id));
        loans.refundBorrower(id, to, _toI128(amount), uint48(block.timestamp), 13, bytes32("rb"));
        ghost_borrowerNetPaid[id] -= int256(amount);
    }

    function loans_updateLoanData(uint256 seed, uint8 status, uint256 nextDue) public {
        (uint64 id, bool ok) = _pickLoan(seed);
        if (!ok) return;
        LoanStatus s = LoanStatus(between(status, 0, 7));
        nextDue = between(nextDue, 0, block.timestamp + 60 days);
        _markDirtyIfCycleOpen();
        vm.prank(loans.servicers(id));
        loans.updateLoanData(id, s, uint48(nextDue), 0, uint48(block.timestamp));
    }

    function loans_updateBorrower(uint256 seed) public {
        (uint64 id, bool ok) = _pickLoan(seed);
        if (!ok) return;
        vm.prank(loans.servicers(id));
        loans.updateBorrower(id, BORROWER2);
    }

    /// Servicer ledger correction (trusted, SECURITY.md #5). Marks the loan as forged so honest-flow properties skip it;
    /// kept in the action set because H2 (NAV brick) needs it. amount covers the full int128 range.
    function loans_createLedgerEntries(uint256 seed, uint8 fromSeed, uint8 toSeed, uint256 amount) public {
        (uint64 id, bool ok) = _pickLoan(seed);
        if (!ok) return;
        uint8[20] memory accs = [
            A_BPR_RECV, A_BINT_RECV, A_BMISC_RECV, A_INV_PRIN_REPAID, A_INV_INT_PAID, A_SVC_FEE_PAID, A_ORIG_FEE_PAID,
            A_SVC_MISC_PAID, A_UNFUNDED, A_CLEARING, A_INV_PRIN_PAYABLE, A_INV_INT_PAYABLE, A_SVC_FEE_PAYABLE,
            A_ORIG_FEE_PAYABLE, A_UNALLOC_INT, A_SVC_MISC_PAYABLE, A_SVC_ADJ, A_BPR_REPAID, A_BINT_PAID, A_BMISC_PAID
        ];
        LedgerEntryInput[] memory e = new LedgerEntryInput[](1);
        e[0] = LedgerEntryInput({
            from: accs[fromSeed % 20],
            to: accs[toSeed % 20],
            amount: _toI128(between(amount, 1, uint256(int256(type(int128).max)))),
            entryType: 13,
            ref: bytes32("adj")
        });
        _markDirtyIfCycleOpen();
        ghost_forged[id] = true;
        vm.prank(loans.servicers(id));
        loans.createLedgerEntries(id, uint48(block.timestamp), e);
    }

    /// Loans admin sweeps a vault-owned loan's cashflows to the vault (SECURITY.md #21: admin may act for any role).
    /// Value-conserving: does NOT mark the NAV cycle dirty (H3).
    function admin_investorWithdrawForVault(uint256 seed) public /// @money
    {
        (uint64 id, bool ok) = _pickLoan(seed);
        if (!ok) return;
        (address owner, address unlocker) = nft.ownerAndUnlocker(id);
        if (owner != address(vault) || unlocker != address(0)) return;
        uint64[] memory ids = new uint64[](1);
        ids[0] = id;
        loans.investorWithdraw(ids, uint48(block.timestamp), bytes32("adm"));
    }

    function admin_updateServicer(uint256 seed, bool second) public {
        (uint64 id, bool ok) = _pickLoan(seed);
        if (!ok) return;
        loans.updateServicer(id, second ? SERVICER2 : SERVICER);
    }

    // ═════════════════════════ LoansNFT / Exchange ═════════════════════════

    /// Owner moves a loan NFT to another actor or donates it to the vault (bumps ownership nonces).
    function nft_transfer(uint256 seed, uint256 toSeed, bool toVault) public /// @money
    {
        (uint64 id, bool ok) = _pickLoan(seed);
        if (!ok) return;
        address owner = nft.ownerOf(id);
        if (owner == address(vault)) return;
        address to = toVault ? address(vault) : _actor(toSeed);
        vm.prank(owner);
        nft.transferFrom(owner, to, id);
    }

    function ex_createOffer(uint256 seed, uint256 buyerSeed, bool buyerVault, uint256 price, uint256 ttl) public {
        (uint64 id, bool ok) = _pickLoan(seed);
        if (!ok) return;
        address seller = nft.ownerOf(id);
        if (seller == address(vault)) return; // vault lists via mgr_createSaleOffer
        address buyer = buyerVault ? address(vault) : _actor(buyerSeed);
        uint64[] memory ids = new uint64[](1);
        ids[0] = id;
        vm.startPrank(seller);
        nft.approve(address(exchange), id);
        uint64 oid = exchange.createOffer(buyer, uint128(between(price, 0, 20_000_000e6)), uint48(block.timestamp + between(ttl, 1, 30 days)), ids);
        vm.stopPrank();
        offerIds.push(oid);
    }

    function ex_acceptOffer(uint256 seed) public /// @money
    {
        if (offerIds.length == 0) return;
        uint64 oid = offerIds[seed % offerIds.length];
        SaleOffer memory o = exchange.getOffer(oid);
        if (o.buyer == address(0) || o.buyer == address(vault)) return; // vault buys via mgr_acceptSaleOffer
        vm.prank(o.buyer);
        exchange.acceptOffer(oid);
    }

    function ex_cancelOffer(uint256 seed) public {
        if (offerIds.length == 0) return;
        uint64 oid = offerIds[seed % offerIds.length];
        SaleOffer memory o = exchange.getOffer(oid);
        if (o.seller == address(0) || o.seller == address(vault)) return;
        vm.prank(o.seller);
        exchange.cancelOffer(oid);
    }

    // ═════════════════════════ PortfolioVault: investors ═════════════════════════

    function vault_requestDeposit(uint256 amount, uint256 ctrlSeed) public /// @money
    {
        amount = between(amount, 1, 50_000_000e6);
        vm.prank(currentActor);
        vault.requestDeposit(amount, _actor(ctrlSeed), currentActor);
    }

    function vault_cancelDepositRequest(uint256 recvSeed) public /// @money
    {
        vm.prank(currentActor);
        vault.cancelDepositRequest(currentActor, _actor(recvSeed));
    }

    function vault_deposit(uint256 bps, uint256 recvSeed) public /// @money
    {
        uint256 a = vault.claimableDepositAssets(currentActor);
        uint256 assets = bps % 2 == 0 ? a : (a * between(bps, 1, 10_000)) / 10_000;
        vm.prank(currentActor);
        uint256 s = vault.deposit(assets, _actor(recvSeed), currentActor);
        ghost_depositSharesDelivered[currentActor] += s;
    }

    function vault_mint(uint256 bps, uint256 recvSeed) public /// @money
    {
        uint256 sh = vault.claimableDepositShares(currentActor);
        uint256 shares = bps % 2 == 0 ? sh : (sh * between(bps, 1, 10_000)) / 10_000;
        vm.prank(currentActor);
        vault.mint(shares, _actor(recvSeed), currentActor);
        ghost_depositSharesDelivered[currentActor] += shares;
    }

    function vault_requestRedeem(uint256 bps, uint256 ctrlSeed) public /// @money
    {
        uint256 bal = share.balanceOf(currentActor);
        uint256 shares = (bal * between(bps, 1, 10_000)) / 10_000;
        vm.prank(currentActor);
        vault.requestRedeem(shares, _actor(ctrlSeed), currentActor);
    }

    function vault_cancelRedeemRequest(uint256 recvSeed) public /// @money
    {
        vm.prank(currentActor);
        vault.cancelRedeemRequest(currentActor, _actor(recvSeed));
    }

    function vault_redeem(uint256 bps, uint256 recvSeed) public /// @money
    {
        uint256 sh = vault.claimableRedeemShares(currentActor);
        uint256 shares = bps % 2 == 0 ? sh : (sh * between(bps, 1, 10_000)) / 10_000;
        vm.prank(currentActor);
        uint256 a = vault.redeem(shares, _actor(recvSeed), currentActor);
        ghost_redeemPaid[currentActor] += a;
    }

    function vault_withdraw(uint256 bps, uint256 recvSeed) public /// @money
    {
        uint256 ca = vault.claimableRedeemAssets(currentActor);
        uint256 assets = bps % 2 == 0 ? ca : (ca * between(bps, 1, 10_000)) / 10_000;
        vm.prank(currentActor);
        vault.withdraw(assets, _actor(recvSeed), currentActor);
        ghost_redeemPaid[currentActor] += assets;
    }

    function vault_setOperator(uint256 opSeed, bool approved) public {
        vm.prank(currentActor);
        vault.setOperator(_actor(opSeed), approved);
    }

    // ═════════════════════════ PortfolioVault: managers (trusted roles) ═════════════════════════

    function mgr_updateNav(uint256 batch) public {
        batch = between(batch, 1, 5);
        uint256 startBefore = vault.navStart();
        bool willRestart = startBefore == 0 ||
            nft.ownershipNonce(address(vault)) != vault.lastOwnershipNonce() ||
            calc.configurationVersion() != vault.lastCalculatorConfigurationVersion() ||
            block.timestamp - startBefore > vault.maxNavComputationTime();
        try vault.updateNav(batch) {
            if (willRestart) ghost_cycleDirty = false;
            if (vault.navStart() == 0 && vault.lastNavUpdate() == block.timestamp) {
                if (!ghost_cycleDirty) {
                    uint64[] memory ids = _vaultOwnedNavIds();
                    uint256 v = ids.length == 0 ? 0 : calc.getLoansValue(ILoans(address(loans)), ids);
                    uint256 snap = usdc.balanceOf(address(vault)) + calc.applyPortfolioAdjustment(v) -
                        vault.totalPendingDepositAssets() - vault.totalClaimableRedeemAssets();
                    if (snap != vault.lastNav()) ghost_navMismatch = true;
                }
                ghost_cycleDirty = false;
            }
        } catch (bytes memory err) {
            if (err.length == 36 && bytes4(err) == bytes4(0x4e487b71)) ghost_navPanic = true;
        }
    }

    function mgr_approveDeposit(uint256 ctrlSeed, uint256 bps) public /// @money
    {
        address c = _actor(ctrlSeed);
        uint256 p = vault.pendingDepositAssets(c);
        uint256 assets = bps % 2 == 0 ? p : (p * between(bps, 1, 10_000)) / 10_000;
        bool fresh = _navFresh();
        (uint256 nav0, uint256 s0) = _priceSnapshot();
        uint256 shares = vault.approveDeposit(c, assets);
        (uint256 nav1, uint256 s1) = _priceSnapshot();
        if (!fresh) ghost_staleApproval = true;
        if (nav1 * s0 < nav0 * s1) ghost_priceDiluted = true;
        ghost_depositSharesApproved[c] += shares;
    }

    function mgr_approveRedemption(uint256 ctrlSeed, uint256 bps) public /// @money
    {
        address c = _actor(ctrlSeed);
        uint256 p = vault.pendingRedeemShares(c);
        uint256 shares = bps % 2 == 0 ? p : (p * between(bps, 1, 10_000)) / 10_000;
        bool fresh = _navFresh();
        (uint256 nav0, uint256 s0) = _priceSnapshot();
        uint256 assets = vault.approveRedemption(c, shares);
        (uint256 nav1, uint256 s1) = _priceSnapshot();
        if (!fresh) ghost_staleApproval = true;
        if (nav1 * s0 < nav0 * s1) ghost_priceDiluted = true;
        ghost_redeemApproved[c] += assets;
    }

    function mgr_fundLoan(uint256 seed) public /// @money
    {
        (uint64 id, bool ok) = _pickLoan(seed);
        if (!ok) return;
        vault.fundLoan(id, int128(_bal(id, A_BPR_RECV)), uint48(block.timestamp), bytes32("vf"));
    }

    function mgr_collectCashflows(uint256 seed) public /// @money
    {
        (uint64 id, bool ok) = _pickLoan(seed);
        if (!ok) return;
        uint64[] memory ids = new uint64[](1);
        ids[0] = id;
        vault.collectCashflows(ids, bytes32("cc"));
    }

    function mgr_addLoansToNav(uint256 seed) public {
        (uint64 id, bool ok) = _pickLoan(seed);
        if (!ok) return;
        uint64[] memory ids = new uint64[](1);
        ids[0] = id;
        vault.addLoansToNav(ids);
    }

    function mgr_removeLoansFromNav(uint256 seed) public {
        (uint64 id, bool ok) = _pickLoan(seed);
        if (!ok) return;
        uint64[] memory ids = new uint64[](1);
        ids[0] = id;
        vault.removeLoansFromNav(ids);
    }

    function mgr_transferLoans(uint256 seed, uint256 toSeed) public /// @money
    {
        (uint64 id, bool ok) = _pickLoan(seed);
        if (!ok) return;
        uint64[] memory ids = new uint64[](1);
        ids[0] = id;
        vault.transferLoans(ids, _actor(toSeed));
    }

    function mgr_createSaleOffer(uint256 seed, uint256 buyerSeed, uint256 price, uint256 ttl) public {
        (uint64 id, bool ok) = _pickLoan(seed);
        if (!ok) return;
        uint64[] memory ids = new uint64[](1);
        ids[0] = id;
        uint64 oid = vault.createSaleOffer(_actor(buyerSeed), uint128(between(price, 0, 20_000_000e6)), uint48(block.timestamp + between(ttl, 1, 30 days)), ids);
        offerIds.push(oid);
    }

    /// External buyer settles a vault sale offer (can land mid NAV cycle: nonce restart expected).
    function ex_acceptVaultSaleOffer(uint256 seed) public /// @money
    {
        if (offerIds.length == 0) return;
        uint64 oid = offerIds[seed % offerIds.length];
        SaleOffer memory o = exchange.getOffer(oid);
        if (o.seller != address(vault)) return;
        vm.prank(o.buyer);
        exchange.acceptOffer(oid);
    }

    function mgr_acceptSaleOffer(uint256 seed) public /// @money
    {
        if (offerIds.length == 0) return;
        vault.acceptSaleOffer(offerIds[seed % offerIds.length]);
    }

    function mgr_cancelSaleOffer(uint256 seed) public {
        if (offerIds.length == 0) return;
        vault.cancelSaleOffer(offerIds[seed % offerIds.length]);
    }

    // ═════════════════════════ admin setters read by open cycles / approvals (K01) ═════════════════════════

    function admin_setDiscountFactor(uint8 bucket, uint256 factor) public {
        calc.setDiscountFactor(ValuationBucket(between(bucket, 0, 7)), between(factor, 0, 1e18));
    }

    function admin_setPortfolioFactor(uint256 factor) public {
        calc.setPortfolioFactor(between(factor, 0, calc.maxPortfolioFactor()));
    }

    function admin_setMaxPortfolioFactor(uint256 newMax) public {
        calc.setMaxPortfolioFactor(between(newMax, 0, 3e18));
    }

    function admin_setMaxNavAge(uint256 age) public {
        vault.setMaxNavAge(between(age, 1, 30 days));
    }

    function admin_setMaxNavComputationTime(uint256 t_) public {
        vault.setMaxNavComputationTime(between(t_, 1, 30 days));
    }

    // ═════════════════════════ TrustedSpender (actor0 acts as the Safe) ═════════════════════════

    function ts_setAllowance(uint256 amount, uint256 ttl) public {
        amount = between(amount, 0, 10_000_000e6);
        vm.prank(actors[0]);
        spender.setAllowance(address(usdc), actors[0], RECIPIENT, uint208(amount), uint48(block.timestamp + between(ttl, 1, 30 days)));
        ghost_tsAllowance = amount;
        ghost_tsSpent = 0;
    }

    function ts_executeTransfer(uint256 amount) public /// @money
    {
        amount = between(amount, 0, 20_000_000e6);
        uint256 b0 = usdc.balanceOf(RECIPIENT);
        vm.prank(DELEGATE);
        spender.executeTransfer(address(usdc), actors[0], RECIPIENT, amount);
        ghost_tsSpent += usdc.balanceOf(RECIPIENT) - b0;
        if (ghost_tsAllowance != type(uint208).max && ghost_tsSpent > ghost_tsAllowance) ghost_spenderOverdraw = true;
    }
}
