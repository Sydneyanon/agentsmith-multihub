# RULES-1: an invariant rules library, wired to Medusa and Echidna (synthetic fixtures only)

Built 2026-12-06 on branch `claude/rules-1`, cut from `origin/main` (`66712f3`), on TSK's word ("Do it all").

## What it is for

HUNTER-2 found that the proof-writer judges leads well, but the static-analysis tips rarely point at the real bug. RULES-1 tries a
different kind of lead. Each rule is a property that a real 2023–2025 exploit broke. When Medusa or Echidna breaks one on a target,
it gives a lead backed by a concrete call sequence.

## Data line (TSK decision 29)

- The rules are built **only** from MODERN-LIB (branch `claude/modern-lib`, commit `318068b`): 99 incidents dated
  2023-01-16..2025-12-01.
- Each rule cites the entries that motivate it, by id. No exploit or PoC code is copied.
- `modern-lib-ids.json` holds only the id, date and class of each entry. The unit tests check that every cited id exists and is
  dated 2025-12-31 or earlier.
- Nothing dated 2026 or later was read.
- No rule has been run on DEV-LIB, MODERN-LIB or any real project. The only targets so far are the synthetic fixtures written here.

## Where things are

| path | what |
|---|---|
| `apps/api/src/engine/fuzz-rules/catalogue.ts` | the 23 rules: id, class, MODERN-LIB entries, statement, shape (roles, constructor needs, triggers), Solidity template |
| `apps/api/src/engine/fuzz-rules/surface.ts` | target surface from the repo's Solidity parser: functions (own, inherited, public getters), ABI types, constructor, source |
| `apps/api/src/engine/fuzz-rules/select.ts` | rule selection and role binding, with a reason for every yes and no; constructor binding to mocks by parameter name |
| `apps/api/src/engine/fuzz-rules/harness.ts` | harness generator: one `RulesHarness_<id>` per rule, with `property_<slug>` (Medusa) and `echidna_<slug>` (Echidna) |
| `apps/api/src/engine/fuzz-rules/sol/RulesMocks.sol` | shared mocks and `RulesBase` (see below); written for solc 0.6.12 to 0.8.x |
| `apps/api/src/engine/fuzz-rules/run.ts` | runner: verified image, C4 sandbox via `runFixed` (as `fuzz-smoke.ts`), configs, verdict and counterexample parsing, result JSON |
| `apps/api/src/engine/fuzz-rules/fixtures/` | 38 synthetic contracts and `fixtures.json` (a vulnerable and a fixed contract for each rule) |
| `apps/api/src/engine/fuzz-rules/fuzz-rules.test.ts` | unit tests: catalogue provenance, selection, constructor binding, generation, parsers (no tools) |
| `scripts/fuzz-rules.ts` | CLI runner |
| `scripts/fuzz-rules-e2e.ts`, `scripts/fuzz-rules-e2e.test.ts` | fixture end-to-end driver, and its gated vitest wrapper (`RULES_E2E=1`) |
| `eval/brief/RULES-1/e2e-1.json` | the end-to-end result (all 23 pairs, both tools) |
| `eval/brief/RULES-1/prereg-draft.md` | DRAFT pre-registration of "rules + fuzzers on vs off" (not frozen, not run) |

## How a harness works

`RulesBase` deploys the following, all inside the harness's no-argument constructor:

- **tokenA and tokenB.** At the fair price, 1 tokenA = 1 tokenB.
- **An ERC777-like hook token.** It calls the sender back before tokens leave the sender's account.
- **A fixed feed.** Its price is 1e18.
- **A zero-fee constant-product pair.** Anyone can swap on it, and it holds 1e24 of each token.
- **An attacker counterparty.** It answers any call with a value the attacker chooses.
- **Three actors.** The attacker and the victim each get 1e30 of each token, 1 000 ETH, and approvals to the target and the pair.
  The stranger gets nothing. An actor forwards calls, can re-enter a configured call from any callback it receives, and can record
  a view read inside that callback.

The constructor also deploys the target. It binds each constructor argument by parameter name:

| parameter name looks like | gets |
|---|---|
| oracle or feed | the feed |
| pool, pair or router | the pair |
| a token (asset, collateral, debt, want, token0/1, …) | tokenA or tokenB |
| anything else that is an address | the harness itself (the owner) |

`--ctor-args` overrides the binding. Every call to the target is a low-level `abi.encodeWithSignature`, so the harness does not
depend on the target's return types.

Some rules use generic **surface actions** (R17–R22). These call every supported state-changing function, up to 16–20 of them,
with fuzzed arguments:

- amounts are spread over 1 to 1e25;
- addresses come from the actor and mock pool;
- `bytes` values come from a few useful encodings, including `transferFrom(victim, attacker, x)`;
- `uint256[]` arrays may hold duplicate ids.

The caller is the stranger, the attacker or victim, or the owner, depending on the rule.

## The rules

| id | class | rule | broken when (vulnerable fixture) |
|---|---|---|---|
| R01 | vault-share-inflation | vault round trip gives the attacker no free value | the share price comes from `balanceOf(this)`: deposit, donate, victim deposit, redeem |
| R02 | vault-share-inflation | a successful deposit always mints shares | the same naive vault; the victim's deposit mints 0 shares |
| R03 | precision-rounding | `withdraw(assets)` always burns shares (rounds up) | the shares to burn round down |
| R04 | vault-share-inflation | the share price cannot more than double in one call (≥ 1e6 shares) | a donation moves the price |
| R05 | vault-share-inflation | `mint(shares)` pays at least half the pro-rata value | `mint` forgets to pull the assets |
| R06 | precision-rounding | credited balances ≤ the tokens actually held | `uint64` cast on the pull, full amount credited |
| R07 | token-mechanics | sum of the holders' balances ≤ totalSupply, including self-transfer | cached from/to balances double on `from == to` |
| R08 | oracle-manipulation | the price view stays within 10% whatever is swapped in the pool | price read from the pool's reserves |
| R09 | oracle-manipulation | deposit, trade and borrow leave the attacker no richer at the fair price | borrowing against the spot price |
| R10 | slippage-mev | protocol-made swaps get at least 95% of fair value | a public `harvest()` with `minOut = 0` |
| R11 | reentrancy | re-entering an ETH payout pays no more | pays before zeroing the balance |
| R12 | reentrancy | balance-delta credit ≤ holdings under hook re-entry | credit is `after - before` around a caller-chosen token, no lock |
| R13 | read-only-reentrancy | the price view inside the ETH callback = the view after the call | ETH sent before the shares are burned |
| R14 | callback-trust | direct callback calls move none of the target's or approvers' tokens | `uniswapV3SwapCallback` pays any caller |
| R15 | callback-trust | a caller-supplied pool cannot extract value | the router pays out the amount the pool claims |
| R16 | arbitrary-call | user-chosen call target and data cannot spend approvals | `zap(amount, target, data)` with no allow-list |
| R17 | arbitrary-call | no allowance is left to user-chosen addresses | approves an escrow the caller chooses, never clears it |
| R18 | access-control-initializer | a stranger changes no privileged getter and takes no funds | `setOracle` with no modifier (solc 0.6.12) |
| R19 | access-control-initializer | after the deployer's initialize, nobody can initialize again | the `initialized` flag is checked but never set |
| R20 | access-control-initializer | attacker or stranger calls never raise supply or lower the victim's balance | public `burn(from, amount)` |
| R21 | solvency-liquidation | the attacker and victim are healthy after every action | `emergencyWithdraw` skips the health check |
| R22 | reward-accounting | a batch claim pays ≤ the claimable amount of the distinct ids | a duplicated epoch pays twice |
| R23 | amm-math | a swap never lowers reserve0 × reserve1 | K check scale mismatch (`10000` vs `1000**2`) |

Each rule's MODERN-LIB entries are in `catalogue.ts` (`entries`). For example:

- R01 cites hundredfinance, onyxprotocol, sonne-finance and others.
- R13 cites dforce, midascapital, sentiment, sturdy-finance, conic-finance and curve.
- R23 cites swapos-v2, linkdao, velocore and kyberswap.

**Not covered** (stated, not attempted):

- signatures and permits (SK-signature-1 already covers them);
- bridges, except the access and arbitrary-call parts;
- governance;
- compiler bugs;
- storage and transient-storage collisions;
- concentrated-liquidity tick maths.

## Running it

    export AGENTSMITH_TOOLS_ROOT=/root/.cache/agentsmith-tools/image-fuzz      # active lock c2cc3559…
    npx tsx scripts/fuzz-rules.ts --project <dir> --contract <Name> --select-only
    npx tsx scripts/fuzz-rules.ts --project <dir> --contract <Name> [--rules R01,R08] [--tools medusa,echidna] --out result.json
    npx tsx scripts/fuzz-rules-e2e.ts --out eval/brief/RULES-1/e2e-1.json
    npx vitest run apps/api/src/engine/fuzz-rules                                # unit tests (part of npm test)
    RULES_E2E=1 npx vitest run scripts/fuzz-rules-e2e.test.ts                    # end to end (slow; skipped otherwise)

The result file (`agentsmith-fuzz-rules-result/1`) holds:

- the selection, with reasons, and the constructor binding;
- the solc version, the tools lock and image id, and the campaign;
- one row per (rule, tool), with:
  - `verdict` (`broken` / `held` / `error`);
  - `counterexample`: the call sequence, shrunk for Echidna;
  - `seed`: Echidna's seed, or null for Medusa;
  - `duration_ms`, exit code, harness sha256, output sha256 and the output tail.

**Default campaign.** It was fixed before the end-to-end run and not changed after.

| tool | workers | test limit | sequence length | other |
|---|---|---|---|---|
| Medusa | 2 | 50 000 | 30 | 120 s timeout |
| Echidna | 1 | 50 000 | 30 | seed 1 |

The harness holds 10 000 ETH. Medusa runs with coverage on: with coverage off, 1.5.1 crashes (FUZZ-TOOLS). Echidna 2.4.0 refuses
`--seed` together with `--timeout`, so its campaign is bounded by the test limit alone.

**Tools.**

- The fuzzers run only from the verified image, through the project runner, in the C4 sandbox:
  - no network;
  - read-only image and snapshot;
  - per-run uid and cgroup.
- The pinned solc is put first on `PATH`.
- No binary was run by hand.

## Results on the fixtures (end to end)

All runs used the tools image `image-fuzz` (lock `c2cc3559…`) in the C4 sandbox, with the default campaign.

### Run 1 (`e2e-1.json`, catalogue `rules-1.0`)

All 23 pairs and both tools: 92 runs, **89 gave the expected verdict**, and 3 did not. The mismatches are kept as found.

| rule | fixture | tool | expected | got | cause |
|---|---|---|---|---|---|
| R09 | LendingSpot (vulnerable) | Medusa | broken | held | search miss. Echidna broke it in 3 calls. The profitable path needs a near-exact round trip, which random amounts rarely produce |
| R10 | HarvesterSafe (fixed) | Medusa | held | broken | **rule bug**: selling 2 wei returned 1 wei after integer rounding, which read as "< 95% of fair value" |
| R10 | HarvesterSafe (fixed) | Echidna | held | broken | the same rule bug (shrunk to `harvest(); reward(1); harvest()`) |

Two changes followed, both to the rules and not to the fixtures or the campaign:

- **`rules-1.1`.** R10 allows 1 wei of rounding: `(received + 1) * 100 < sold * 95`.
- **`rules-1.2`.** R09 gets `act_swap_back`, which sells the attacker's surplus of a token back to the pair. This is a generic
  round-trip helper.

### Re-runs after the changes

- **Run 2** (`e2e-2.json`, `rules-1.1`, R09 and R10).
  - R10: all 4 runs as expected.
  - R09: Medusa missed the vulnerable fixture again.
- **Run 3** (`e2e-3.json`, `rules-1.2`, R09): all 4 runs as expected.
- **R09 repeated.** Medusa on the vulnerable fixture was run twice more by hand. It broke the rule both times (13.3 s and 17.0 s),
  so 3 of 3 runs broke it after the change.
- **Not re-run.** The other 21 rules were not re-run after `rules-1.1` and `rules-1.2`. Those versions change only R09 and R10.

**Current state.** All 23 rules break on their vulnerable fixture and hold on their fixed one, with both tools: runs 1–3 together,
under `rules-1.2`.

Every broken run has a non-empty call sequence, 1–4 calls long. For example, R01 on the naive vault was shrunk by Echidna to
`act_attacker_deposit; act_attacker_donate; act_victim_deposit(0); act_attacker_redeem(0)`.

### Run times (run 1, seconds)

| | median | min | max | sum over 23 |
|---|---|---|---|---|
| Medusa, vulnerable (breaks) | 6.2 | 3.0 | 15.0 | 141 |
| Echidna, vulnerable (breaks) | 7.8 | 3.5 | 56.7 | 283 |
| Medusa, fixed (runs to the 50 000-call limit) | 17.9 | 10.9 | 27.2 | 399 |
| Echidna, fixed (runs to the 50 000-call limit) | 98.9 | 17.9 | 216.6 | 2 486 |

All 92 runs took 56 minutes of wall time, run one after another. When a rule holds, Echidna takes most of the time.

## Status

- **BUILT:** yes.
- **CONNECTED:** the CLI only. No engine step or brain step calls it.
- **VALIDATED:** on synthetic fixtures only. Every rule breaks on its vulnerable contract and holds on its fixed one, with both
  tools. No real code has been run.
- **DEMONSTRATED:** no.

## Known limits

- **Shape-bound.** A rule applies only when the target exposes the function names and signatures it knows. The target must also be
  deployable alone, with a constructor that can be bound by name. Proxies, factories and multi-contract systems need
  `--ctor-args`, or they are out of reach.
- **Loose bounds.** These stop rounding noise from reading as a bug, at the cost of missing small effects:
  - R04 allows a 2× price step and is checked only at ≥ 1e6 shares;
  - R05 requires at least half the pro-rata value;
  - R08 allows a 10% band;
  - R10 requires 95% of fair value.
- **Assumptions inside the rules.**
  - R12 does not know whether the credit getter takes (user, token) or (token, user), so it tries both and takes the larger.
  - R14 and R16 encode callback data in a few common layouts only.
- **Medusa 1.5.1 has no seed option,** so its counterexamples change from run to run.
- **Pragmas.** Targets whose pragma allows no pinned solc of 0.6.12 or later are not run. The harness uses `{value:}` call
  options, `abstract` contracts and `override`, which need 0.6.x. R18 is checked on a 0.6.12 fixture pair.
