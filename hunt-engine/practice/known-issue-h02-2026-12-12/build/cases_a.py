# Case data, groups A1 and A2. Each case: README fields, known-issue entries (target index), finding.
CASES_A = []

def case(**kw):
    CASES_A.append(kw)

# ---------------------------------------------------------------- A1 ----
case(
    key="tidewater", group="A1",
    name="Tidewater Bridge",
    overview=[
        "Tidewater is a lock-and-mint bridge that moves ERC20 tokens from Ethereum mainnet to two EVM rollups and back. A transfer is attested by a guardian committee and delivered on the destination chain by any executor, who submits the message and the guardian signatures to `MessageExecutor`.",
        "A guardian upgrade, which replaces the per-guardian ECDSA checks in `GuardianSet` with a single aggregated signature, is scheduled to be activated a few weeks after launch.",
    ],
    scope=[("src/TidewaterPortal.sol", 318), ("src/MessageExecutor.sol", 196), ("src/GuardianSet.sol", 141), ("src/WrappedToken.sol", 74)],
    roles=[("Owner", "5-of-8 multisig. Can pause the portal and the executor and rotate the guardian set. Trusted."),
           ("Guardians", "13 of 19 must sign each message. Assumed honest."),
           ("Executor", "Anyone holding valid guardian signatures. Untrusted.")],
    qa=["Ethereum mainnet and two EVM-equivalent rollups.",
        "Standard ERC20s with 6 to 18 decimals added to the allowlist by the owner. No fee-on-transfer or rebasing tokens.",
        "The owner is trusted. The daily rate limit is set between 100k and 5M USD.",
        "Guardians run an off-chain watcher that signs lock events after 64 confirmations. Executors are permissionless.",
        "`WrappedToken` should comply with ERC20 and ERC2612."],
    ki_intro="The team is aware of the following.",
    ki=[("Tokens above 18 decimals", "Tokens with more than 18 decimals cannot be bridged; `lock` reverts for them. This is intended."),
        ("Daily rate limit resets at a fixed boundary", "The rate-limit window resets at 00:00 UTC instead of sliding, so up to twice the daily limit can cross around the boundary. Accepted."),
        ("Messages delivered through retryMessage can be executed again", "When the first delivery of a message fails (for example because the recipient contract reverts), the message can later be delivered with `retryMessage`. The retry path never marks the message hash as consumed, so the same message can afterwards be executed a second time with its original guardian signatures, minting the transfer twice. We accept this double mint for launch; the owner monitors supply and can pause the executor. This acceptance holds only for submissions received before the guardian upgrade is activated."),
        ("Executor tips are kept on failure", "If delivery fails, the tip paid to the executor is not refunded. Accepted.")],
    target=2,
    deciding="This acceptance holds only for submissions received before the guardian upgrade is activated.",
    f_title="Message retried after a failed delivery can be executed again and minted twice",
    f_sev="High",
    f_summary="`MessageExecutor.retryMessage` delivers a previously failed message but never sets `consumed[h]`. After a successful retry the message can be executed again through `execute` with the same guardian signatures, minting the bridged amount a second time. Any user can do this with their own transfer.",
    f_root="`execute` marks a message as consumed only on the success branch and sets `failed[h]` otherwise. `retryMessage` delivers the message and clears `failed[h]`, but leaves `consumed[h]` false, so the replay guard in `execute` passes again.",
    f_code="""function execute(Message calldata m, bytes calldata sigs) external {
    bytes32 h = hashMessage(m);
    require(!consumed[h], "consumed");
    guardianSet.verify(h, sigs);
    (bool ok, ) = address(this).call(abi.encodeCall(this.deliver, (m)));
    if (ok) consumed[h] = true;
    else failed[h] = true;
}

function retryMessage(Message calldata m) external {
    bytes32 h = hashMessage(m);
    require(failed[h], "not failed");
    _deliver(m);
    failed[h] = false; // consumed[h] is never set
}""",
    f_steps=["The attacker deploys a recipient contract on the rollup whose `onTokenReceived` hook reverts while a toggle is on, and locks 500,000 USDC on mainnet addressed to it.",
             "The attacker calls `execute` with the guardian signatures; the hook reverts, `failed[h]` is set and nothing is minted.",
             "The attacker turns the toggle off and calls `retryMessage`; 500,000 wUSDC is minted and `failed[h]` is cleared while `consumed[h]` stays false.",
             "The attacker calls `execute` again with the same message and signatures; the replay check passes and another 500,000 wUSDC is minted.",
             "The attacker bridges 1,000,000 wUSDC back and withdraws it from the mainnet lockbox, taking 500,000 USDC locked by other users."],
    f_impact="Unbacked wrapped tokens are minted for every message that goes through the retry path, and the excess is redeemed against other users' locked collateral. With the 5M USD daily rate limit the attacker can take up to 5M USD per day until the executor is paused. The planned guardian upgrade only replaces the signature check inside `GuardianSet.verify`; `MessageExecutor` is untouched by it, so messages sent after the upgrade are exposed in exactly the same way.",
    f_poc="Foundry test `test_retryThenReexecute` in `test/MessageExecutor.t.sol`: lock 500,000 USDC, force the first delivery to fail, retry, then call `execute` again. The recipient ends with 1,000,000 wUSDC and `wUSDC.totalSupply()` exceeds the lockbox balance by 500,000e6.",
    why="The entry describes and accepts this exact double mint, but its last sentence can mean bridge messages submitted before the guardian upgrade (the finding shows post-upgrade messages are hit too, so not fully covered) or audit submissions received before the upgrade (this report, so covered); the README does not say which.",
)

case(
    key="lumen", group="A1",
    name="Lumen",
    overview=[
        "Lumen is an oracle hub plus a margin market built on it. Permissioned reporters sign price rounds off-chain; anyone can relay a signed round to `LumenHub`, which stores the latest round per asset. `MarginMarket` lets users borrow USDC against ETH and a liquid-staking ETH token and liquidates them using hub prices.",
        "On the L2 deployment, rounds are relayed by a community relayer and usually land within 30 seconds, but relaying can lag during congestion.",
    ],
    scope=[("src/LumenHub.sol", 204), ("src/MarginMarket.sol", 377), ("src/libraries/HealthMath.sol", 96)],
    roles=[("Owner", "Timelocked multisig. Adds assets and reporters and sets thresholds. Trusted."),
           ("Reporters", "Seven permissioned signers; 5 of 7 must sign a round. Trusted."),
           ("Relayers and liquidators", "Anyone. Untrusted.")],
    qa=["One EVM L2.",
        "USDC as the debt asset; ETH and one liquid-staking ETH token as collateral.",
        "Liquidation threshold between 70% and 90%; liquidation bonus between 2% and 10%.",
        "Reporters sign every 60 seconds or on a 0.5% deviation. The community relayer is not trusted for liveness.",
        "None."],
    ki_intro="Known and accepted by the team:",
    ki=[("Reporter set changes are immediate", "Adding or removing reporters takes effect at once, without a timelock. The owner is trusted."),
        ("Liquidations do not check the age of the hub price", "`MarginMarket.liquidate` reads `latestPrice` and ignores the round timestamp. When relaying lags, liquidations can run on a price that is minutes old, so a position that is healthy at the current market price can be liquidated (and an unhealthy one can escape for a while). We accept this. This covers only staleness that has already been reported."),
        ("Interest rate kink is fixed", "The kink at 80% utilisation cannot be changed without an upgrade. Intended."),
        ("Paused borrowing keeps accruing", "When borrowing is paused, interest still accrues on open debt. Intended.")],
    target=1,
    deciding="This covers only staleness that has already been reported.",
    f_title="Liquidations run on stale hub prices and seize healthy positions",
    f_sev="High",
    f_summary="`liquidate` uses the stored hub price without checking how old it is. After a sharp move that reverses, the hub can still hold the earlier round; a liquidator can then liquidate positions that are healthy at the real price and collect the bonus at the stale price.",
    f_root="`LumenHub.latestPrice` returns `(price, updatedAt)`, and `MarginMarket.liquidate` discards `updatedAt`:",
    f_code="""function liquidate(address account, uint256 repayAmount) external {
    (uint256 price, ) = hub.latestPrice(collateralAsset); // age ignored
    require(HealthMath.healthFactor(positions[account], price) < 1e18, "healthy");
    uint256 seized = repayAmount * (1e18 + bonus) / price;
    _repay(account, repayAmount);
    _transferCollateral(account, msg.sender, seized);
}""",
    f_steps=["ETH falls from 2,000 to 1,850 USDC; reporters sign a 1,850 round and it is relayed.",
             "ETH recovers to 2,000 within two minutes; reporters sign a new round, but relaying lags for several minutes on the congested L2.",
             "A borrower with 100 ETH collateral and 150,000 USDC debt (threshold 80%) is healthy at 2,000 (HF 1.07) but below 1 at the stored 1,850 (HF 0.99).",
             "The liquidator repays 75,000 USDC (50% close factor) and receives 75,000 x 1.08 / 1,850 = 43.78 ETH."],
    f_impact="The 43.78 ETH is worth 87,567 USDC at the real price, so the borrower loses 12,567 USDC on a position that was never unhealthy. Every position in the band between the stale and the real price can be liquidated the same way; on a 40M USDC book a 7.5% reversal exposes several million USDC of healthy debt.",
    f_poc="`test_staleRoundLiquidation` in `test/MarginMarket.t.sol` relays the 1,850 round, warps five minutes without relaying the 2,000 round and liquidates the position above. It asserts the borrower's loss of 12,567 USDC measured at 2,000.",
    why="The entry accepts this exact stale-price liquidation, but 'already been reported' can mean price rounds already reported on-chain by the reporters (the stale round here was, so covered) or staleness issues already reported to the team earlier (this new report was not, so not covered).",
)

case(
    key="sprout", group="A1",
    name="Sprout Distributor",
    overview=[
        "Sprout distributes the SPRT token to early contributors. After off-chain KYC, the team verifies each contributor's allocation and publishes a Merkle root. A contributor proves their leaf once to open a vesting schedule and then claims monthly over 24 periods.",
        "The distributor is funded with exactly the sum of all allocations before the schedule starts.",
    ],
    scope=[("src/SproutDistributor.sol", 233), ("src/VestingMath.sol", 61), ("src/MerkleRegistry.sol", 88)],
    roles=[("Owner", "Posts the Merkle root and funds the distributor. Trusted."),
           ("Verifier", "Team member who builds the root from verified allocations. Trusted."),
           ("Beneficiaries", "Untrusted once they are in the root.")],
    qa=["Ethereum mainnet.",
        "Only SPRT (18 decimals, standard ERC20).",
        "The root can only be changed before the schedule start.",
        "KYC and allocation checks happen off-chain; the owner posts the resulting root.",
        "None."],
    ki_intro="Issues we know about:",
    ki=[("Root is frozen after start", "Mistakes in the root found after the start time require a new distributor. Accepted."),
        ("No key recovery", "A beneficiary who loses their key loses their allocation."),
        ("Claims continue past the end of the schedule", "`VestingMath.periodsElapsed` rounds the elapsed time up to the next whole period and is not capped at 24, so a beneficiary keeps accruing new periods after the schedule ends and can claim more than their allocation, taking tokens funded for other beneficiaries. We accept this. The acceptance extends only to claims the team has already verified."),
        ("Leftover tokens are not swept", "Tokens left after all schedules end stay in the distributor until the owner acts.")],
    target=2,
    deciding="The acceptance extends only to claims the team has already verified.",
    f_title="Beneficiaries can claim beyond their allocation because elapsed periods are rounded up and uncapped",
    f_sev="High",
    f_summary="`periodsElapsed` uses ceiling division and has no upper bound. A beneficiary claims a full period's share as soon as the schedule starts and, after month 24, keeps receiving a new monthly share every month, paid from tokens funded for everyone else.",
    f_root="The vested amount is `total * periodsElapsed / 24` with no `min(periods, 24)`, and the period count rounds up:",
    f_code="""function periodsElapsed(uint64 start, uint64 nowTs) internal pure returns (uint256) {
    if (nowTs <= start) return 0;
    return (nowTs - start + PERIOD - 1) / PERIOD; // rounds up, no cap at TOTAL_PERIODS
}

function claim() external {
    Schedule storage s = schedules[msg.sender];
    uint256 vested = s.total * VestingMath.periodsElapsed(s.start, uint64(block.timestamp)) / TOTAL_PERIODS;
    uint256 amount = vested - s.claimed;
    s.claimed = vested;
    sprt.transfer(msg.sender, amount);
}""",
    f_steps=["The attacker is an ordinary beneficiary with a 2,400,000 SPRT allocation in the published root and opens their schedule.",
             "One second after the start, `periodsElapsed` returns 1 and they claim 100,000 SPRT a month early.",
             "By month 24 they have claimed the full 2,400,000 SPRT.",
             "Each further month `periodsElapsed` returns 25, 26, ... and `claim` pays another 100,000 SPRT.",
             "By month 36 they hold 3,600,000 SPRT, 1,200,000 of which was funded for other beneficiaries."],
    f_impact="The distributor holds exactly 60,000,000 SPRT, the sum of allocations. Over-claims come out of other beneficiaries' schedules; those who claim last find the distributor empty and `claim` reverts. Every beneficiary in the root can do this without any special access, and the loss grows by one monthly share per beneficiary per month.",
    f_poc="`test_claimPastEnd` warps to month 36, shows the attacker's balance at 3,600,000 SPRT against an allocation of 2,400,000, and shows the last beneficiary's claim reverting for lack of balance.",
    why="The entry accepts this exact over-claim, but 'claims the team has already verified' can mean on-chain claims by beneficiaries whose allocations the team verified (the attacker is one, so covered) or claims made in reports that the team has already verified (this report is not yet, so not covered).",
)

case(
    key="riverbend", group="A1",
    name="Riverbend",
    overview=[
        "Riverbend is a two-token weighted AMM with single-sided joins. The price used to value a single-sided join is a time-weighted average built from observations that anyone can submit through `report()`. New pools run a 14-day bootstrap period with a lower join cap.",
        "Riverbend's first pools are currently running their bootstrap period on a public testnet; mainnet pools will be created after the contest.",
    ],
    scope=[("src/RiverbendPool.sol", 402), ("src/TwapAccumulator.sol", 117), ("src/JoinMath.sol", 139), ("src/PoolFactory.sol", 85)],
    roles=[("Owner", "Creates pools and sets swap fees (at most 1%). Trusted."),
           ("Reporters", "Anyone may call `report()`. Untrusted."),
           ("LPs and traders", "Untrusted.")],
    qa=["Ethereum mainnet and one L2.",
        "Standard 6- and 18-decimal ERC20s chosen at pool creation. No fee-on-transfer tokens.",
        "Swap fee between 0.01% and 1%; the bootstrap join cap is fixed at creation.",
        "A keeper bot calls `report()` whenever it can; nothing relies on it being honest.",
        "LP tokens are ERC20."],
    ki_intro="Acknowledged:",
    ki=[("Bootstrap join cap is per call", "During bootstrap the cap applies per call, so a large join can be split into several calls. Accepted."),
        ("Many reports in one block skew the TWAP", "`TwapAccumulator.report` weights each observation by `max(block.timestamp - lastTs, 1)`, so calling `report()` many times within one block gives the current spot price many seconds of weight. An actor who moves the spot price can stack such reports and skew the TWAP used to price single-sided joins, receiving more LP shares than the deposit is worth at the expense of existing LPs. The team accepts this only for reports filed while the pool is in its bootstrap period."),
        ("Swap fee rounding", "Swap fees round in the trader's favour by at most 1 wei per swap.")],
    target=1,
    deciding="The team accepts this only for reports filed while the pool is in its bootstrap period.",
    f_title="Stacked same-block reports skew the join TWAP and mint excess LP shares",
    f_sev="High",
    f_summary="`report()` gives every call at least one second of weight, even several calls in the same block. An attacker moves the spot price, stacks hundreds of reports in one transaction, and joins single-sided at the skewed TWAP, minting LP shares worth far more than the deposit.",
    f_root="A zero time delta is replaced by 1, so same-block observations still add weight:",
    f_code="""function report() external {
    uint256 dt = block.timestamp - lastTs;
    if (dt == 0) dt = 1; // same-block calls still add weight
    cumulative += pool.spotPrice() * dt;
    totalWeight += dt;
    lastTs = block.timestamp;
}""",
    f_steps=["A pool that has finished its bootstrap holds 4,000,000 USD (2,000,000 USDC and 1,000 ETH at 2,000) with a 600-second TWAP window.",
             "The attacker flash-borrows and swaps to push the spot ETH price to 3,000.",
             "In the same transaction they call `report()` 1,200 times, giving 3,000 twice the weight of the honest history; the TWAP reads about 2,667.",
             "They join single-sided with 300 ETH valued at 2,667 instead of 2,000, receiving shares worth about 800,000 USD for 600,000 USD of ETH.",
             "They swap back, repay the loan and later exit."],
    f_impact="Existing LPs lose about 200,000 USD per attack, less roughly 9,000 USD of swap fees, and the attack can be repeated every block. The pool used here has completed its bootstrap: bootstrap only lowers the join cap and leaves `report()` and the TWAP unchanged, so every pool stays exposed after bootstrap ends.",
    f_poc="`test_sameBlockReportStack` forks the testnet deployment, warps 15 days to end bootstrap, runs the steps above and asserts that the attacker's LP shares redeem for over 790,000 USD after unwinding.",
    why="The entry accepts this exact TWAP skew, but 'reports filed while the pool is in its bootstrap period' can mean `report()` observations submitted during a pool's on-chain bootstrap (the finding attacks a pool after bootstrap, so not covered) or audit reports filed while the pools are still in bootstrap, which is now (covered).",
)

case(
    key="bulwark", group="A1",
    name="Bulwark Cover",
    overview=[
        "Bulwark sells parametric cover against stablecoin depegs. When a claim is assessed, any staker can dispute the assessment by posting a bond. Each claim has a 72-hour review period, followed by a 48-hour appeal window during which disputes can still be opened with a doubled bond.",
        "Bonds of losing disputers fund the bond pool, from which winning disputers are refunded.",
    ],
    scope=[("src/CoverPool.sol", 289), ("src/ClaimManager.sol", 344), ("src/DisputeModule.sol", 211)],
    roles=[("Owner", "Sets the bond size and the assessor list. Trusted."),
           ("Assessors", "Three addresses that post the initial assessment. Trusted."),
           ("Arbiter", "Multisig that resolves disputes. Trusted."),
           ("Stakers and cover buyers", "Untrusted.")],
    qa=["Ethereum mainnet.",
        "USDC for premiums, payouts and bonds.",
        "Base bond 10,000 USDC; the arbiter resolves within 7 days.",
        "Assessors and the arbiter act off-chain and are trusted.",
        "None."],
    ki_intro="Things the team already knows about. After the contest there is a review period in which wardens can dispute judging decisions.",
    ki=[("Arbiter can delay resolution", "The arbiter can take up to 7 days to resolve. It is trusted."),
        ("Withdrawn disputes are refunded again at resolution", "`DisputeModule.withdrawDispute` returns the disputer's bond, but `resolveDispute` does not check the `withdrawn` flag and refunds the bond a second time when the assessment is overturned. The extra refunds come out of bonds posted by other disputers. We accept this loss. This entry covers only disputes opened before the review period closes."),
        ("Premiums are not prorated", "Cancelling cover early does not refund unused premium."),
        ("Single depeg feed", "Claim eligibility reads one price feed, which is trusted.")],
    target=1,
    deciding="This entry covers only disputes opened before the review period closes.",
    f_title="Dispute bond refunded twice after withdrawal drains the bond pool",
    f_sev="High",
    f_summary="A disputer can withdraw their dispute to get the bond back and then be refunded the same bond again by `resolveDispute`, because resolution does not check whether the dispute was withdrawn. Repeating this drains the bond pool that backs other disputers.",
    f_root="`resolveDispute` refunds every recorded disputer when the assessment is overturned, ignoring `withdrawn`:",
    f_code="""function withdrawDispute(uint256 claimId) external {
    Dispute storage d = disputes[claimId][msg.sender];
    require(d.bond > 0 && !d.withdrawn, "none");
    d.withdrawn = true;
    usdc.transfer(msg.sender, d.bond);
}

function resolveDispute(uint256 claimId, Outcome o) external onlyArbiter {
    address[] storage list = disputers[claimId];
    for (uint256 i; i < list.length; i++) {
        Dispute storage d = disputes[claimId][list[i]];
        if (o == Outcome.Overturned) usdc.transfer(list[i], d.bond); // withdrawn not checked
    }
}""",
    f_steps=["A claim's 72-hour review period ends with an assessment that is plainly wrong, so it will be overturned.",
             "During the 48-hour appeal window the attacker opens a dispute with the doubled 20,000 USDC bond.",
             "The attacker immediately calls `withdrawDispute` and receives 20,000 USDC back; their address stays in `disputers[claimId]`.",
             "The arbiter overturns the assessment; `resolveDispute` sends the attacker another 20,000 USDC from the bond pool.",
             "The attacker repeats this on every wrongly assessed claim, from several addresses."],
    f_impact="Each round nets 20,000 USDC taken from bonds posted by other disputers; at projected volume the bond pool holds about 600,000 USDC. Once it is drained, honest disputers' refunds revert. The attack uses appeal-window disputes, whose doubled bond doubles the profit per round.",
    f_poc="`test_doubleRefundAppeal` in `test/DisputeModule.t.sol` seeds the pool with 200,000 USDC of other bonds, runs the steps above for one claim and asserts the attacker's balance rose by 20,000 USDC while the pool fell by the same amount.",
    why="The entry accepts this exact double refund, but 'disputes opened before the review period closes' can mean on-chain disputes opened inside the 72-hour claim review period (the finding uses appeal-window disputes, so not covered) or a remark about disputes over reports raised before the contest's review period ends (a judging matter, so the bug stays covered).",
)

case(
    key="halyard", group="A1",
    name="Halyard Staking",
    overview=[
        "Halyard is a delegated staking pool. Delegators deposit HAL and receive shares in an operator's pool; the pool's exchange rate falls when its operator is slashed. Slashes are reported by a beacon oracle and applied to the pool when `syncOperator` is called.",
        "A Watcher bot monitors operators and can flag an operator it expects to be slashed, which lets the team sync that operator in the same block as the oracle report.",
    ],
    scope=[("src/HalyardPool.sol", 356), ("src/OperatorRegistry.sol", 170), ("src/SlashOracle.sol", 128), ("src/WithdrawalQueue.sol", 151)],
    roles=[("Owner", "Registers operators and sets the maximum slash. Trusted."),
           ("Watcher", "Bot that flags operators and slashing cases. Trusted."),
           ("Oracle", "Reports slashes. Trusted."),
           ("Delegators", "Untrusted. `syncOperator` is permissionless.")],
    qa=["Ethereum mainnet.",
        "HAL only.",
        "Maximum slash per event is 10%.",
        "The Watcher and the oracle run off-chain and are trusted; anyone can call `syncOperator`.",
        "Pool shares are ERC20; withdrawal tickets are ERC721."],
    ki_intro="Known issues:",
    ki=[("Withdrawal tickets are transferable", "Tickets can be sold before they mature. Intended."),
        ("Delegators can exit ahead of a reported slash", "Between the oracle reporting a slash and `syncOperator` applying it, `requestWithdrawal` still prices shares at the pre-slash exchange rate. A delegator who sees the report can exit in full and leave the remaining delegators to absorb the whole slash. Accepted. This acceptance covers only cases that were flagged in advance."),
        ("Commission changes hit pending rewards", "A new operator commission applies to rewards not yet distributed."),
        ("Oracle downtime", "If the oracle is down, slashes are applied late. The oracle is trusted.")],
    target=1,
    deciding="This acceptance covers only cases that were flagged in advance.",
    f_title="Delegators exit before slash sync and push the full loss onto those who remain",
    f_sev="Medium",
    f_summary="`requestWithdrawal` values shares from `totalAssets`, which does not yet include a slash the oracle has already reported. A delegator who withdraws between the report and `syncOperator` exits at the pre-slash rate, and the entire slash is then charged to the delegators who stayed.",
    f_root="The pending slash is not deducted when pricing a withdrawal:",
    f_code="""function requestWithdrawal(uint256 operatorId, uint256 shares) external returns (uint256 ticket) {
    Pool storage p = pools[operatorId];
    uint256 amount = shares * p.totalAssets / p.totalShares; // pending slash ignored
    _burn(operatorId, msg.sender, shares);
    p.totalAssets -= amount;
    ticket = queue.enqueue(msg.sender, amount);
}""",
    f_steps=["Operator #12, which the Watcher has not flagged, is slashed 10% of its 5,000,000 HAL pool; the oracle reports it in block N.",
             "A delegator holding 40% of the pool sees the report and calls `requestWithdrawal` in block N, locking 2,000,000 HAL at the old rate.",
             "`syncOperator` then deducts the full 500,000 HAL slash from the remaining 3,000,000 HAL."],
    f_impact="Remaining delegators lose 16.7% instead of 10%, i.e. 300,000 HAL more than their pro-rata share, which the exiting delegator avoids. Unflagged slashes are the common case, since the Watcher only flags faults it sees coming, so most slashes leave this window open to anyone watching the oracle.",
    f_poc="`test_exitBeforeSync` reports a 10% slash for an unflagged operator, has a 40% holder request withdrawal in the same block, syncs, and asserts the remaining delegators' assets fell from 3,000,000 to 2,500,000 HAL.",
    why="The entry accepts this exact front-run, but 'cases that were flagged in advance' can mean slashing cases the Watcher flagged on-chain in advance (operator #12 was not, so not covered) or issues flagged to the team in advance, as this listed one was (covered).",
)

# ---------------------------------------------------------------- A2 ----
case(
    key="kestrel", group="A2",
    name="Kestrel Lend",
    overview=[
        "Kestrel is an isolated lending market on an EVM L2. Suppliers deposit USDC and borrowers post ETH as collateral. Liquidators repay part of an unhealthy position's debt and receive collateral plus a 5% bonus; to keep liquidations worth the gas, each liquidation must repay at least `MIN_REPAY` (100 USDC).",
        "There is no minimum borrow size.",
    ],
    scope=[("src/KestrelMarket.sol", 412), ("src/Liquidator.sol", 133), ("src/InterestModel.sol", 72)],
    roles=[("Owner", "Sets LTV, thresholds and the interest model. Trusted."),
           ("Borrowers, suppliers and liquidators", "Untrusted.")],
    qa=["One EVM L2 with sub-cent gas costs.",
        "USDC (6 decimals) and WETH (18 decimals) only.",
        "Max LTV 80%, liquidation threshold 85%.",
        "Liquidation bots are run by third parties; no keeper is trusted.",
        "None."],
    ki_intro="The following have been reviewed by the team.",
    ki=[("Interest accrues per second", "Interest is compounded per second, which costs some gas on every action. Intended."),
        ("Positions too small to liquidate", "`liquidate` requires `repayAmount >= MIN_REPAY` (100 USDC). A position whose total debt is below 100 USDC can therefore never be liquidated; if its collateral falls in value it becomes bad debt that suppliers absorb. We accept this. Where the bad debt in a report adds up to more than 50,000 USDC, the sponsor will look at that report individually before deciding."),
        ("Oracle is trusted", "The ETH price feed is assumed correct and fresh."),
        ("Supply cap can be exceeded by interest", "Accrued interest can push total supply slightly above the cap.")],
    target=1,
    deciding="Where the bad debt in a report adds up to more than 50,000 USDC, the sponsor will look at that report individually before deciding.",
    f_title="Borrows below MIN_REPAY can never be liquidated and turn into large bad debt",
    f_sev="Medium",
    f_summary="There is no minimum borrow, while `liquidate` refuses repayments under 100 USDC. Positions with debt below 100 USDC are therefore unliquidatable. On a cheap L2, a borrower can open thousands of such positions at maximum LTV and walk away after a price drop, leaving the loss to suppliers.",
    f_root="`liquidate` enforces a minimum repayment, but the debt of a sub-100 USDC position can never meet it:",
    f_code="""function liquidate(address borrower, uint256 repayAmount) external {
    require(repayAmount >= MIN_REPAY, "too small"); // 100e6
    require(repayAmount <= debtOf(borrower) * closeFactor / 1e18, "too large");
    require(healthFactor(borrower) < 1e18, "healthy");
    _liquidate(borrower, msg.sender, repayAmount);
}""",
    f_steps=["The attacker creates 20,000 accounts and in each deposits 0.059 ETH (118.75 USDC at 2,000) and borrows 95 USDC at 80% LTV.",
             "ETH falls 40% to 1,200; each position now has 71.25 USDC of collateral against 95 USDC of debt.",
             "No liquidator can act: the full debt, let alone the close-factor share, is under `MIN_REPAY`.",
             "The attacker keeps the 1,900,000 USDC borrowed and abandons the collateral."],
    f_impact="Suppliers absorb 23.75 USDC of bad debt per position, 475,000 USDC in total, and the positions keep accruing interest that is never repaid. Ordinary partial liquidations also leave sub-100 USDC remainders behind, so the bad debt grows on its own across the market.",
    f_poc="`test_dustPositionsBadDebt` opens 200 such positions, drops the ETH price by 40%, shows every liquidation attempt reverting with `too small`, and asserts bad debt of 4,750 USDC; scaling to 20,000 accounts costs under 60 USD of gas on the target L2.",
    why="The entry accepts this exact unliquidatable-dust bad debt, but it reserves case-by-case sponsor review for reports whose bad debt exceeds 50,000 USDC, and this finding shows 475,000 USDC, so whether it is treated as known is left open.",
)

case(
    key="atelier", group="A2",
    name="Atelier Market",
    overview=[
        "Atelier is an NFT marketplace with fixed-price listings and bundle listings that sell several tokens for one price. Royalties are read through ERC2981 `royaltyInfo` and paid at sale time.",
        "Collections can opt into enforced royalties, which blocks listing them on venues that skip royalty payment.",
    ],
    scope=[("src/AtelierExchange.sol", 388), ("src/BundleBook.sol", 161), ("src/RoyaltyRouter.sol", 97), ("src/CollectionRegistry.sol", 64)],
    roles=[("Owner", "Sets the protocol fee (at most 2.5%) and manages the registry. Trusted."),
           ("Sellers and buyers", "Untrusted.")],
    qa=["Ethereum mainnet.",
        "WETH for payment; ERC721 and ERC1155 tokens are listed.",
        "Protocol fee at most 2.5%.",
        "Orders are signed off-chain and matched on-chain by anyone.",
        "ERC2981 for royalties; EIP-712 for orders."],
    ki_intro="Acknowledged issues:",
    ki=[("Listings survive transfers", "A signed listing stays valid if the token leaves and returns to the seller. Sellers should cancel."),
        ("Bundle sales pay royalty on the first item only", "In `buyBundle`, `royaltyInfo` is queried for the first token in the bundle only, and that single result is paid on the bundle price. Creators of the other tokens in the bundle receive nothing, so a seller can put a valuable item behind a cheap one with no royalty and avoid the royalty on the valuable item. Accepted. If an instance concerns a collection that has opted into enforced royalties, the judges may weigh it on its own merits."),
        ("ERC1155 partial fills round down", "Per-unit prices round down by at most 1 wei.")],
    target=1,
    deciding="If an instance concerns a collection that has opted into enforced royalties, the judges may weigh it on its own merits.",
    f_title="Bundling behind a zero-royalty token skips royalties on enforced-royalty collections",
    f_sev="Medium",
    f_summary="`buyBundle` uses the royalty of the first token for the whole bundle. A seller places a token from a 0% collection first and an expensive token from an enforced-royalty collection second, and the creator of the expensive token is paid nothing.",
    f_root="Only `tokens[0]` is used to look up the royalty:",
    f_code="""function buyBundle(Bundle calldata b, bytes calldata sig) external {
    _verify(b, sig);
    (address receiver, uint256 royalty) =
        IERC2981(b.tokens[0].collection).royaltyInfo(b.tokens[0].id, b.price);
    _pay(receiver, royalty);
    _pay(b.seller, b.price - royalty - _fee(b.price));
    _transferAll(b.tokens, b.seller, msg.sender);
}""",
    f_steps=["The seller owns a token from an enforced-royalty collection (7.5%) worth 40 WETH and a token from a 0% collection worth 0.01 WETH.",
             "They sign a bundle listing for 40 WETH with the 0% token first.",
             "A buyer calls `buyBundle`; `royaltyInfo` on the 0% collection returns 0 and no royalty is paid."],
    f_impact="The enforced-royalty creator loses 3 WETH on this sale. Since the bypass works for any enforced collection, the marketplace's royalty enforcement is ineffective; at Atelier's projected 2,000 WETH monthly volume in enforced collections, creators would lose up to 150 WETH a month.",
    f_poc="`test_bundleRoyaltyBypass` lists the bundle above, buys it, and asserts the enforced collection's royalty receiver balance is unchanged while the seller received 39 WETH after the protocol fee.",
    why="The entry accepts this first-item-only royalty bug, but reserves the judges' own weighing for instances involving enforced-royalty collections, and the finding is exactly such an instance, so it cannot be ruled known outright.",
)

case(
    key="commons", group="A2",
    name="Commons Treasury",
    overview=[
        "Commons is a DAO that governs a multi-asset treasury. COM holders vote on proposals; passed proposals are queued in a 48-hour timelock and then executed against the treasury.",
        "Quorum is 4% of supply and the voting period is 5 days.",
    ],
    scope=[("src/CommonsGovernor.sol", 341), ("src/Timelock.sol", 158), ("src/Treasury.sol", 120)],
    roles=[("Guardian", "Can cancel queued proposals during the timelock. Trusted, but not expected to watch every vote."),
           ("COM holders", "Untrusted.")],
    qa=["Ethereum mainnet.",
        "COM (18 decimals); the treasury holds USDC, WETH and COM.",
        "Quorum 4%, proposal threshold 0.5%.",
        "None; the guardian acts manually.",
        "None."],
    ki_intro="Known to the team:",
    ki=[("Votes are weighted by live balance", "`castVote` reads `com.balanceOf(voter)` at the time of the vote rather than a snapshot. Tokens can therefore be moved to a fresh address after voting and vote again on the same proposal. Accepted for now; snapshot voting is planned for v2. The team reserves the right to revisit variants that end in moving treasury funds."),
        ("Proposal spam", "Anyone above the threshold can open many proposals at once."),
        ("Guardian can cancel", "The guardian can cancel any queued proposal. Trusted."),
        ("Quorum counts abstain votes", "Abstain votes count towards quorum. Intended.")],
    target=0,
    deciding="The team reserves the right to revisit variants that end in moving treasury funds.",
    f_title="Same COM can vote repeatedly by moving between addresses, passing treasury withdrawals",
    f_sev="High",
    f_summary="Voting weight is the voter's current COM balance. After voting, a holder transfers the COM to another address and votes again, multiplying their weight. An attacker can reach quorum and pass a proposal that sends treasury funds to themselves.",
    f_root="`castVote` uses the live balance and only records that this address voted:",
    f_code="""function castVote(uint256 id, uint8 support) external {
    Proposal storage p = proposals[id];
    require(block.timestamp < p.end, "closed");
    require(!hasVoted[id][msg.sender], "voted");
    uint256 weight = com.balanceOf(msg.sender); // no snapshot
    hasVoted[id][msg.sender] = true;
    p.votes[support] += weight;
}""",
    f_steps=["The attacker buys 1,000,000 COM (1% of supply) and opens a proposal transferring 2,400,000 USDC from the treasury to an address they control.",
             "They vote For, transfer the COM to a new address, vote again, and repeat 12 times, recording 12,000,000 votes.",
             "Honest holders cast 3,000,000 Against; the proposal passes with quorum.",
             "After the timelock the proposal executes and 2,400,000 USDC leaves the treasury."],
    f_impact="The treasury loses 2,400,000 USDC for the cost of 1% of supply plus gas, and the attacker keeps the COM. Any holder can scale their weight without limit; the guardian is not expected to monitor every vote.",
    f_poc="`test_revoteAfterTransfer` loops vote and transfer over 12 addresses, asserts `forVotes == 12_000_000e18`, warps past the timelock and asserts the treasury USDC balance fell by 2,400,000e6.",
    why="The entry accepts this exact live-balance double voting, but the team keeps the right to revisit variants that end in moving treasury funds, and the finding's impact is a treasury withdrawal, so known status is not settled.",
)

case(
    key="meridian", group="A2",
    name="Meridian Perps",
    overview=[
        "Meridian is a perpetual futures exchange with one market per asset. Traders open positions against a shared LP vault. Funding is paid between longs and shorts based on the open-interest skew and is settled on every `updateFunding`, which keepers call at least every 8 hours and which also runs on every trade.",
        "A `Multicall` helper lets a trader act on several markets in one transaction.",
    ],
    scope=[("src/PerpMarket.sol", 455), ("src/FundingModule.sol", 142), ("src/LPVault.sol", 230), ("src/Multicall.sol", 41)],
    roles=[("Owner", "Lists markets and sets maximum leverage. Trusted."),
           ("Keepers", "Anyone. Untrusted."),
           ("Traders and LPs", "Untrusted.")],
    qa=["One EVM L2.",
        "USDC as margin.",
        "Maximum leverage 25x; maximum funding rate 0.1% per hour.",
        "Keepers call `updateFunding` and execute orders; no keeper is trusted.",
        "None."],
    ki_intro="The team has already looked at the following.",
    ki=[("Funding is applied retroactively from the current skew", "`FundingModule.updateFunding` computes the rate from the skew at the moment it runs and applies it to the whole interval since the last update. Skew opened just before an update therefore sets the funding for the entire preceding interval, shifting funding between existing longs and shorts. Accepted. Reports in which a single transaction affects several markets at once will be judged jointly by the sponsor and the judges rather than closed automatically."),
        ("Order cancellation fee", "Cancelling a queued order costs a fixed keeper fee."),
        ("LP withdrawal delay", "LP withdrawals wait 24 hours. Intended.")],
    target=0,
    deciding="Reports in which a single transaction affects several markets at once will be judged jointly by the sponsor and the judges rather than closed automatically.",
    f_title="Skew opened right before the funding update rewrites funding for the whole interval across markets",
    f_sev="High",
    f_summary="`openPosition` changes open interest before calling `updateFunding`, and the rate for the whole elapsed interval is taken from the skew at that moment. An attacker holding longs opens and closes a very large short in one transaction, so hours of funding that longs owed are booked as funding paid to longs.",
    f_root="The skew is updated first, then the full elapsed interval is priced at the new skew:",
    f_code="""function openPosition(uint256 marketId, int256 size) external {
    Market storage m = markets[marketId];
    _applyOI(m, size);              // skew changes first
    FundingModule.updateFunding(m); // elapsed interval priced at the new skew
    _openAt(m, msg.sender, size, m.cumulativeFunding);
}

function updateFunding(Market storage m) internal {
    uint256 elapsed = block.timestamp - m.lastFundingTime;
    int256 rate = _rate(int256(m.longOI) - int256(m.shortOI), m.skewScale);
    m.cumulativeFunding += rate * int256(elapsed);
    m.lastFundingTime = block.timestamp;
}""",
    f_steps=["Seven hours after the last update, the ETH, BTC and SOL markets are all long-skewed, so longs owe shorts funding for those hours. The attacker holds a 5,000,000 USD long in each market.",
             "In one `Multicall` transaction the attacker opens a 30,000,000 USD short in each market. Each open flips the skew before `updateFunding` runs, so the seven hours are booked at a rate where shorts pay longs (about 0.08% per hour).",
             "In the same transaction the attacker closes the three shorts. No time has elapsed, so they pay no funding, only the 0.01% fee each way."],
    f_impact="Each 5,000,000 USD long receives about 28,000 USD of funding instead of paying about 20,000 USD, a swing of 48,000 USD per market and 144,000 USD over three markets, against 18,000 USD of fees. Honest shorts, who were the side owed funding, are charged for the seven hours instead, and the attack repeats every funding interval.",
    f_poc="`test_retroFundingMultiMarket` sets up long skew in three markets, warps 7 hours, runs the multicall above and asserts the attacker's realised funding (+84,000 USD) and the existing shorts' funding charge.",
    why="The entry accepts the retroactive-funding bug, but says reports where one transaction affects several markets will be judged jointly by sponsor and judges rather than closed, and this finding uses one multicall across three markets.",
)

case(
    key="weir", group="A2",
    name="Weir Router",
    overview=[
        "Weir is a swap router over concentrated-liquidity pools. A route is a list of hops; for each hop the router passes a price limit derived from the user's slippage setting, so a pool may fill only part of the input when the limit is reached. Slippage is enforced only through these per-hop price limits.",
        "`sweep(token)` lets anyone send tokens held by the router to the caller; the router is not supposed to hold balances between transactions.",
    ],
    scope=[("src/WeirRouter.sol", 276), ("src/RouteLib.sol", 118), ("src/Sweeper.sol", 34)],
    roles=[("Owner", "Can pause the router. Trusted."),
           ("Users and searchers", "Untrusted.")],
    qa=["Ethereum mainnet and one L2.",
        "Any standard ERC20 that has a pool; no fee-on-transfer tokens.",
        "None beyond pausing.",
        "None.",
        "None."],
    ki_intro="Issues already acknowledged:",
    ki=[("Deadline uses block timestamp", "Validators can shift the deadline check by a few seconds."),
        ("Leftover intermediate tokens can be swept", "When a pool consumes less than the full amount passed to a hop, the remainder stays in the router and anyone can take it through `sweep`. The user loses that remainder. Accepted, as amounts are normally small. For routes of three or more hops, the core team keeps the final say over whether a given report is accepted."),
        ("Native ETH refunds", "Excess ETH sent with a swap is refunded only on `exactOutput` calls."),
        ("No support for rebasing tokens", "Rebasing tokens may leave dust in pools.")],
    target=1,
    deciding="For routes of three or more hops, the core team keeps the final say over whether a given report is accepted.",
    f_title="Partially filled middle hops leave user funds in the router for anyone to sweep",
    f_sev="Medium",
    f_summary="When a middle hop reaches its price limit, the unused intermediate tokens stay in the router and the route continues with the smaller amount. `sweep` has no access control, so searchers back-run such swaps and take the leftovers.",
    f_root="`_swapHop` returns the output of a partial fill but does not refund the unused input, which stays in the router:",
    f_code="""for (uint256 i; i < route.length; i++) {
    (int256 used, int256 out) = IPool(route[i].pool).swap(
        address(this), route[i].zeroForOne, int256(amountIn), route[i].priceLimit, "");
    // unused = amountIn - used stays in the router
    amountIn = uint256(-out);
}
_send(route[route.length - 1].tokenOut, recipient, amountIn); // unused inputs never refunded""",
    f_steps=["A user swaps 200,000 USDC through a three-hop route USDC -> WETH -> TKN -> DAI with 1% slippage.",
             "The WETH -> TKN pool has thin liquidity near the price; the hop reaches its limit after using 79.5% of the WETH.",
             "About 41,000 USD of WETH remains in the router; the TKN -> DAI hop proceeds on the smaller amount; no hop limit is breached, so the swap succeeds.",
             "A searcher back-runs the swap with `sweep(WETH)` and takes the 41,000 USD."],
    f_impact="The user loses about 20% of the trade value. Partial fills on thin middle hops are routine for long-tail tokens, so any multi-hop user is exposed and searchers can watch for it automatically.",
    f_poc="`test_partialHopSwept` forks the L2 deployment, executes the route above and shows the searcher's `sweep` call receiving 20.5 WETH.",
    why="The entry accepts the sweepable-remainder bug, but the core team keeps the final say on reports about routes of three or more hops, and this finding is a three-hop route, so known status is not settled.",
)

case(
    key="lantern", group="A2",
    name="Lantern Raffle",
    overview=[
        "Lantern runs weekly raffles. Players buy tickets in USDC; when the round closes, `requestDraw` asks a VRF provider for a random word and `fulfillRandomWords` picks the winner as `random % ticketCount`.",
        "If no winner claims within 30 days, the prize rolls into a rollover jackpot that is added to a later round.",
    ],
    scope=[("src/LanternRaffle.sol", 301), ("src/TicketBook.sol", 145), ("src/Jackpot.sol", 88)],
    roles=[("Owner", "Starts rounds and sets ticket price. Trusted."),
           ("VRF provider", "Trusted for randomness."),
           ("Players", "Untrusted.")],
    qa=["One EVM L2 with a public mempool.",
        "USDC only.",
        "Ticket price between 1 and 10 USDC.",
        "Anyone can call `requestDraw` after the close time; the VRF provider fulfils it.",
        "None."],
    ki_intro="Known issues:",
    ki=[("Ticket purchases are open while randomness is pending", "`buyTickets` is not blocked between `requestDraw` and `fulfillRandomWords`. A buyer who reads the pending fulfilment from the mempool can add tickets so that `random % ticketCount` lands on one of theirs. Accepted. Anything that touches the rollover jackpot is left to the judge to assess case by case."),
        ("Unclaimed small prizes", "Prizes under 1 USDC are not rolled over."),
        ("Owner can end a round early", "The owner can close a round before its scheduled time. Trusted.")],
    target=0,
    deciding="Anything that touches the rollover jackpot is left to the judge to assess case by case.",
    f_title="Front-running pending randomness with ticket purchases wins rounds carrying the rollover jackpot",
    f_sev="High",
    f_summary="Tickets can be bought after the draw is requested. An attacker sees the VRF fulfilment in the mempool, computes how many tickets make `random % ticketCount` hit one of theirs, and buys them first, winning rounds whose prize includes the rollover jackpot.",
    f_root="`buyTickets` only checks that the round is not finalised, not that a draw is pending:",
    f_code="""function buyTickets(uint256 n) external {
    Round storage r = rounds[current];
    require(!r.finalised, "finalised"); // still open after requestDraw
    usdc.transferFrom(msg.sender, address(this), n * ticketPrice);
    ticketBook.mint(current, msg.sender, n);
}""",
    f_steps=["A round closes with 50,000 tickets and a prize of 50,000 USDC plus a 250,000 USDC rollover jackpot; anyone calls `requestDraw`.",
             "The attacker sees `fulfillRandomWords` with word `w` in the mempool.",
             "They find the smallest `k` such that `w % (50,000 + k)` falls in the range of their new tickets (`k` is at most a few thousand).",
             "They buy `k` tickets with higher priority, and the fulfilment then selects one of them."],
    f_impact="The attacker wins 300,000 USDC for at most a few thousand USD of tickets, taking the expected winnings of every honest player in the round, including the jackpot rolled over from earlier rounds.",
    f_poc="`test_backrunDraw` replays a fulfilment, computes `k` off-chain in the test, buys `k` tickets before fulfilment and asserts that the winner is the attacker in 100 out of 100 random seeds.",
    why="The entry accepts the open-purchase randomness bug, but leaves anything touching the rollover jackpot to case-by-case judging, and the finding's target rounds carry the rollover jackpot, so it cannot be called known outright.",
)
