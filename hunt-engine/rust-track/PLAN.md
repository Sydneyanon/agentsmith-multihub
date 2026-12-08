# Rust / Solana track: scoping plan

Written 8 Dec 2026. Planning only: nothing was installed or built and nothing was submitted.
Data used: `hunt-library/findings-v2/findings.jsonl` (accepted High/Medium findings from contests that ended on or before
2025-12-31), `hunt-library/auto/c4-feed.json` and `hunt-library/auto/exam-queue.json`. File lists of public
code-423n4 contest repos come from shallow, file-list-only git clones (see "How the language was decided"). No findings of
contests that ended after 2025-12-31 were read.

**Short version.** The library holds about 230 judged Rust High/Medium findings, but only 24 of them are Solana. Most
Rust bugs are the same money-logic bugs we already hunt in Solidity. The Solana-specific ones are a small, sharp set:
the wrong account is accepted, PDA signing is shared or broken, the same account is passed twice, an attacker
creates an account first, or rent is ignored. In the C4 contests we have, Rust contests paid more per finder than
Solidity ones (about 1.6x by median), but there are few of them and the pools are small. The tools needed to build
Solana programs will not fit in the 1.5 GB free on this machine.

---

## 1. Which contests in the library are Rust

### How the language was decided
1. **Code4rena (359 contests in the library).** 349 were matched to `c4-feed.json` (name, `league`, repo URL). For each,
   a shallow git clone that downloads the file list but no file contents gave a count of `.rs`, `.sol`, `.go`, `.cairo` and
   `.move` files and of `Cargo.toml` / `Anchor.toml` files. (The GitHub languages API, `gh api repos/.../languages`, was refused
   in this session: "access not enabled for this repository".)
2. **Sherlock (231 contests).** Judged by contest name and by keywords in the findings text (`.rs` paths, Anchor, PDA,
   CosmWasm, pallet, and so on). Sherlock repos were not opened.
3. **Mixed contests** (Rust plus Go or Solidity) were split finding by finding, using the file paths quoted in each finding.
   Only the Rust findings are counted below.
4. The feed's `league` field is not reliable on its own. `2024-10-coded-estate` is labelled "Solana" but is CosmWasm
   (Nibiru chain). `2024-08/10-superposition` (Arbitrum Stylus, Rust), `2024-08-axelar-network` (Rust ITS hub) and
   `2023-10-zksync` (Rust circuits) are all labelled "eth".

### Rust contests and judged High/Medium findings by family

| Family | Contests in library | High | Medium | Median finders per bug | Contests (pool from C4 feed where known) |
|---|---|---|---|---|---|
| Solana / Anchor | 5 | 10 | 14 | 3 | 2024-04-lavarage (C4, $26.8k, repo now private), 2025-01-pump-science (C4, $20k), 2024-09-woofi-swap-on-solana (Sherlock), 2024-10-orderly-solana-vault-contract (Sherlock), 2025-05-zetachain-cross-chain (Sherlock; only the 4 findings in its Solana gateway program) |
| Stellar / Soroban | 0 | 0 | 0 | - | None loaded. The feed has 2025-02-blend ($125k) and 2025-10-reflector ($20k), but their findings are not in the library (Blend was never loaded; Reflector had "no public report") |
| Cosmos / CosmWasm | 8 | 35 | 75 | 2 | 2022-02-anchor ($170k UST; 14 of 15), 2024-06-andromeda (Sherlock), 2024-10-coded-estate ($29.4k), 2024-11-mantra-dex ($60k), 2024-08-axelar-network ($85k, Rust ITS hub part), 2025-03-seda-protocol (Sherlock; 4 core-contract findings), 2025-09-dango-dex (Sherlock; CosmWasm-style "Grug" chain), 2021-08-gravitybridge ($100k; 5 findings in the Rust relayer) |
| Substrate / Polkadot | 3 | 4 | 18 | 2 | 2024-02-hydradx ($100k), 2024-03-acala ($36.5k), 2024-03-phala-network ($60.5k) |
| NEAR | 0 | 0 | 0 | - | none |
| Other: Arbitrum Stylus (Rust contracts) | 2 | 10 | 15 | 3 | 2024-08-superposition ($60.75k), 2024-10-superposition ($21k) |
| Other: chains, VMs, zk provers (Rust infrastructure) | 6 | 29 | 22 | 1 | 2023-10-zksync (6 circuit findings), 2025-09-succinct ($112.5k), 2025-09-brevis-pico-zkvm, 2024-06-aleo, 2025-09-monad ($500k; 10 of 11), 2025-03-seda-protocol (8 Wasm-VM findings) |
| **Total** | **23 contests (24 rows; seda appears twice)** | **88** | **144** | | **232 Rust findings** |

The "app-level" Rust set used in section 2 is everything except the infrastructure row: 181 findings in 18 contests
(Solana 24, CosmWasm 110, Substrate 22, Stylus 25).

### What could not be classified with confidence
- **Findings left out because the language was unclear (17):** 2025-05-zetachain M-14 and M-28 (Solana-related, but the
  bug may be in the Go observer), 2025-03-seda M-07 and M-08, and all 13 of 2025-02-recall (mostly Solidity facets;
  the Rust part could not be told apart).
- **Contests classified by name, league and finding text only, with no file evidence: 288.** These are 231 Sherlock
  contests, 46 C4 repos whose code sits in git submodules, 7 C4 repos that are now private and 10 C4 library contests
  missing from the feed. Apart from the ones named above, all looked like Solidity/EVM, Go (Cosmos SDK chains) or
  Cairo/Move. It is possible, but unlikely, that a Rust contest is hiding among them.

---

## 2. Judged Rust findings by bug type

Each of the 181 app-level findings was hand-tagged with one root-cause type from its title and summary. This is a
judgement call. The table shows the 15 most common types.

| # | Root-cause type | Total | Sol | CW | Sub | Sty | Share High | Median finders | Rust/Solana-specific? | Examples (contest, id: one line) |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | AMM / curve / pool math and invariants | 23 | 0 | 13 | 5 | 5 | 30% | 3 | Same as Solidity | mantra-dex H-11: stableswap does disjoint swaps and breaks the invariant; hydradx H-01: buy path can drain stableswap liquidity |
| 2 | Denial of service, unbounded work, stuck funds | 22 | 0 | 17 | 4 | 1 | 18% | 2 | Partly: storage bloat with no deposit (Substrate), CosmWasm sub-message reply handling | phala M-02: Pink runtime storage bloat at zero cost; anchor M-09: rewards locked because only the last sub-message reply is handled |
| 3 | Missing state / lifecycle check (listed, approved, staked, expired) | 20 | 0 | 14 | 2 | 4 | 45% | 2 | Same as Solidity | coded-estate H-02: buy allowed after the sale is unlisted; coded-estate H-05: cancelled bid keeps its token approval |
| 4 | Missing account / input validation (wrong mint, pool, position or argument accepted) | 16 | 7 | 8 | 0 | 1 | 63% | 2 | **Yes on Solana (account confusion)** | orderly-solana H-01: deposit mint not checked against allowed mint (15 finders); lavarage H-02: collateral not tied to its own position |
| 5 | Fee formula or fee bypass | 16 | 2 | 10 | 0 | 4 | 13% | 2.5 | Same as Solidity | pump-science M-03: fee drops from 8.76% to 1% in one step at slot 250; mantra-dex H-02: multi-coin fee check can be bypassed |
| 6 | Slippage, front-running, sandwich | 14 | 1 | 8 | 2 | 3 | 29% | 2 | Same as Solidity | hydradx M-03: no slippage check in omnipool remove_liquidity (12 finders); superposition H-07: wrong slippage check in swapOut |
| 7 | Overflow, underflow, divide-by-zero, panic, integer width | 13 | 0 | 10 | 0 | 3 | 23% | 1 | **Rust-specific in form**: a checked overflow panics and causes a DoS; `u64` is too narrow for 18-decimal amounts; wrapping math is needed but checked math was used | superposition H-06: fee-growth math must wrap but reverts; coded-estate M-03: `u64` prices cannot hold 18-decimal tokens |
| 8 | Reward / interest / share accounting | 8 | 0 | 5 | 3 | 0 | 13% | 2.5 | Same as Solidity | acala M-01: rewards can be withdrawn repeatedly while the deduction rate is not 0; anchor M-05: pending bAsset yield can be stolen |
| 9 | Cross-chain message, nonce, replay, ordering | 7 | 3 | 4 | 0 | 0 | 29% | 3 | Partly (Solana gateway programs) | zetachain M-19: `sender` passed to the destination program is not covered by the signature; zetachain M-31: nonce not reset when the TSS key changes |
| 10 | Rounding and precision | 6 | 0 | 5 | 1 | 0 | 33% | 1 | Same as Solidity | dango-dex H-01: wrong rounding direction in ask_exact_amount_out allows theft; acala H-03: shares move out without their reward debt |
| 11 | Token quirks (freeze authority, factory denoms, decimals, rebasing) | 5 | 1 | 4 | 0 | 0 | 40% | 5 | **Partly**: SPL freeze authority, Cosmos tokenfactory denoms | lavarage M-01: no freeze-authority check on collateral mints; mantra-dex H-09: malicious tokenfactory denoms lock rewards |
| 12 | Missing signer / caller / permission check | 5 | 2 | 3 | 0 | 0 | 40% | 4 | **Yes on Solana (signer/authority constraints)** | woofi-solana M-02: create_oracle / create_pool have no permission check (9 finders); andromeda H-01: forged previous_sender in verify_origin |
| 13 | Oracle / price feed | 4 | 0 | 1 | 3 | 0 | 25% | 1 | Same as Solidity | hydradx M-01: direct transfers make the EMA oracle stale |
| 14 | Admin config change not propagated, or wrong setter | 4 | 0 | 3 | 0 | 1 | 25% | 1 | Same as Solidity | superposition H-01: the emergency-council setter updates the NFT manager instead (15 finders) |
| 15 | Native chain module edge cases (staking, slashing, unbonding) | 4 | 0 | 4 | 0 | 0 | 0% | 3 | **Cosmos-specific** | andromeda M-07: a validator slash makes the unstaking queue amounts wrong |

Sol = Solana/Anchor, CW = Cosmos/CosmWasm, Sub = Substrate, Sty = Stylus. "Median finders" is the crowding measure: the
lower it is, the fewer people found the bug.

**Smaller types. Almost all are Solana-specific and almost all are High.**

| Type | Count | Examples |
|---|---|---|
| PDA seeds, bump, shared program signer | 2 (both High; median 7.5 finders) | woofi-solana H-01: signer seeds miss the bump, so CPI signing fails; orderly-solana H-02: one vault PDA signs for every user, so user A can withdraw user B's funds (13 finders) |
| Same account passed twice / self-transfer | 2 | woofi-solana M-03: when two of the pool accounts are the same account, Anchor's exit serialization overwrites one state change; acala H-01: self-transfer of shares |
| Attacker creates the account first / field missing from the update path | 2 (both High) | pump-science H-01: attacker creates the lock-escrow account first and blocks lock_pool; pump-science H-02: migration_token_allocation is never updatable |
| Rent / lamport accounting | 1 | pump-science M-02: the invariant compares lamports (which include rent) with reserves (which exclude it) |
| Liquidation and bad debt | 2 | lavarage H-03: LTV ignores accrued interest; lavarage M-04: dust loans are never liquidated |
| Rust/Solidity interface mismatch (Stylus only) | 2 | superposition-2 H-01: the Solidity and Stylus function definitions do not match |
| Internal accounting error | 3 | superposition-2 H-02: wrong refund when liquidity is short |

**Rust-specific risks that have no judged finding in the library:** token-2022 extensions (transfer hooks, transfer fees),
close-account and revival attacks, CPI to a program ID the caller supplies, sysvar spoofing, and overflow in release builds
where `overflow-checks` is off. All three practice repos set `overflow-checks = true`. The checklist keeps these items
but marks them as not backed by our data.

**Infrastructure findings (51; zksync, succinct, brevis, aleo, monad, seda VM)** are a different job. They are missing zk
circuit constraints (about 25), unmetered Wasm imports and memory growth that can crash nodes (8), and consensus or
transaction-pool DoS (about 10). The median is 1 finder and pools are large ($112k-$500k), but the skills needed are far
from ours. Leave them out of this track for now.

---

## 3. Where the money is

### Crowding (finders per judged High/Medium bug; all platforms)

| Group | H/M findings | Median finders | Mean finders | Share found by 1-2 people |
|---|---|---|---|---|
| Rust app-level, all | 181 | 2 | 3.2 | 62% |
| - Solana / Anchor | 24 | 3 | 4.3 | 46% |
| - CosmWasm | 110 | 2 | 2.7 | 69% |
| - Substrate | 22 | 2 | 2.6 | 64% |
| - Stylus | 25 | 3 | 5.1 | 48% |
| Rust infrastructure | 51 | 1 | 1.8 | 73% |
| Solidity/EVM, all years | 7,072 | 2 | 5.9 | - |
| Solidity/EVM, contests ending 2024-2025 | 2,250 | 3 | 8.9 | 41% |

### Pay per bug (Code4rena only, contests ending 2024-2025, USD pools from the feed)
The feed's pool also pays QA and analysis reports, and C4 splits awards by severity and duplicates. So "pool per finder
slot" (pool divided by the sum of finders over all H/M bugs) is only a rough guide to what one valid H/M submission earns.

| Group | Contests | Median pool | Median H/M per contest | Median $ per H/M bug | Median $ per finder slot | All pools / all finder slots |
|---|---|---|---|---|---|---|
| Rust app-level | 10 | $48,250 | 7 | $3,914 | **$1,907** | **$1,337** |
| Solidity | 67 | $36,500 | 8 | $4,375 | $1,203 | $473 |
| Rust infrastructure | 2 | $306,250 | 9.5 | $29,759 | $11,594 | $13,032 |

**Answer to the profit question: yes, but the sample is small.** Rust app contests were less crowded per dollar: about 1.6x
by median and about 2.8x pooled, with a median of 2 finders against 3. The catch is volume. In 2024-2025 C4 ran 111 "eth"
contests worth $6.85M against 5 "Solana" ($384k), 5 "Cosmos" ($330k), 3 "Polkadot" ($197k) and 2 "Stellar" ($145k)
contests. Solana bugs in particular were not lightly crowded: median 3 finders, and the clear account-check bugs drew
7-15 finders. There is no Sherlock pool data for contests before the cutoff, so Sherlock is not compared.

---

## 4. Practice contests and hold-out

| Pick | Repo | Family | Scope | Pool | Judged H/M | Why |
|---|---|---|---|---|---|---|
| 1 | `code-423n4/2025-01-pump-science` (ended 2025-01-23) | Solana / Anchor 0.29 | 2,030 SLOC (README table) | $20,000 | 5 (2H, 3M) | The only C4 Solana contest in the library with public code and a measured scope. It already has bankrun tests and `proptest` as a dev-dependency. Its bugs are Solana-flavoured: account pre-creation, rent in the invariant, fee steps. Unsure: the migration instructions call Meteora, and the repo ships no `.so` files, so those tests may need program binaries that cannot be fetched offline. |
| 2 | Sherlock `2024-09-woofi-swap-on-solana` (repo `sherlock-audit/2024-08-woofi-solana-deployment`, from the finding links) | Solana / Anchor | **not measured** (Sherlock repos were not opened under this task's rules; two programs, woofi and rebate_manager) | not in our data | 5 (2H, 3M) | The most Solana-specific bug mix in the library: PDA seeds missing the bump, a missing pool constraint, same account passed twice, missing permission check. Before using it, check that the scope is 1,000-5,000 lines. |
| 3 | `code-423n4/2024-10-coded-estate` (ended 2024-10-11) | CosmWasm (labelled "Solana" in the feed) | about 2,650 code lines (README cloc table, including the cw721 package) | $29,400 USDT | 18 (9H, 9M) | Many judged bugs at low crowding (median 2). Mostly state/lifecycle and input-validation bugs, which sit closest to the Solana account-check habit. Uses `cw-multi-test`, which runs as ordinary native Rust tests and needs no special chain toolchain, so it is the one most likely to build on this machine. |
| Reserve | `code-423n4/2024-03-acala` | Substrate | 1,135 SLOC | $36,500 | 7 (3H, 4M) | Good size and bugs (self-transfer, first-depositor, rounding). A Substrate build is far too heavy for this machine. |

Not usable: `2024-04-lavarage` (Solana, 7 H/M) because its repo is private now. `2024-10-orderly-solana-vault-contract`
has only 3 H/M.

**Best post-cutoff Rust hold-out (exam only; name, date and pool only):** **2026-02-jupiter-lend**, Solana, ended
2026-03-13, $107,000 USDC (C4). Other post-cutoff Rust-league contests in the feed: 2026-04-k2 (Stellar, 2026-05-27,
$135,000), 2026-04-layerzero-stellar-endpoint (Stellar, 2026-04-14, $101,000), 2026-02-injective-peggy-bridge
(Cosmos, 2026-03-17, $105,500; language not checked) and 2025-12-rujira (Cosmos, ended 2026-01-16, $40,000; not in
`exam-queue.json` but past the study line).

---

## 5. Tooling plan

Already on this machine: Rust stable 1.97 (`cargo`, `clippy`, `rustfmt`; about 0.6 GB in `~/.rustup`), Node 22 with
pnpm/yarn, and Docker. There is no Solana CLI, Anchor or platform-tools. Free disk is about 1.5 GB. `~/.cargo` takes 1.9 GB:
`~/.cargo/git` is 1.3 GB and `~/.cargo/registry` 0.5 GB, both left over from building aderyn. That is the obvious
space to reclaim if the owner agrees.

All sizes below are rough estimates from memory, not measured here. **Check every version and size against current
docs before installing.** Solana renamed its CLI to Agave, the Anchor version manager changed from building from source to
downloading binaries, and Trident has had large rewrites.

| Pipeline stage (Solidity tool) | Rust / Solana equivalent | Rough disk | Rough install time | Fits in 1.5 GB? |
|---|---|---|---|---|
| Setup and build (forge build) | Agave (Solana) CLI release: provides `cargo build-sbf` and `solana-test-validator` | 0.5-1 GB (unsure) | 5-10 min download | No, together with the next row |
| | platform-tools (the SBF Rust/LLVM toolchain that `cargo build-sbf` downloads on first use) | 1-2 GB extracted (unsure) | 5-10 min | **No** |
| | Anchor CLI (via `avm`) pinned to the repo's version (0.29 for pump-science). Optional: `cargo build-sbf` builds Anchor programs without it, but you lose IDL generation | 50-100 MB binary; building from source needs 1-3 GB temporarily | 1 min (binary) to 20 min (source) (unsure which applies to 0.29) | Binary only |
| | Per-program `target/` directory (Anchor plus Solana crates) | 1-3 GB in debug builds | 5-15 min first build on 4 cores | **No** |
| | CosmWasm: plain `cargo test` with `cw-multi-test` (native, no chain) | 0.5-1.5 GB target dir (unsure) | 5-10 min | Borderline |
| | Substrate / Polkadot SDK | 10-30 GB, more than 30 min | | **No** |
| Proofs (forge test repro) | **LiteSVM** (Rust dev-dependency, or its Node bindings): loads the built `.so`, sets accounts and clock directly, fast and deterministic. Alternatives: **solana-bankrun / anchor-bankrun** (Node; pump-science already uses it), **Mollusk** (single-instruction harness), `solana-program-test` (older, heavier; its native-processor mode can skip the SBF build, unsure for Anchor 0.29) | tens of MB of crates, but adds to `target/` (above) | minutes | Only if build fits |
| | `solana-test-validator` (a full local validator) | ledger 0.3-1 GB, 1-2 GB RAM | | No; not needed |
| Fuzz confirm (medusa/echidna short runs) | **proptest** on extracted math functions (curve, fees): a plain dev-dependency on stable Rust | small | none | **Yes** |
| | Trident (Ackee; Anchor-aware fuzzer; the version line and engine changed recently, unsure) | needs the Anchor and Solana toolchain plus its own target dir, 2-4 GB | 15-30 min | No |
| | cargo-fuzz (needs a nightly toolchain, about 0.6 GB) / honggfuzz-rs (needs `binutils-dev`, `libunwind-dev`) | 0.6-1.5 GB | 10-20 min | No (cargo-fuzz just maybe) |
| Static (slither/aderyn/wake) | `cargo clippy` (installed); `cargo-audit` (binary about 20 MB plus advisory DB about 30 MB; building from source needs about 0.5 GB temporarily) | small | 5-10 min | Yes |
| | `cargo-geiger` (counts `unsafe`; slow, often breaks on new compilers; low value for Anchor) | about 0.5 GB build | 10 min | Skip |
| | Solana-specific linters: Anchor's own build-time checks (`/// CHECK:` on unchecked accounts); `radar` (Auditware); Trail of Bits `solana-lints` via `dylint` (needs nightly); sec3 X-ray (commercial). Maintenance status of all of these is **unsure**: check before relying on them | varies | varies | Check first |

### Recommended minimum: enough for an AI reviewer to prove a Solana bug with a test that replays
1. **Rust stable (have) + Agave CLI + platform-tools**, so `cargo build-sbf` builds the program at the contest commit.
   Pin the Solana and platform-tools version to what the repo's Anchor version expects. Old contests may each need their
   own platform-tools version, and each costs another GB or so.
2. **LiteSVM as the proof harness.** Each claim becomes one `#[test]`: load the built `.so`, set up accounts, send the
   attack transaction, and assert that funds moved or the invariant broke. Run it with `cargo test` (this is the replayable
   proof). If a repo already ships bankrun tests, as pump-science does, a bankrun test is acceptable instead.
3. **proptest** for a short fuzz confirm on pure math (curves, fees, interest).
4. **clippy + cargo-audit** as the cheap static pass, alongside the checklist in section 6.

Estimated total: **3-5 GB plus 15-30 minutes** for the first contest. **It will not fit in 1.5 GB.** Options for the
owner: free `~/.cargo/git` and `~/.cargo/registry` (about 1.8 GB, rebuildable), add disk, or use a separate box.
Without new space, the only track runnable here is CosmWasm with `cw-multi-test` (practice pick 3), and only
borderline. Leave out for now: solana-test-validator, Trident, cargo-fuzz/honggfuzz, cargo-geiger and Substrate.

---

## 6. Checklist draft for the first-pass reviewer (Solana / Anchor)

Each line cites the judged findings that motivate it. Lines marked [no data] come from general knowledge only.

1. For every token, mint or vault account passed in, is it tied to stored config, such as `mint == allowed_mint` or
   `pool.base == quote` where required? (orderly-solana H-01, zetachain H-05, woofi-solana H-02)
2. Are accounts that must belong together checked against each other (position and collateral, loan and claim), including
   when the attacker opens two positions in one transaction? (lavarage H-02, H-01)
3. If the program inspects other instructions in the transaction, does it check their program id, accounts and amounts,
   not just that they exist? (lavarage H-01: "insufficient instruction validation")
4. Can the caller pass themselves as the fee recipient, beneficiary or treasury account? (lavarage M-02)
5. Who may call each create/init/admin instruction, and do the authority constraints on init match those on later use?
   (woofi-solana M-02, M-01)
6. Do PDA signer seeds include every seed plus the bump? Is the signing PDA per user/position, or one shared vault
   authority that can sign for anyone? (woofi-solana H-01, orderly-solana H-02)
7. What happens when the same account is passed in two slots (from == quote, self-transfer)? Anchor writes each copy
   back at exit, so the last write wins. (woofi-solana M-03, acala H-01)
8. Can an attacker create an account the protocol later creates with `init` (escrow, lock account, ATA), and so block the
   flow? (pump-science H-01)
9. Is every config field that is set at initialize also settable in the update instruction and read from the same place?
   (pump-science H-02)
10. Do lamport-based balance or invariant checks subtract the rent-exempt minimum, and must users keep rent after paying?
    (pump-science M-02, M-01)
11. Are fees computed after the final price adjustment, and is every piecewise fee or price formula continuous at its
    boundaries? (pump-science M-01, M-03)
12. Collateral and pool mints: is there a freeze authority (or a token-2022 extension such as transfer fee or transfer
    hook) that can freeze or drain protocol-owned token accounts? (lavarage M-01; token-2022 part [no data])
13. Cross-chain gateways: is every field forwarded to the destination program (sender, amount, accounts) covered by
    the verified signature, and is the nonce reset or bound when the signer key rotates? (zetachain M-19, M-31)
14. Do the writable/signer flags used by off-chain transaction builders match the program's `Accounts` struct, and can
    extra accounts make an observer reject the transaction? (zetachain M-09; M-28 is related, language unsure)
15. Lending: does the LTV/liquidation check include accrued interest, is there a minimum position size, and can a lender
    change the rate under an open loan? (lavarage H-03, M-04, M-03)
16. Arithmetic: is `overflow-checks` on in the release profile, are `checked_*` results handled without a panic that blocks
    funds, and is wrapping math used where it is intended (Uniswap-style fee growth)? (superposition H-06, H-04;
    dango-dex M-03, M-04, M-15; mantra-dex H-07)
17. CPI: is the target program id fixed (never taken from the caller), and are account owners checked after the
    CPI? [no data]

---

## 7. Open questions and risks for the owner

1. **Disk:** the Solana build chain needs about 3-5 GB and only about 1.5 GB is free. Should we free the 1.8 GB cargo cache, add disk, or use another box?
2. **Thin data:** only 24 judged Solana H/M are in the library. Should we load more Solana reports from before the cutoff (Meteora, Sherlock/Cantina Solana contests) before trusting the checklist?
3. **Old toolchains:** each old contest pins its own Anchor and Solana version, so practice runs may need several platform-tools installs.
4. **Profit:** Rust pays more per finder here, but on 10 C4 contests and far fewer contests overall. Solana bugs were not lightly crowded (median 3).
5. **Exam hygiene:** Jupiter Lend must stay sealed. 2025-12-rujira is past the line but missing from `exam-queue.json`, so add it.
