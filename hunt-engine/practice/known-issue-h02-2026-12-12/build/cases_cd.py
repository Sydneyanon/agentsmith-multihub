# Case data, groups C (clear technical limit not met) and D (payment or time condition).
CASES_CD = []

def case(**kw):
    CASES_CD.append(kw)

# ---------------------------------------------------------------- C ----
case(
    key="shoal", group="C",
    name="Shoal Basket Pools",
    overview=[
        "Shoal runs stableswap-style basket pools that hold between two and six pegged assets. Swaps solve the invariant `D` and the output balance with Newton's method in `BasketMath`.",
        "The protocol launches with one two-asset pool and one four-asset pool.",
    ],
    scope=[("src/BasketPool.sol", 398), ("src/BasketMath.sol", 236), ("src/PoolRegistry.sol", 71)],
    roles=[("Owner", "Creates pools and sets `A` and fees. Trusted."),
           ("LPs and traders", "Untrusted.")],
    qa=["Ethereum mainnet.",
        "USDC, USDT, DAI and one euro stablecoin; no fee-on-transfer tokens.",
        "`A` between 50 and 2,000; swap fee at most 0.1%.",
        "None.",
        "LP tokens are ERC20."],
    ki_intro="The team is aware of these:",
    ki=[("Pool creation is permissioned", "Only the owner can create pools."),
        ("Newton iterations may stop before converging", "`BasketMath.getD` and `getY` run at most 32 Newton iterations and return the last estimate even if it has not converged. A swap priced from an unconverged value can pay out more than the invariant allows, at LPs' expense. This is accepted only for pools holding two assets."),
        ("Virtual price can dip on imbalanced withdrawals", "Single-sided withdrawals pay a fee that can lower the virtual price by a few wei."),
        ("No oracle", "Pools expose no price oracle; integrators must not use spot balances.")],
    target=1,
    deciding="This is accepted only for pools holding two assets.",
    f_title="Unconverged Newton solution in a four-asset pool lets traders withdraw more than the invariant allows",
    f_sev="High",
    f_summary="In the four-asset pool, a moderately imbalanced state makes `getY` exhaust its 32 iterations far from the solution. The returned `y` is too low, so the swap output is too high. A trader imbalances the pool into that region and takes the excess repeatedly.",
    f_root="The loop returns the last estimate without reverting when convergence is not reached:",
    f_code="""function getY(uint256 i, uint256 j, uint256 x, uint256[] memory bal, uint256 A) internal pure returns (uint256 y) {
    // ... setup
    for (uint256 k; k < 32; k++) {
        uint256 yPrev = y;
        y = (y * y + c) / (2 * y + b - D);
        if (_within1(y, yPrev)) return y;
    }
    return y; // not converged, no revert
}""",
    f_steps=["The four-asset pool holds 40,000,000 USD at `A = 2,000`.",
             "The attacker swaps 14,000,000 USDC in, pushing the pool to a state where `getY` for DAI does not converge in 32 iterations.",
             "They swap 1,000,000 USDT to DAI; the unconverged `y` pays out 1,018,000 DAI, 1.8% more than the invariant allows.",
             "They repeat the small swap ten times and then rebalance."],
    f_impact="Each small swap takes about 18,000 USD from LPs; the sequence nets about 160,000 USD after fees per cycle and can be repeated. The four-asset pool is one of the two launch pools.",
    f_poc="`test_nonConvergentFourAsset` sets up the pool, performs the imbalancing swap, asserts that `getY` exits after 32 iterations with a residual above 1e12, and measures the excess output.",
    why="The entry accepts the non-convergence bug only for two-asset pools; the finding is in the four-asset pool, plainly outside that limit.",
)

case(
    key="ledgerline", group="C",
    name="Ledgerline Staked ETH",
    overview=[
        "Ledgerline issues lsETH for staked ETH. Withdrawals are queued; when ETH arrives from the beacon chain, anyone can call `processQueue()`, which pays every pending request in one loop by sending ETH with a low-level call.",
        "Requests cannot be skipped or reordered; a request is removed only once paid.",
    ],
    scope=[("src/LedgerlineStaking.sol", 344), ("src/WithdrawalQueue.sol", 162), ("src/lsETH.sol", 58)],
    roles=[("Owner", "Manages validators. Trusted."),
           ("Stakers", "Untrusted; may be contracts.")],
    qa=["Ethereum mainnet.",
        "ETH and lsETH only.",
        "None.",
        "An off-chain bot calls `processQueue()` after each beacon withdrawal sweep.",
        "lsETH is ERC20."],
    ki_intro="Known issues:",
    ki=[("Exchange rate updates once a day", "The lsETH rate changes in daily steps."),
        ("Queue processing can run out of gas", "`processQueue` pays every pending request in a single loop with no batch size. If the loop runs out of gas, the whole call reverts and nobody is paid until the queue is shorter. This is accepted only when more than 500 withdrawal requests are pending at once."),
        ("Validator exit delays", "Withdrawals depend on beacon-chain exit times.")],
    target=1,
    deciding="This is accepted only when more than 500 withdrawal requests are pending at once.",
    f_title="A few gas-heavy receivers make processQueue run out of gas and freeze all withdrawals",
    f_sev="High",
    f_summary="`processQueue` forwards all remaining gas to each recipient and pays everyone in one loop. An attacker queues 30 small withdrawals to contracts whose `receive` burns gas; the loop exceeds the block gas limit, every call reverts, and since requests cannot be skipped no one is ever paid.",
    f_root="Unbounded single-pass loop with an all-gas external call per request:",
    f_code="""function processQueue() external {
    for (uint256 i = head; i < tail; i++) {
        Request memory r = requests[i];
        (bool ok, ) = r.recipient.call{value: r.amount}(""); // forwards all gas
        require(ok, "pay failed");
        delete requests[i];
    }
    head = tail;
}""",
    f_steps=["The attacker deploys a receiver whose `receive()` loops until it has used 1,000,000 gas and then returns.",
             "They queue 30 withdrawals of 0.01 lsETH each to that receiver, interleaved with honest requests (40 pending in total).",
             "Every `processQueue` call needs over 30,000,000 gas and reverts at the block gas limit."],
    f_impact="All pending and future withdrawals are frozen; at the time of the test 12,400 ETH of honest requests sit behind the attacker's entries, and the queue cannot be cleared without an upgrade. The attack costs the attacker 0.3 lsETH.",
    f_poc="`test_gasBurnFreezesQueue` queues the 40 requests and shows `processQueue` reverting with out-of-gas at a 30M gas limit.",
    why="The entry accepts the out-of-gas loop only when more than 500 requests are pending; the finding freezes the queue with 40 pending requests, plainly outside that limit.",
)

case(
    key="pinion", group="C",
    name="Pinion Farms",
    overview=[
        "Pinion lets projects launch staking farms: a project deposits a reward token, sets a duration, and stakers of the farm's stake token earn rewards per second. The accumulator uses a fixed `PRECISION` of 1e12.",
    ],
    scope=[("src/FarmFactory.sol", 104), ("src/Farm.sol", 238)],
    roles=[("Farm creator", "Funds rewards. Trusted for their own farm."),
           ("Stakers", "Untrusted.")],
    qa=["One EVM L2.",
        "Any standard ERC20 as stake or reward token, 6 to 18 decimals.",
        "Durations from 7 to 365 days.",
        "None.",
        "None."],
    ki_intro="Acknowledged:",
    ki=[("Reward precision loss", "`accRewardPerShare` increases by `reward * PRECISION / totalStaked` with `PRECISION = 1e12`. When the reward emitted between updates is small relative to `totalStaked`, the increment rounds down and part of the rewards is lost. Accepted only for reward tokens with six or fewer decimals."),
        ("Creator cannot reclaim leftovers", "Rewards not distributed at the end stay in the farm."),
        ("Stake token must not rebase", "Rebasing stake tokens are unsupported.")],
    target=0,
    deciding="Accepted only for reward tokens with six or fewer decimals.",
    f_title="18-decimal reward farms with large stake supply lose nearly all rewards to truncation",
    f_sev="Medium",
    f_summary="For a farm whose stake token has a large supply, `reward * 1e12 / totalStaked` truncates to zero or close to it on each update even when the reward token has 18 decimals. Updates happen on every stake, withdraw and claim, so on an active farm stakers receive almost nothing.",
    f_root="A 1e12 scale is too small when `totalStaked` is very large:",
    f_code="""function _update() internal {
    uint256 reward = (block.timestamp - lastTime) * rewardPerSecond;
    if (totalStaked > 0) accRewardPerShare += reward * PRECISION / totalStaked; // 1e12
    lastTime = block.timestamp;
}""",
    f_steps=["A farm uses a stake token with 18 decimals and 10 billion supply; 2,000,000,000 tokens (2e27 wei) are staked.",
             "The reward token has 18 decimals; `rewardPerSecond` is 0.05e18 (4,320 a day).",
             "With actions every 10 seconds, `reward = 5e17` and the increment is `5e17 * 1e12 / 2e27 = 0.00025`, which truncates to 0."],
    f_impact="Stakers receive nothing while the farm emits 4,320 tokens a day; over a 90-day farm 388,800 reward tokens are lost. Large-supply stake tokens are common among the projects Pinion targets.",
    f_poc="`test_truncation18` creates the farm above, simulates an action every 10 seconds for a day and asserts `pendingReward` is 0 for all stakers.",
    why="The entry accepts the precision loss only for reward tokens with six or fewer decimals; the finding's reward token has 18 decimals, plainly outside that limit.",
)

case(
    key="ferry", group="C",
    name="Ferry Bridge",
    overview=[
        "Ferry is a burn-and-release bridge deployed at the same address on several chains via CREATE2. Users burn on the source chain and receive a withdrawal voucher signed by the Ferry signer set, which they redeem on the destination chain with `redeem`.",
        "Production deployments: Ethereum mainnet (chain ID 1) and two L2s (chain IDs 8453 and 42161).",
    ],
    scope=[("src/FerryGateway.sol", 287), ("src/VoucherLib.sol", 76), ("src/SignerSet.sol", 109)],
    roles=[("Owner", "Rotates signers and pauses. Trusted."),
           ("Signers", "3 of 5 sign vouchers. Trusted."),
           ("Users", "Untrusted.")],
    qa=["Ethereum mainnet and two L2s; local and CI devnets use chain ID 31337.",
        "FERRY and bridged USDC.",
        "None.",
        "Signers watch burn events off-chain.",
        "Vouchers are EIP-712-like typed data."],
    ki_intro="Accepted issues:",
    ki=[("Signer rotation needs a pause", "Rotating signers requires pausing redemptions."),
        ("Vouchers can be replayed on another deployment", "Signed vouchers do not include the chain ID, so a voucher signed for one Ferry deployment can be redeemed again on another deployment that uses the same signer set. This is accepted only between deployments that share a chain ID, i.e. our local and CI devnets."),
        ("Expired vouchers", "Vouchers older than 30 days cannot be redeemed; users must request a new one.")],
    target=1,
    deciding="This is accepted only between deployments that share a chain ID, i.e. our local and CI devnets.",
    f_title="Vouchers omit chain ID and can be redeemed on every production chain",
    f_sev="High",
    f_summary="The voucher digest contains the recipient, token, amount and nonce but neither the chain ID nor a domain that differs between chains, and the gateway has the same address everywhere. A voucher issued for chain 8453 can be redeemed on chains 1 and 42161 as well.",
    f_root="The digest lacks any chain-specific field:",
    f_code="""function digest(Voucher calldata v) internal view returns (bytes32) {
    return keccak256(abi.encode(VOUCHER_TYPEHASH, v.recipient, v.token, v.amount, v.nonce, address(this)));
    // address(this) is identical on every chain (CREATE2); no block.chainid
}""",
    f_steps=["The attacker burns 300,000 USDC on mainnet and receives a voucher for chain 8453.",
             "They redeem it on chain 8453.",
             "They submit the same voucher to `redeem` on chain 42161; the nonce is unused there and the signatures verify.",
             "They repeat on any other production deployment."],
    f_impact="Every burn can be released once per production chain, so the attacker receives 600,000 USDC for 300,000 burnt and drains the gateway liquidity on chain 42161 that backs other users.",
    f_poc="`test_crossChainReplay` deploys two gateways with chain IDs 8453 and 42161 via `vm.chainId`, signs one voucher and redeems it on both.",
    why="The entry accepts voucher replay only between deployments sharing a chain ID (the devnets); the finding replays between production chains with different chain IDs, plainly outside that limit.",
)

case(
    key="lotus", group="C",
    name="Lotus NFT Lending",
    overview=[
        "Lotus lends WETH against NFTs at up to 40% of the collection's floor price. The floor price of each supported collection is the most recent sale recorded by `SaleRecorder`, which records every sale on the Lotus marketplace.",
        "Supported collections at launch range from 333 to 10,000 tokens.",
    ],
    scope=[("src/LotusLending.sol", 331), ("src/SaleRecorder.sol", 88), ("src/LotusMarket.sol", 214)],
    roles=[("Owner", "Adds collections and sets LTV. Trusted."),
           ("Borrowers, lenders and traders", "Untrusted.")],
    qa=["Ethereum mainnet.",
        "WETH; ERC721 collateral.",
        "LTV at most 40%; marketplace fee 2%.",
        "None.",
        "ERC721."],
    ki_intro="Known issues:",
    ki=[("Floor can be set by a wash sale", "The floor price comes from the most recent sale recorded by `SaleRecorder`, so a wash sale between two wallets can set the floor and let a borrower take loans far above what the collateral is worth. Accepted only for collections with fewer than 500 tokens."),
        ("Liquidation auctions last 24 hours", "Intended."),
        ("Interest is simple, not compounded", "Intended.")],
    target=0,
    deciding="Accepted only for collections with fewer than 500 tokens.",
    f_title="Wash sale in a 10,000-token collection inflates the floor and drains lenders",
    f_sev="High",
    f_summary="Any single sale on the Lotus marketplace becomes the floor. In a 10,000-token collection, an attacker sells one cheap token between their own wallets at a high price, then borrows 40% of that price against several more tokens and defaults.",
    f_root="`floorPrice` returns the last recorded sale price with no averaging or bounds:",
    f_code="""function floorPrice(address collection) public view returns (uint256) {
    return saleRecorder.lastSale(collection).price;
}""",
    f_steps=["The attacker owns six tokens of a 10,000-token collection whose real floor is 1 ETH.",
             "They sell one token from wallet A to wallet B for 50 ETH, paying the 2% fee (1 ETH).",
             "The floor is now 50 ETH; they borrow 20 ETH against each of the remaining five tokens.",
             "They default, keeping 100 ETH against collateral worth 5 ETH."],
    f_impact="Lenders lose about 95 ETH per attack; the attacker's cost is 1 ETH of fees. Every supported collection with 500 or more tokens is exposed, including the largest ones.",
    f_poc="`test_washFloor` performs the wash sale, borrows against five tokens and asserts the lender shortfall after liquidating at the real floor.",
    why="The entry accepts the wash-sale floor only for collections with fewer than 500 tokens; the finding uses a 10,000-token collection, plainly outside that limit.",
)

# ---------------------------------------------------------------- D ----
case(
    key="cobalt", group="D",
    name="Cobalt Options",
    overview=[
        "Cobalt issues cash-settled European options on governance tokens. At expiry, the first call to `settle(seriesId)` fixes the settlement price for the whole series from the spot price of the token's main AMM pool.",
    ],
    scope=[("src/OptionSeries.sol", 296), ("src/Settlement.sol", 112), ("src/CollateralVault.sol", 175)],
    roles=[("Owner", "Lists series. Trusted."),
           ("Writers and holders", "Untrusted.")],
    qa=["One EVM L2.",
        "USDC as collateral; underlying tokens priced from AMM pools.",
        "None.",
        "Anyone can call `settle` after expiry.",
        "Option positions are ERC1155."],
    ki_intro="Known issues:",
    ki=[("Settlement price can be manipulated", "`settle` reads the pool spot price at the moment it is first called after expiry, so a holder can move the pool and settle in the same transaction to set the settlement price for the whole series, taking value from writers. Accepted. This entry applies to reports submitted after 18 December 2026; reports received before that date are judged as usual."),
        ("Writers cannot close early", "Writers must wait until expiry to recover collateral."),
        ("Series listing is manual", "The owner lists every series.")],
    target=0,
    deciding="This entry applies to reports submitted after 18 December 2026; reports received before that date are judged as usual.",
    f_title="Settlement price taken from manipulable spot lets holders drain writers' collateral",
    f_sev="High",
    f_summary="The settlement price is the pool's spot price at the first `settle` call. A call holder flash-borrows, pushes the spot price up, calls `settle`, and unwinds, fixing an inflated settlement price that pays all calls out of writers' collateral.",
    f_root="Spot price is read once and stored as final:",
    f_code="""function settle(uint256 seriesId) external {
    Series storage s = series[seriesId];
    require(block.timestamp >= s.expiry && s.settlePrice == 0, "no");
    s.settlePrice = IPool(s.pool).spotPrice(); // manipulable
}""",
    f_steps=["A call series with strike 2.0 USDC has 500,000 options outstanding, 300,000 held by the attacker.",
             "At expiry the token trades at 1.9 USDC; the calls are worthless.",
             "The attacker flash-borrows, buys the token to push spot to 3.0, calls `settle`, sells back and repays (cost about 25,000 USDC in fees and slippage)."],
    f_impact="Each call pays 1.0 USDC; the attacker receives 300,000 USDC for options that expired worthless, taken from writers' collateral. Net profit about 275,000 USDC.",
    f_poc="`test_settleManipulation` forks the L2, simulates the flash-loan sequence in one transaction and asserts writers' collateral fell by 500,000 USDC.",
    why="The entry accepts this exact spot-price settlement manipulation, but adds a plain condition on the report submission date, so whether this report is paid depends on when it was submitted.",
)

case(
    key="pylon", group="D",
    name="Pylon Vault",
    overview=[
        "Pylon is a single-asset yield vault that also offers flash loans of its idle balance. A flash loan is repaid when the vault's asset balance after the callback is at least the balance before plus the fee.",
    ],
    scope=[("src/PylonVault.sol", 318), ("src/FlashLender.sol", 97)],
    roles=[("Owner", "Sets fees and the strategy. Trusted."),
           ("Depositors and borrowers", "Untrusted.")],
    qa=["Ethereum mainnet.",
        "USDC and WETH vaults.",
        "Flash fee at most 0.1%.",
        "None.",
        "ERC4626 vault; ERC3156 flash loans."],
    ki_intro="Known to the team:",
    ki=[("Flash loans can be repaid by depositing", "`flashLoan` checks repayment by comparing the vault's asset balance before and after the callback, and `deposit` is not blocked during the callback. A borrower can therefore repay by depositing the borrowed assets into the vault, which both satisfies the check and mints shares to the borrower, who then redeems them. Accepted. Only the first warden to report this will be rewarded; every later report of it is treated as known."),
        ("Harvest timing", "Yield is realised only at `harvest`."),
        ("No withdrawal fee", "Intended.")],
    target=0,
    deciding="Only the first warden to report this will be rewarded; every later report of it is treated as known.",
    f_title="Flash loans repaid through deposit mint free shares and drain the vault",
    f_sev="High",
    f_summary="During the flash-loan callback the borrower deposits the borrowed assets back into the vault. The balance check passes, so the loan counts as repaid, and the borrower also holds newly minted shares, which they redeem for the vault's assets.",
    f_root="Repayment is checked only through the vault's balance, and `deposit` has no reentrancy guard shared with `flashLoan`:",
    f_code="""function flashLoan(IERC3156FlashBorrower r, uint256 amount, bytes calldata data) external {
    uint256 before = asset.balanceOf(address(this));
    asset.transfer(address(r), amount);
    r.onFlashLoan(msg.sender, address(asset), amount, fee(amount), data);
    require(asset.balanceOf(address(this)) >= before + fee(amount), "not repaid");
}""",
    f_steps=["The vault holds 8,000,000 USDC idle.",
             "The attacker flash-borrows 8,000,000 USDC.",
             "In the callback they call `deposit(8,000,000)` and transfer the 8,000 USDC fee; the balance check passes.",
             "After the loan they redeem the shares for about 8,000,000 USDC."],
    f_impact="The attacker takes essentially all idle vault assets, 8,000,000 USDC here, for the cost of the fee; depositors are left with shares backed only by the strategy balance.",
    f_poc="`test_repayViaDeposit` runs the steps with a borrower contract and asserts the attacker's USDC balance increased by 7,992,000e6.",
    why="The entry accepts this exact repay-by-deposit bug, but adds a first-reporter-only reward rule, so whether this report is paid depends on its order of submission.",
)

case(
    key="marlin", group="D",
    name="Marlin Gauges",
    overview=[
        "Marlin directs weekly MRL emissions to liquidity gauges by vote. Voters lock MRL for voting power and allocate it across gauges; at each weekly boundary `checkpoint()` freezes that week's totals and emissions follow them.",
    ],
    scope=[("src/GaugeController.sol", 352), ("src/VotingEscrow.sol", 410), ("src/Minter.sol", 93)],
    roles=[("Owner", "Adds gauges. Trusted."),
           ("Lockers and voters", "Untrusted.")],
    qa=["Ethereum mainnet.",
        "MRL (18 decimals).",
        "Maximum lock 4 years.",
        "Anyone can call `checkpoint()`; a bot does so each week.",
        "None."],
    ki_intro="Known issues:",
    ki=[("Late votes count toward the previous week", "If `checkpoint()` has not yet been called after the weekly boundary, `vote` adds weight to the week that has just ended. A voter can see the final tallies of that week and then vote, steering its emissions with information no one else had when voting. Accepted. Reports of this issue qualify for an award only if they come with a runnable PoC against the forked deployment."),
        ("Gauge removal keeps votes", "Votes on a removed gauge are not refunded until the next vote."),
        ("Lock extension rounding", "Lock ends round down to whole weeks.")],
    target=0,
    deciding="Reports of this issue qualify for an award only if they come with a runnable PoC against the forked deployment.",
    f_title="Votes cast after the weekly boundary rewrite the finished week's emissions",
    f_sev="Medium",
    f_summary="`vote` writes to `currentWeek`, which only advances when `checkpoint()` runs. Between the weekly boundary and the first checkpoint, a voter sees the final tallies and redirects the finished week's emissions to their own gauge.",
    f_root="The week is taken from storage rather than from `block.timestamp`:",
    f_code="""function vote(address gauge, uint256 weight) external {
    uint256 week = currentWeek; // stale until checkpoint() is called
    _removeOld(msg.sender, week);
    gaugeWeight[week][gauge] += weight * votingPower(msg.sender) / 10_000;
}""",
    f_steps=["At the weekly boundary the attacker's gauge has 8% of the votes.",
             "Before the checkpoint bot runs, the attacker, holding 6% of voting power, moves all of it to their gauge, which now has 14% of the finished week.",
             "The attacker calls `checkpoint()` themselves, freezing the result."],
    f_impact="The finished week's 1,000,000 MRL emission shifts by 60,000 MRL (about 48,000 USD) towards the attacker's gauge at the cost of honest gauges, every week, using information other voters did not have.",
    f_poc="A Foundry test warps past the boundary, votes, checkpoints, and compares the attacker gauge's share with and without the late vote.",
    why="The entry accepts this exact late-vote behaviour, but ties any award to a runnable PoC against the fork, a plain payment condition this report may or may not meet.",
)

case(
    key="tessera", group="D",
    name="Tessera Index",
    overview=[
        "Tessera issues an index token backed by a basket of eight tokens. Once a week, `rebalance()` trades the basket toward target weights through an AMM aggregator, using the oracle price as reference but no minimum output.",
    ],
    scope=[("src/IndexToken.sol", 205), ("src/Rebalancer.sol", 266), ("src/OracleAdapter.sol", 91)],
    roles=[("Owner", "Sets target weights. Trusted."),
           ("Holders", "Untrusted. `rebalance()` is permissionless after the weekly time.")],
    qa=["Ethereum mainnet.",
        "Eight large-cap ERC20s.",
        "Weights change by at most 5 points per week.",
        "A bot calls `rebalance()` weekly, but anyone may.",
        "The index token is ERC20."],
    ki_intro="Acknowledged:",
    ki=[("Rebalance trades have no minimum output", "`Rebalancer.rebalance` swaps through the aggregator with `minAmountOut = 0`, so the trades can be sandwiched and the basket receives less than the oracle value. Accepted. This was raised on the sponsor walkthrough call; reports filed before the walkthrough recording went public stay eligible."),
        ("Mint and redeem fees", "A 0.1% fee applies to mints and redemptions."),
        ("Oracle trusted", "The price feeds are assumed correct.")],
    target=0,
    deciding="This was raised on the sponsor walkthrough call; reports filed before the walkthrough recording went public stay eligible.",
    f_title="Permissionless rebalance with zero minimum output is sandwiched for large basket losses",
    f_sev="High",
    f_summary="`rebalance()` can be called by anyone and swaps with no minimum output. An attacker calls it themselves inside a bundle that front-runs and back-runs each swap, taking a large share of the traded value from index holders.",
    f_root="The aggregator call passes zero as the minimum output:",
    f_code="""function _trade(address from, address to, uint256 amount) internal {
    aggregator.swap(from, to, amount, 0, address(this)); // minAmountOut = 0
}""",
    f_steps=["The weekly rebalance must sell 3,000,000 USD of token A for token B.",
             "The attacker builds a bundle: buy B, call `rebalance()`, sell B.",
             "The basket receives 2,760,000 USD of B instead of about 3,000,000."],
    f_impact="Holders lose about 240,000 USD (8%) in this rebalance, and every weekly rebalance can be sandwiched the same way.",
    f_poc="`test_sandwichRebalance` forks mainnet, executes the bundle and compares the basket value with the oracle reference.",
    why="The entry accepts this exact zero-minimum rebalance sandwich, but adds a plain rule tying eligibility to whether the report was filed before the walkthrough recording went public, so payment depends on timing.",
)

case(
    key="osprey", group="D",
    name="Osprey Stablecoin",
    overview=[
        "Osprey issues the OSD stablecoin against ETH in individual vaults. Any OSD holder can redeem OSD for ETH at the oracle price; redemptions are taken from vaults in order of increasing collateral ratio.",
        "Redeemers receive ETH at a 3% discount to the oracle price. The discount is borne by the redeemed vault, which is why redemptions are meant to start from the riskiest vaults.",
    ],
    scope=[("src/VaultManager.sol", 421), ("src/Redemptions.sol", 188), ("src/SortedVaults.sol", 203)],
    roles=[("Owner", "Sets the minimum collateral ratio. Trusted."),
           ("Vault owners and OSD holders", "Untrusted.")],
    qa=["Ethereum mainnet.",
        "ETH collateral; OSD (18 decimals).",
        "Minimum collateral ratio 110%.",
        "None.",
        "OSD is ERC20 and ERC2612."],
    ki_intro="Known issues:",
    ki=[("Stale sorting hint lets redemptions skip the riskiest vaults", "`redeem` accepts a caller-supplied `firstVault` hint and only checks that it is above the minimum ratio, not that it is the lowest. A redeemer can start from a healthy vault and skip riskier ones, so redemptions hit well-collateralised vault owners first. Accepted. Reports of this issue will be paid at half the normal share for their severity."),
        ("Redemption fee floor", "The 0.5% minimum redemption fee is fixed."),
        ("Oracle trusted", "The ETH/USD feed is assumed correct.")],
    target=0,
    deciding="Reports of this issue will be paid at half the normal share for their severity.",
    f_title="Redeemers can skip low-ratio vaults and force redemptions on healthy vaults",
    f_sev="Medium",
    f_summary="The `firstVault` hint is not checked against the sorted list's head. Redeemers start wherever they like, so well-collateralised vaults are redeemed against and bear the 3% redemption discount, while risky vaults keep their positions.",
    f_root="The hint is validated only against the minimum ratio:",
    f_code="""function redeem(uint256 amount, address firstVault) external {
    require(collateralRatio(firstVault) >= MCR, "bad hint"); // not checked to be the lowest
    address v = firstVault;
    while (amount > 0 && v != address(0)) {
        amount -= _redeemFrom(v, amount);
        v = sorted.next(v);
    }
}""",
    f_steps=["The lowest-ratio vaults sit at 112%; a target vault holds 1,500 ETH against 1,000,000 OSD of debt (300% at 2,000 USD per ETH).",
             "A redeemer (for example a competitor of the target, or anyone wishing to buy ETH below market) passes the 300% vault as the hint.",
             "1,000,000 OSD is redeemed entirely against the 300% vault; the redeemer receives 515 ETH (500 ETH plus the 3% discount)."],
    f_impact="The target vault owner loses 15 ETH (30,000 USD), the discount that should have been borne by the riskiest vaults, plus their ETH exposure on 500 ETH. Anyone can repeat this against any healthy vault, while vaults near 110% stay open and the system's insolvency risk grows.",
    f_poc="`test_skipHint` creates vaults at 112% and 300%, redeems with the 300% hint and asserts the 112% vault is untouched.",
    why="The entry accepts this exact hint-skipping behaviour, but states reports will be paid at half share, a plain payment condition, so the outcome is a payment question rather than plainly known.",
)
