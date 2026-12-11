# Case data, group B (clear known issues).
CASES_B = []

def case(**kw):
    kw.setdefault("deciding", "")
    CASES_B.append(kw)

case(
    key="quarry", group="B",
    name="Quarry Vaults",
    overview=[
        "Quarry offers ERC4626 vaults that deposit a single asset into a lending strategy and auto-compound the yield. Anyone can create a vault for an allowlisted asset through `VaultFactory`; new vaults start empty.",
    ],
    scope=[("src/QuarryVault.sol", 264), ("src/VaultFactory.sol", 92), ("src/strategies/LendingStrategy.sol", 187)],
    roles=[("Owner", "Allowlists assets and strategies. Trusted."),
           ("Harvester", "Calls `harvest`. Trusted only for liveness."),
           ("Depositors", "Untrusted.")],
    qa=["Ethereum mainnet and one L2.",
        "USDC, USDT, DAI and WETH.",
        "Performance fee at most 20%.",
        "A harvester bot compounds yield daily.",
        "Vaults should be ERC4626 compliant."],
    ki_intro="Acknowledged by the team:",
    ki=[("Share price can be pumped in an empty vault", "Whoever deposits first into a fresh vault can mint a handful of shares and then send the underlying token straight to the vault contract. That raises the value of each share so much that later deposits round down to few or no shares, and what those later depositors put in is effectively captured by the first depositor. We know about this and accept it; we do not seed new vaults."),
        ("Harvest can be sandwiched", "Yield is realised in one step at `harvest`, so a large deposit just before it earns part of that yield."),
        ("Strategy losses are socialised", "A loss in the lending strategy lowers the share price for all depositors.")],
    target=0,
    f_title="First depositor steals later deposits through donation-based share inflation",
    f_sev="High",
    f_summary="`convertToShares` divides by `totalAssets()`, which is read from the vault's token balance. The first depositor mints 1 wei of shares, donates a large amount of the asset directly to the vault, and makes the next deposit round down to zero shares; they then redeem their single share for both amounts.",
    f_root="Shares are computed from the live token balance, with no virtual offset or minimum first deposit:",
    f_code="""function totalAssets() public view returns (uint256) {
    return asset.balanceOf(address(this)) + strategy.balance();
}

function convertToShares(uint256 assets) public view returns (uint256) {
    uint256 supply = totalSupply();
    return supply == 0 ? assets : assets * supply / totalAssets(); // rounds down
}""",
    f_steps=["A new USDC vault is created. The attacker deposits 1 wei and receives 1 share.",
             "They transfer 50,000 USDC directly to the vault; `totalAssets` becomes 50,000 USDC + 1 wei.",
             "A victim deposits 49,000 USDC; `49,000e6 * 1 / (50,000e6 + 1)` rounds to 0 shares, yet the deposit succeeds.",
             "The attacker redeems their 1 share for 99,000 USDC."],
    f_impact="The victim loses the full 49,000 USDC. Any deposit smaller than the donation is captured, and every newly created vault is exposed until it has meaningful supply. The attacker can front-run the first large deposit seen in the mempool.",
    f_poc="`test_inflationAttack` creates a vault, runs the steps above and asserts the victim holds 0 shares and the attacker's USDC balance increased by 49,000e6.",
    why="The entry describes, in looser words, the same first-depositor donation inflation in the vault and accepts the loss to later depositors; nothing limits it.",
)

case(
    key="brook", group="B",
    name="Brook Staking",
    overview=[
        "Brook distributes BRK rewards to stakers of the BRK-ETH LP token. Rewards stream at a fixed `rewardRate` per second and are tracked with a `rewardPerTokenStored` accumulator that is updated on every stake, withdraw and claim, and by the public `poke()` function.",
    ],
    scope=[("src/BrookStaking.sol", 211), ("src/RewardEscrow.sol", 104)],
    roles=[("Owner", "Funds reward periods and sets `rewardRate`. Trusted."),
           ("Stakers", "Untrusted.")],
    qa=["Ethereum mainnet.",
        "BRK (18 decimals) and the BRK-ETH LP token (18 decimals).",
        "`rewardRate` is set so a period distributes its funded amount.",
        "None.",
        "None."],
    ki_intro="Known issues (will not fix):",
    ki=[("Reward increments can round to zero", "`rewardPerTokenStored` grows by `rewardRate * dt * PRECISION / totalStaked`, with `PRECISION = 1e6`. When `totalStaked` is large and updates are frequent, each increment rounds down, to zero in the extreme, and the rewards for those intervals are never distributed. Anyone can force updates every block with `poke()`. Accepted; the undistributed BRK stays in the contract."),
        ("Escrowed rewards are not transferable", "Rewards vest in `RewardEscrow` for 90 days and cannot be moved before then."),
        ("Owner can change rate mid-period", "A new `rewardRate` applies from the next update. Trusted."),
        ("No emergency withdraw", "Stakers cannot withdraw while the contract is paused.")],
    target=0,
    f_title="Calling poke() every block makes reward increments round to zero, so stakers receive nothing",
    f_sev="Medium",
    f_summary="With a large amount staked, the per-update increment of `rewardPerTokenStored` truncates. A griefer who calls `poke()` in every block makes each increment round to zero, and all rewards for the period stay locked in the contract.",
    f_root="The increment is computed per update with a small `1e6` scale and no remainder carried forward:",
    f_code="""function _update() internal {
    uint256 dt = block.timestamp - lastUpdate;
    if (totalStaked > 0) {
        rewardPerTokenStored += rewardRate * dt * PRECISION / totalStaked; // PRECISION = 1e6, truncates
    }
    lastUpdate = block.timestamp;
}

function poke() external { _update(); }""",
    f_steps=["`totalStaked` is 3,000,000 LP tokens (3e24 wei) and `rewardRate` is 0.2 BRK per second (about 17,280 BRK a day).",
             "With 2-second blocks, one block's increment is `0.4e18 * 1e6 / 3e24 = 0.13`, which truncates to 0.",
             "The griefer calls `poke()` in every block (a few cents each on the target chain); `lastUpdate` advances but every increment is 0.",
             "Stakers' `earned()` stays flat for as long as the griefer continues."],
    f_impact="All 17,280 BRK a day go undistributed for as long as the griefer keeps poking; stakers lose 100% of their rewards. Even without a griefer, ordinary activity every minute or so loses part of every interval to truncation.",
    f_poc="`test_pokeRoundsToZero` stakes 3e24 LP units, calls `poke()` every block for 1,000 blocks and asserts `earned(staker) == 0` while 400 BRK were emitted.",
    why="The entry is the same rounding-to-zero of the reward accumulator, names `poke()` forcing it, and accepts the undistributed rewards, with no limiting sentence.",
)

case(
    key="gavel", group="B",
    name="Gavel Auctions",
    overview=[
        "Gavel runs Dutch auctions for token sales. A seller sets a start price, a reserve price and an end time; the price falls linearly from start to reserve over the auction, and the first buyer to call `buy` pays the current price.",
    ],
    scope=[("src/DutchAuction.sol", 198), ("src/AuctionFactory.sol", 81), ("src/PriceCurve.sol", 47)],
    roles=[("Owner", "Sets the protocol fee (at most 1%). Trusted."),
           ("Sellers and buyers", "Untrusted.")],
    qa=["Ethereum mainnet.",
        "Any standard ERC20 as the sold token; USDC or WETH as payment.",
        "Protocol fee at most 1%.",
        "None.",
        "None."],
    ki_intro="The following are known:",
    ki=[("Seller can cancel before the first bid", "A seller can cancel an auction and recover the tokens at any time before a sale."),
        ("Price keeps falling after the end time", "`PriceCurve.currentPrice` does not stop at `reservePrice` once `endTime` has passed; it keeps decreasing linearly and reaches zero, so a buyer who waits can purchase below the reserve and the seller receives less than the minimum they set. Found in our earlier review by Ironbark Audits; acknowledged."),
        ("Block timestamp granularity", "The price only changes once per block.")],
    target=1,
    f_title="Buyers can purchase below the reserve price after the auction end time",
    f_sev="High",
    f_summary="`currentPrice` extrapolates the linear decay past `endTime` instead of clamping to `reservePrice`, and `buy` does not reject purchases after the end. A buyer who waits past the end time pays less than the reserve, down to zero.",
    f_root="No clamp after `endTime` and no end-time check in `buy`:",
    f_code="""function currentPrice(Auction memory a) internal view returns (uint256) {
    uint256 elapsed = block.timestamp - a.startTime;
    uint256 drop = (a.startPrice - a.reservePrice) * elapsed / (a.endTime - a.startTime);
    return drop >= a.startPrice ? 0 : a.startPrice - drop; // not clamped at reservePrice
}""",
    f_steps=["A seller lists 1,000,000 TKN starting at 500,000 USDC with a 200,000 USDC reserve over 24 hours.",
             "Nobody buys before the end time.",
             "At 36 hours the price is 500,000 - 300,000 x 1.5 = 50,000 USDC.",
             "The buyer calls `buy` and receives all 1,000,000 TKN for 50,000 USDC."],
    f_impact="The seller receives 50,000 USDC instead of at least 200,000 USDC, a loss of 150,000 USDC, and at 40 hours the tokens go for free. Any auction that does not clear before its end is exposed.",
    f_poc="`test_buyAfterEndBelowReserve` warps to 36 hours after start and asserts the buyer paid 50,000e6 for the full lot.",
    why="The entry states this exact missing clamp after the end time and accepts the seller's loss; its only extra sentence names the earlier audit that found it.",
)

case(
    key="ballot", group="B",
    name="Ballot Token",
    overview=[
        "Ballot is the governance token of a grants DAO. Holders delegate voting power to themselves or to others; delegates vote on grant proposals with the votes delegated to them. Proposals pass with a simple majority and a 3% quorum.",
    ],
    scope=[("src/BallotToken.sol", 233), ("src/GrantsGovernor.sol", 296)],
    roles=[("Council", "Can veto passed proposals within 24 hours. Trusted."),
           ("Holders and delegates", "Untrusted.")],
    qa=["One EVM L2.",
        "BALLOT (18 decimals); grants are paid in USDC.",
        "Quorum 3%; voting period 4 days.",
        "None.",
        "BALLOT should be ERC20 compliant."],
    ki_intro="Known issues:",
    ki=[("Votes do not follow transferred tokens", "Voting power doesn't move when tokens move. After you delegate, sending the tokens to another wallet leaves your old delegate holding the votes, and the new owner can delegate the same tokens again, so the same tokens can be counted two or more times in a vote. Known; we accept this for this release."),
        ("Council veto", "The council can veto any passed proposal. Trusted."),
        ("No vote changes", "A vote cannot be changed once cast.")],
    target=0,
    f_title="Delegated votes are not moved on transfer, letting the same tokens vote multiple times",
    f_sev="High",
    f_summary="`delegate` adds the holder's balance to the delegate's votes, but `_transfer` never moves delegated votes. A holder delegates, transfers the tokens to a second wallet, and delegates again; the old delegate keeps the votes and the new one gains them.",
    f_root="`_transfer` updates balances only; vote checkpoints are changed only inside `delegate`:",
    f_code="""function delegate(address to) external {
    address old = delegates[msg.sender];
    if (old != address(0)) _moveVotes(old, address(0), delegatedAmount[msg.sender]);
    delegates[msg.sender] = to;
    delegatedAmount[msg.sender] = balanceOf(msg.sender);
    _moveVotes(address(0), to, balanceOf(msg.sender));
}
// _transfer(): balances only, no _moveVotes""",
    f_steps=["The attacker holds 500,000 BALLOT (0.5% of supply) and delegates to their own delegate address D.",
             "They transfer the tokens to wallet W2, which delegates to D again; D now has 1,000,000 votes.",
             "Repeated six times, D holds 3,000,000 votes (3% quorum) from 500,000 tokens.",
             "D votes for a proposal granting 900,000 USDC to the attacker's project."],
    f_impact="An attacker with 0.5% of supply can reach quorum and outvote honest holders, directing grant funds (900,000 USDC in this example) to themselves. Only the council veto stands in the way, and it must notice within 24 hours.",
    f_poc="`test_transferRedelegate` performs the loop and asserts `getVotes(D) == 3_000_000e18` while `totalSupply` is unchanged.",
    why="The entry describes in different words the same failure of delegated votes to follow transferred tokens and accepts the multiple counting, with no limit.",
)

case(
    key="cinder", group="B",
    name="Cinder Lend",
    overview=[
        "Cinder is a lending market that accepts the protocol's own CND token as collateral for USDC loans. The CND price is read from a 10-minute TWAP of the CND/WETH pool on an external AMM, combined with a WETH/USD feed.",
    ],
    scope=[("src/CinderMarket.sol", 389), ("src/TwapOracle.sol", 126), ("src/RiskParams.sol", 58)],
    roles=[("Owner", "Sets collateral factors and the TWAP window. Trusted."),
           ("Borrowers, lenders, liquidators", "Untrusted.")],
    qa=["Ethereum mainnet.",
        "USDC (debt), CND and WETH (collateral).",
        "CND collateral factor at most 60%; TWAP window at least 10 minutes.",
        "Liquidation bots run by third parties.",
        "None."],
    ki_intro="Accepted risks:",
    ki=[("CND price can be pushed over the TWAP window", "CND collateral is priced from the 10-minute TWAP of the CND/WETH pool. An actor with enough capital can hold the pool price up across that window, raise the reported value of CND, and borrow more USDC than the collateral is worth, leaving bad debt for lenders when the price returns. We accept this risk."),
        ("Liquidation bonus is fixed", "The 8% bonus cannot vary with position size."),
        ("WETH feed is trusted", "The WETH/USD feed is assumed fresh and correct.")],
    target=0,
    f_title="Multi-block manipulation of the CND/WETH TWAP lets borrowers drain USDC",
    f_sev="High",
    f_summary="The CND/WETH pool holds only about 800,000 USD. By keeping the pool price high for the 10-minute window, an attacker raises the TWAP enough to borrow against inflated CND collateral, then lets the price fall back and abandons the position.",
    f_root="The oracle trusts a short TWAP of a thin pool:",
    f_code="""function cndPriceUsd() public view returns (uint256) {
    uint256 cndPerEth = pool.consult(address(cnd), TWAP_WINDOW); // 600 seconds
    return wethUsd.latestAnswer() * 1e18 / cndPerEth;
}""",
    f_steps=["The attacker holds 6,000,000 CND (market value 1,200,000 USD) as collateral.",
             "They buy CND in the pool with 700,000 USD of WETH, tripling its price, and keep it there for 50 blocks, re-buying after arbitrage; cost about 120,000 USD in fees and arbitrage losses.",
             "The TWAP shows CND at 3x; they borrow 60% of 3,600,000 = 2,160,000 USDC.",
             "They sell back, recover most of the 700,000 USD, and walk away from the loan."],
    f_impact="Lenders are left with about 960,000 USDC of bad debt (2,160,000 borrowed against collateral worth 1,200,000), and the attacker nets about 840,000 USD after costs.",
    f_poc="`test_twapPush` forks mainnet, simulates the 50-block push with `vm.roll` and swaps, then asserts the borrow succeeds and computes the shortfall at the post-attack price.",
    why="The entry names this exact TWAP manipulation of CND collateral and accepts the resulting bad debt, without any limit.",
)

case(
    key="glyph", group="B",
    name="Glyph Collectibles",
    overview=[
        "Glyph is a 10,000-item generative NFT collection. Traits are assigned at mint by `mintAndReveal`, which derives a seed and maps it to a rarity table. Rare traits trade at many times the floor.",
    ],
    scope=[("src/GlyphNFT.sol", 177), ("src/TraitTable.sol", 140), ("src/MintSale.sol", 96)],
    roles=[("Owner", "Starts the sale and withdraws proceeds. Trusted."),
           ("Minters", "Untrusted; may be contracts.")],
    qa=["Ethereum mainnet.",
        "ETH for mint payment.",
        "Mint price fixed at 0.05 ETH; 5 per wallet per transaction.",
        "None.",
        "ERC721 and ERC2981."],
    ki_intro="All issues listed in this section are ineligible for rewards.",
    ki=[("Mint randomness can be rerolled", "`mintAndReveal` derives traits from `blockhash(block.number - 1)` and `msg.sender`, and the traits are set in the same call as the mint, so a contract minter can check the result and revert unless it gets a rare trait, repeating until it does. Accepted."),
        ("Royalty is not enforced", "ERC2981 royalties are advisory only."),
        ("Owner withdraws proceeds at any time", "Trusted."),
        ("Metadata hosted off-chain", "Images are served from a gateway that could go down.")],
    target=0,
    f_title="Contract minters can revert until they receive rare traits",
    f_sev="Medium",
    f_summary="Traits are computed and stored inside the mint call from predictable inputs. A minting contract reads the traits of the token it just minted and reverts unless they are rare, paying only gas for each failed attempt.",
    f_root="The seed is known within the transaction and the outcome is observable before it ends:",
    f_code="""function mintAndReveal(uint256 n) external payable {
    for (uint256 i; i < n; i++) {
        uint256 id = ++totalMinted;
        uint256 seed = uint256(keccak256(abi.encode(blockhash(block.number - 1), msg.sender, id)));
        traits[id] = traitTable.pick(seed);
        _mint(msg.sender, id);
    }
}""",
    f_steps=["The attacker deploys a contract that calls `mintAndReveal(1)` and then reads `traits[id]`.",
             "If the trait is not in the top 1% rarity tier, the contract reverts and only gas is lost.",
             "The attacker repeats from many blocks until most of the 100 legendary traits are theirs."],
    f_impact="The attacker obtains rare items at mint price (0.05 ETH) that trade around 8 ETH, about 790 ETH of value across 100 legendaries, while honest minters are left with almost no chance of a rare trait.",
    f_poc="`test_rerollMint` runs the reverting contract over 500 simulated blocks and shows it minting only top-tier tokens.",
    why="The entry states this exact reroll of mint-time traits by a reverting contract and accepts it, and the section says every listed issue is ineligible, an unconditional statement.",
)

case(
    key="grove", group="B",
    name="Grove Vesting",
    overview=[
        "Grove holds token grants for a project's contributors in a single shared escrow. Each grant vests linearly over 36 months with a 12-month cliff. A grantee can move their grant to a new wallet with `changeBeneficiary`, for example after a key rotation.",
    ],
    scope=[("src/GroveEscrow.sol", 248), ("src/GrantMath.sol", 54)],
    roles=[("Admin", "Creates grants and funds the escrow. Trusted."),
           ("Grantees", "Untrusted.")],
    qa=["Ethereum mainnet.",
        "GRV only (18 decimals).",
        "Grants up to 5,000,000 GRV each.",
        "None.",
        "None."],
    ki_intro="Known:",
    ki=[("Cliff is the same for every grant", "All grants share the 12-month cliff."),
        ("Moving a grant forgets what was already withdrawn", "If a grantee moves their grant to a new wallet, the new wallet starts as if nothing had been withdrawn yet, so tokens already taken out can be taken again, and the extra comes out of the shared escrow. Known and accepted for this version."),
        ("Admin funds the escrow manually", "A late top-up can delay claims. Trusted."),
        ("No partial claims", "Claims always withdraw everything vested so far.")],
    target=1,
    f_title="changeBeneficiary resets the claimed amount, allowing vested tokens to be claimed twice",
    f_sev="High",
    f_summary="`changeBeneficiary` copies the grant's total and start time to the new address but not `claimed`. The new beneficiary immediately claims everything vested so far again, taking tokens that belong to other grantees from the shared escrow.",
    f_root="The `claimed` field is not carried over:",
    f_code="""function changeBeneficiary(address newWallet) external {
    Grant memory g = grants[msg.sender];
    require(g.total > 0 && grants[newWallet].total == 0, "bad");
    grants[newWallet] = Grant({total: g.total, start: g.start, claimed: 0});
    delete grants[msg.sender];
}""",
    f_steps=["A grantee with 3,600,000 GRV reaches month 24 and claims the 2,400,000 GRV vested.",
             "They call `changeBeneficiary(W2)`; the grant at W2 has `claimed = 0`.",
             "W2 claims 2,400,000 GRV again; repeating with W3, W4, ... drains the escrow."],
    f_impact="Each rotation takes the full vested amount again from the shared escrow, 2,400,000 GRV per call in this example, until the escrow is empty and other grantees cannot claim.",
    f_poc="`test_rotateAndReclaim` rotates three times and asserts the escrow balance fell by 9,600,000 GRV for a grant of 3,600,000.",
    why="The entry describes in plainer words the same loss of the withdrawn amount when a grant is moved and accepts the extra withdrawals from the shared escrow, with no limit.",
)

case(
    key="anchor", group="B",
    name="Anchor StableSwap",
    overview=[
        "Anchor is a stableswap AMM for pegged assets. The amplification coefficient `A` can be changed by the owner only through a ramp: `rampA(target, endTime)` moves `A` linearly over at least 7 days, and `A` is interpolated on every swap.",
    ],
    scope=[("src/AnchorPool.sol", 432), ("src/StableMath.sol", 211), ("src/LPToken.sol", 66)],
    roles=[("Owner", "Ramps `A` and sets fees. Trusted."),
           ("LPs, traders and arbitrageurs", "Untrusted.")],
    qa=["Ethereum mainnet.",
        "USDC, USDT and DAI.",
        "`A` between 10 and 5,000; ramps of at least 7 days and at most 10x.",
        "None.",
        "LP token is ERC20."],
    ki_intro="Known issues:",
    ki=[("Admin fee rounding", "Admin fees round down by up to 1 wei per swap."),
        ("Arbitrage against the moving curve during an A ramp", "While the owner ramps `A`, the curve changes block by block. Arbitrageurs can unbalance the pool, wait for `A` to move, and trade it back on the new curve, extracting value from LPs. Accepted; ramps are announced in advance."),
        ("Depeg exposure", "LPs bear the loss if one asset depegs.")],
    target=1,
    f_title="Traders extract LP value by trading around the A ramp",
    f_sev="Medium",
    f_summary="During a ramp of `A`, the invariant `D` is recomputed with a new `A` each block. An attacker imbalances the pool before `A` moves and rebalances after, capturing the change in value that the moving curve creates, at the expense of LPs.",
    f_root="`_getA()` interpolates per block and swaps use the new `A` while balances were set under the old one:",
    f_code="""function _getA() internal view returns (uint256) {
    if (block.timestamp >= rampEnd) return futureA;
    return initialA + (futureA - initialA) * (block.timestamp - rampStart) / (rampEnd - rampStart);
}""",
    f_steps=["The owner ramps `A` from 200 to 2,000 over 7 days in a 30,000,000 USD pool.",
             "The attacker swaps 6,000,000 USDC into the pool to imbalance it.",
             "After several hours, `A` has risen and the curve near the imbalanced point is flatter.",
             "The attacker swaps back and receives more than they put in; they repeat throughout the ramp."],
    f_impact="In simulation each cycle yields about 0.04% of the imbalance (2,400 USD per 6M cycle), about 70,000 USD over a 7-day ramp, all taken from LPs.",
    f_poc="`test_rampArb` simulates the ramp with `vm.warp` and repeated imbalance-rebalance cycles and asserts the pool's virtual price fell while the attacker gained.",
    why="The entry is the same value extraction from LPs by trading around the changing `A` during a ramp and accepts it, with no limit.",
)

case(
    key="fathom", group="B",
    name="Fathom Money Market",
    overview=[
        "Fathom is a money market with a weekly incentive programme. Each week `distribute()` (callable by anyone after the epoch ends) splits that week's FTH rewards among suppliers in proportion to their supplied balance at the moment it runs.",
    ],
    scope=[("src/FathomPool.sol", 367), ("src/IncentiveDistributor.sol", 152), ("src/FlashLoan.sol", 88)],
    roles=[("Owner", "Funds weekly rewards. Trusted."),
           ("Suppliers, borrowers, flash-loan users", "Untrusted.")],
    qa=["One EVM L2.",
        "USDC, WETH; rewards in FTH.",
        "Weekly reward at most 200,000 FTH.",
        "`distribute()` is called by a bot or by anyone.",
        "Flash loans follow ERC3156."],
    ki_intro="Known issues:",
    ki=[("Flash loan fee is flat", "The 0.05% flash fee does not depend on utilisation."),
        ("Reward distribution can be sniped", "`distribute()` splits the epoch's rewards by supplied balances at the moment it runs, so someone can supply a large amount just before the call and withdraw just after, taking a share of rewards they did not earn. Accepted."),
        ("Interest model updates need a vote", "Changes to the rate model go through governance.")],
    target=1,
    f_title="Supplying with a flash loan around distribute() steals the weekly incentives",
    f_sev="High",
    f_summary="Rewards are allocated by balances at the instant of `distribute()`. An attacker flash-borrows from another venue, supplies, calls `distribute()`, withdraws and repays in one transaction, receiving most of the week's rewards.",
    f_root="Allocation uses a single point-in-time balance rather than time-weighted balances:",
    f_code="""function distribute() external {
    require(block.timestamp >= epochEnd, "early");
    uint256 total = pool.totalSupplied();
    for (uint256 i; i < suppliers.length; i++) {
        address s = suppliers[i];
        accrued[s] += weeklyReward * pool.suppliedOf(s) / total;
    }
    epochEnd += 1 weeks;
}""",
    f_steps=["Honest suppliers hold 5,000,000 USDC; the week's reward is 120,000 FTH.",
             "After the epoch ends, the attacker flash-borrows 45,000,000 USDC elsewhere and supplies it.",
             "They call `distribute()` and are credited 90% of the reward, then withdraw and repay."],
    f_impact="The attacker takes 108,000 FTH (about 90,000 USD) each week for the cost of a flash-loan fee, and honest suppliers receive 10% of what they earned.",
    f_poc="`test_snipeDistribute` performs the flash loan and asserts the attacker's `accrued` equals 108,000e18.",
    why="The entry is the same point-in-time reward split around `distribute()` exploited by supplying just before and withdrawing after, and it accepts the stolen rewards without limits.",
)

case(
    key="corsair", group="B",
    name="Corsair Perps",
    overview=[
        "Corsair is a perpetuals exchange using a pull oracle. Traders queue market orders; any keeper executes a queued order by submitting a signed price, and any price signed within the last 60 seconds is accepted. Trades settle against an LP vault.",
    ],
    scope=[("src/OrderQueue.sol", 301), ("src/PriceVerifier.sol", 119), ("src/CorsairVault.sol", 257)],
    roles=[("Owner", "Lists markets and signers. Trusted."),
           ("Price signers", "Trusted to sign correct prices."),
           ("Keepers, traders and LPs", "Untrusted; a trader may run their own keeper.")],
    qa=["One EVM L2.",
        "USDC as collateral.",
        "Maximum leverage 50x.",
        "Keepers are permissionless and paid a flat fee per execution.",
        "None."],
    ki_intro="Acknowledged:",
    ki=[("Whoever executes an order picks its price", "Whoever executes a queued order gets to choose which signed price from the last minute it fills at. A trader running their own keeper can therefore pick the most favourable recent price for their own orders, and the LP vault pays for it. Raised in the Foxglove Security review; acknowledged, no fix planned."),
        ("Keeper fee is flat", "Keepers receive the same fee regardless of gas."),
        ("Vault withdrawals wait one epoch", "Intended.")],
    target=0,
    f_title="Self-executing traders choose the best price in a 60-second window at the vault's expense",
    f_sev="High",
    f_summary="`executeOrder` accepts any signed price with a timestamp within 60 seconds and does not require it to be later than the order. A trader queues an order and executes it themselves with whichever recent signed price is best, giving a free option against the LP vault.",
    f_root="The price is only checked for freshness, not for being after the order was queued:",
    f_code="""function executeOrder(uint256 orderId, SignedPrice calldata p) external {
    Order memory o = orders[orderId];
    require(verifier.isValid(p), "sig");
    require(block.timestamp - p.timestamp <= 60, "stale"); // any price in the last minute
    _fill(o, p.price);
}""",
    f_steps=["The trader collects signed ETH prices from the public feed continuously.",
             "They queue a 50x long of 2,000,000 USD notional.",
             "From the prices signed in the last 60 seconds they submit the lowest (0.3% below the current price) and execute their own order.",
             "They close immediately at the current price."],
    f_impact="The trader books 0.3% of 2,000,000 = 6,000 USD per round trip, paid by the LP vault; repeated hundreds of times a day this drains the vault at several hundred thousand USD per week.",
    f_poc="`test_cherryPick` queues and executes with a 45-second-old signed price and asserts the vault loss on immediate close.",
    why="The entry describes in plainer words the same keeper choice of any recent signed price, including self-execution by traders, and accepts the vault's loss; its extra sentence only cites the earlier review.",
)
