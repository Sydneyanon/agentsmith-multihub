# Local real run 1: crytic/not-so-smart-contracts

**What this is.** One complete local investigation of a real public repository: the source was acquired, analysed, its leads were challenged, and an evidence-backed dossier was persisted and shown in the hub. The run used real processes and a disposable local Postgres database. It is a **capability check on a known, public teaching repository, NOT a discovery.** The repository is Trail of Bits' collection of deliberately vulnerable examples. Nothing about it is confidential, and nothing here is eligible for any bounty.

**Source label (applies to everything in this folder).** This is real public repository content (`crytic/not-so-smart-contracts`) at commit `020dbdbde3e0c2e8de5f3944e7455e438b0995d5` (2023-02-24, "Update README.md"). It was served by a local GitHub stand-in (`apps/api/src/acquisition/testing/loopback-github.ts`) because the session proxy blocks api.github.com and codeload.github.com. The stand-in served a local `git clone` of that commit: the real tree listing and the real `git archive` bytes, with real commit, tree and blob ids. The production `GitHubSource` ran unchanged against it, in the worker for acquisition and in the API for D2. **The D2 GitHub-tree verification therefore verified against the stand-in, not against GitHub itself.** Where the dossier and the Operations panel say "verified against GitHub", that means the stand-in.

Reproduce it with `npm run build`, then:

```
TEST_DATABASE_URL=… npx tsx scripts/local-research-demo.ts --clone <clone> --repository crytic/not-so-smart-contracts --commit 020dbdbde3e0c2e8de5f3944e7455e438b0995d5
```

## The run

| | |
|---|---|
| intake | `POST /v1/intake {kind:"url", value:"https://github.com/crytic/not-so-smart-contracts/tree/020dbdb…"}` → 202, `workflow_type: repository_research` |
| run | `3a1a263f-d6ec-4b9c-a7e7-fff01b5bec0a`, succeeded (created 18:37:51.392Z, completed 18:37:53.450Z, about 2.1 s) |
| worker | option D, remote: `WORKER_STORE=api`, a run-scoped token minted through the API (`af0522f0…`), no database credential; `STRUCTURAL_ANALYSIS_ENABLED=true`; exit 0 |
| API | the real `server.ts` process; worker API on its private listener; `NODE_ENV=test` (needed so GitHubSource accepts the loopback origin) |
| stages | acquire_repository 0.4 s → analyze_structure 0.6 s → challenge_leads 0.4 s → build_dossier < 0.1 s, each on attempt 1 |
| snapshot | `ad167e29-…`: 47 files stored (190 KB), completeness `complete`, manifest `b0d4fb23…`; D2: 47/47 files matched tree `8e0f38f4…` (against the stand-in) |
| analysis | 25/25 Solidity files analysed, 53 contracts, 243 functions, 0 parse problems, 0 imports; protocol model `f5dd2d18…` |
| leads | 35 hypotheses, backed by 53 evidence spans: access-control 14, unchecked-call 11, reentrancy 5, initializer 3, selfdestruct 2 |
| evaluations | 35 in total: 7 supports, 28 inconclusive, 0 contradicts, 0 weakens (details below) |
| dossier | content `814ad1d5…`; investigations 35 (7 `corroborated_same_family`, 28 `open`; 3 with an unresolved identity, 1 related pair); human review: none |
| coverage | **PARTIAL**, because of 5 inline-assembly blocks the structural analysis does not model (SpankChain_Payment.sol:70, 128, 816; WalletLibrary.sol:259, 411). Dependencies were not resolved: this run has no dependency stage, and the repository declares none. |

In remote mode, `analyze_structure`, `challenge_leads` and `build_dossier` are **derived by the API** from the sealed snapshot: the worker only asks for them. The worker itself does the acquisition.

Evaluations by validator (outcome counts):

| validator | supports | inconclusive |
|---|---|---|
| execution-challenge-access-control | 4 | 10 |
| execution-challenge-unchecked-call | 1 | 10 |
| reentrancy-execution-validator | 1 | 4 |
| execution-challenge-selfdestruct | 1 | 1 |
| execution-challenge-initializer | 0 | 3 |

## Files

| file | contents |
|---|---|
| `records.json` | Everything read back through the HTTP API: overview, projects, project, snapshot, files, surface, progress, coordination, activity, timeline, engine status and components. It also holds the intake request and response, step timings and outputs, and the stand-in's request log. |
| `hypotheses.json`, `evidence.json` | Every hypothesis in detail (evidence, evaluations, events), and every evidence span. |
| `dossier.json`, `dossier.md` | `GET /v1/research/snapshots/:id/dossier`, rendered with the same renderer. |
| `worker.log`, `api.log` | Process output. The API ran at LOG_LEVEL=warn and logged nothing. |
| `screenshots/` | Hub views, desktop 1280 px and phone 390 px, scale 1; the token was typed into the unlock screen. Desktop: 01 Research Home, 02 Control Room, 03 Projects, 04 Project, 05 Repository, 06 Hypotheses, 07 Hypothesis, 08 Evidence, 09 Activity, 10 Operations, 11 Operations coordination panels. Phone: 12 Operations, 13 Hypotheses. |

## Measurement: documented examples vs leads

The comparison was made **after** the run. The repository's directory names and READMEs were read only for this table. Nothing in the analysis was tuned with them.

| documented example (README) | lead raised? | class, location | challenge outcome (family) |
|---|---|---|---|
| bad_randomness: theRun `random` (blockhash/timestamp) | **no** | there is no bad-randomness rule (two unchecked-send leads in theRun.sol: 126 and 133) | n/a |
| denial_of_service: auction.sol insecure `DosAuction.bid` (`require(send)`) | **no** | there is no DoS rule | n/a |
| denial_of_service: list_dos.sol `refundDos` loop | **no** | there is no DoS rule | n/a |
| forced_ether_reception: coin.sol MyAdvancedToken | **no** | there is no rule for this class | n/a |
| incorrect_interface: Alice/Bob signature mismatch | **no** | needs ABI / selector comparison; not modelled | n/a |
| integer_overflow: integer_overflow_1.sol | **no** | no overflow lead raised | n/a |
| race_condition: RaceCondition.sol (approve/price front-running) | **partly, wrong class** | access-control at RaceCondition.sol:42 (`buy` writes `owner`); this is not a race-condition lead | inconclusive (access-control execution challenge) |
| reentrancy: Reentrancy.sol `withdrawBalance` | **yes** | reentrancy, Reentrancy.sol:17 (call), then the write at :20; the `_fixed` variants raised no lead | supports (reentrancy-execution-validator) |
| reentrancy: DAO (`splitDAO` / `withdrawRewardFor`) | **no** | the external call goes through a typed contract call (`rewardAccount.payOut`) into another contract; it was not traced as reentrant | n/a |
| reentrancy: SpankChain `LCOpenTimeout` | **yes** | reentrancy, SpankChain_Payment.sol:422 (token transfer before the state update) | inconclusive (reentrancy-execution-validator) |
| unchecked_external_call: KotET sends at lines 100, 107, 120, 161 (the README's numbers are about one line off) | **partly** | unchecked-call at :101 (twice: `claimThrone` and `fallback` via `claimThrone`) and :162 (`sweepCommission`); the sends at :108 and :121 got no lead of their own | inconclusive (unchecked-call execution challenge) |
| unprotected_function: Unprotected.sol `changeOwner` | **yes** | access-control, Unprotected.sol:21 | supports (access-control execution challenge) |
| unprotected_function: Parity WalletLibrary `initWallet` | **yes** | initializer, WalletLibrary.sol:203 (`initWallet`), plus `initMultiowned` :109 and `initDaylimit` :203 | inconclusive (initializer execution challenge) |
| variable shadowing: inherited_state.sol | **no** | there is no shadowing rule | n/a |
| wrong_constructor_name: Rubixi `DynamicPyramid` | **yes** | access-control, Rubixi.sol:17 | supports (access-control execution challenge) |
| wrong_constructor_name: incorrect_constructor.sol `IamMissing` | **yes** | access-control, incorrect_constructor.sol:16 | supports (access-control execution challenge) |
| honeypots (bonus, README): KOTH shadowed `owner` | related | access-control, KOTH.sol:22: `Stake` writes the child's `owner`. The README's point is that the shadowed variable makes this a trap, so "supports" corroborates a literal reading that the honeypot exploits. | supports (access-control execution challenge) |
| honeypots: PrivateBank `CashOut` looks reentrant | yes (as reentrancy) | reentrancy, PrivateBank.sol:32; the trap (a hostile `Log` contract) is outside the model | inconclusive (reentrancy-execution-validator) |

**In summary:** 4 of the 11 vulnerability classes in the README had documented examples raised with the right class (reentrancy, unchecked call, unprotected function and wrong constructor name: 7 of the 8 examples in those classes, one (KotET) only in part). Race condition was hit at the right place, but with the wrong class. Five classes have no rule at all: bad randomness, DoS, forced ether, incorrect interface and variable shadowing. Integer overflow raised nothing. Two documented examples within covered classes were missed: the DAO reentrancy and two of KotET's four sends.

**Leads that are not documented examples** (19 of 35):

- theRun.sol: unchecked send at :126 and :133.
- auction.sol: **`SecureAuction.withdraw`** unchecked send at :51 (supports). This is the README's *secure* version. An unchecked send there is real, but it is not the documented vulnerability.
- GiftBox `SetPass` :24 (honeypot): access-control, inconclusive.
- SpankChain_Payment.sol: seven access-control leads on writes to `Channels`/`virtualChannels` (:391, 466, 523, 581, 703, 724, 765) and the reentrancy lead in `deposit` :465. All are inconclusive, and most look like per-channel state that is guarded by signatures, not by caller checks.
- WalletLibrary: `kill` selfdestruct :224, `confirm` access-control and reentrancy :273, and `Wallet.fallback` unchecked delegatecall :430. All are inconclusive.
- ReentrancyExploit.sol `get_money` selfdestruct :36 (supports). This is the README's *attacker* contract.
- Rubixi: unchecked sends at :67, :78 (twice) and :96.

## What "supports" means here

- **The validators are the same analysis family as the generators** (`agentsmith-solidity-parser`). Their method is bounded execution of a modelled contract, which is not the specialists' structural rules, but the model comes from the same parser. A "supports" outcome is therefore **same-family corroboration, not independent validation**, and the dossier labels these leads `corroborated_same_family`, never "confirmed".
- **No Slither, no Foundry, no independent reproduction.** Nothing was compiled, deployed or run on a chain. No model or AI was called.
- **No human review** is recorded. All 35 hypotheses are `unreviewed`.

## Real-code failures found and fixed

1. **Legacy call syntax was reported as unresolved calls** (fixed in commit `analysis: legacy call syntax is not an unresolved call`, with a regression test in `apps/api/src/analysis/solidity/legacy-syntax.test.ts`). In the first run, the coverage listed 38 unmodelled constructs, and 33 of them were "call to unresolved function …". None of the 33 was a call. They were events emitted with the pre-0.4.21 call syntax (including events declared in a base contract, as in WalletLibrary), struct values built with call syntax (`Player(…)`, `Monarch(…)`, `Participant(…)`, `SeedComponents(…)`), and the old aliases `sha3` and `byte`. The root cause: the parser discarded event and struct declarations, so the trace could not tell them apart from unknown functions. The parser now records the declared event and struct names; the index resolves them through the linearisation and the file; and the trace treats them as what they are, still evaluating their arguments. A real unresolved call is still reported. The coverage is now partial for an honest reason only (inline assembly). All corpus totals are unchanged.

Nothing crashed. All 25 files (pragma `^0.4.x` and older syntax such as `throw`, `suicide`, `.call.value()()` and constructor-named functions, plus a directory name with a space) were parsed without a recorded problem.

## Limitations

- The commit is pinned, and acquisition and D2 used the production GitHubSource, but against a **local stand-in**: GitHub itself was not contacted.
- No dependency stage (not requested; the repository declares none), no Slither, no APEX (not eligible: APEX stays limited to its approved USX target).
- The rule set covers access control, reentrancy, unchecked calls, initializers, selfdestruct, delegatecall and tx.origin. It has no rules for randomness, DoS, forced ether, interface mismatches, shadowing or (here) overflow, so those examples were never in reach.
- Cross-contract typed calls (the DAO's `rewardAccount.payOut`) are not followed as reentrancy paths, and two of the three sends in KotET's `claimThrone` got no lead of their own (the cause was not investigated, to avoid tuning against the documented answers).
- Inline assembly (5 blocks) is not modelled.
- In remote mode, the analysis runs inside the API process (API-derived). The worker acquires; it does not analyse.
