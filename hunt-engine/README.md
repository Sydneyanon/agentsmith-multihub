# hunt-engine v1

One command, staged smart-contract bug-hunting funnel for PAST/PUBLIC contest code (Code4rena / Sherlock style).
Offline and free: no RPC keys, no mainnet, no paid APIs, no LLM calls. AI steps are pluggable task files.

```
./hunt doctor                                   # tool versions + box resources
./hunt run <target-repo> [--protocol-type amm,rewards] [--budget-minutes 120] \
           [--harness auto|generic|ai] [--harness-dir DIR] [--library /home/box/hunt-library]
./hunt resume <run-dir> --from-stage 2 [--harness ai --harness-dir DIR] [--budget-minutes N]
./hunt run <target> ... --new-stages all [--disable-stage order_swap] [--new-stage-share 0.3]   # v1.1 detection stages
./hunt stage <fork_diff|time_adversary|order_swap|shadow_ledger|untested_money> <run-dir> [--seconds N]   # one stage alone
./hunt autopsy <run-dir> examples/ramses-key-findings/key-findings.json   # miss_autopsy -> hunt-library/detectors.jsonl
```

## Rebuild on a fresh box
```
git clone ... && cd hunt-engine
./install/install-all.sh            # foundry 1.10.1, medusa 1.5.1, echidna 2.4.0, ityfuzz nightly-35b7f08, slither, crytic-compile,
                                    # solc-select, halmos 0.3.3, wake 5.0.0, aderyn 0.6.8, vendored MIT sources, fork_diff upstreams
./install/install-all.sh --with-certora   # + local open-source Certora Prover build (~2 GB)
./hunt doctor
```
Not in git (rebuilt by the script): `tools-bin/`, `opt/`, `vendor/`, `runs/`, `hunt-library/upstreams/*/`.

Run folder: `runs/<name>-<timestamp>/` with `run.json` (config, timings, tool status), `logs/`, `workspace/`
(copy of target + harness; original repo is never modified), `stage0..stage4/`, `ai-tasks/`, `repro/`,
`report.md`, `results.json`.

## Stages
| stage | what | tools |
|---|---|---|
| 0 setup | copy target, detect Foundry/Hardhat, npm/submodules, build with auto-repair (remapping fix from unresolved imports, solc from hardhat config, skip files whose pragma can't compile + their importers), vendored Chimera + forge-std | forge |
| 1 cheap & wide | Slither + Aderyn + Wake detectors; money map (Slither IR data-dependency of every value transfer -> `stage1/money-map.md`) + Wake control-flow graphs of money functions (`stage1/money-cfg/*.dot`) = Wake Arena method; known-issue filter (4naly3er/bot report + README known issues -> KNOWN); protocol-type detection; promise selection from hunt-library | slither, aderyn, wake |
| 2 fuzz | Chimera-style shared harness (`test/recon/Setup/Properties/TargetFunctions`) -> runners for Foundry invariant (`CryticToFoundry`), Medusa + Echidna (`CryticTester`), ItyFuzz (Foundry invariant mode). Short wide runs then longer runs. Echidna library auto-link is probed; if it fails, libraries are predeployed (`deployContracts`) and linked via a separate foundry profile | forge, medusa, echidna, ityfuzz |
| 3 prove | `HuntSymbolic` = one check per single money-function wrapper from post-setup state: `forge test --symbolic` and Halmos; Echidna `--test-mode verification` (`HuntVerify`); Certora Prover (local open-source build; AI specs in `ai-tasks/certora/` else generic sanity rule on top-3 money contracts); Foundry mutation testing on top money files to score the harness | forge, halmos, echidna, certora |
| 4 rank & report | every fuzz counterexample -> Foundry repro test (`repro/Repro_*.sol`, re-run: Failure = reproduced); merge + dedupe by root cause (property / detector+location); KNOWN marking; rank by proof x money impact x rarity | forge |

## v1.1 detection stages (engine/new_stages/, each runnable alone; on/off per stage for A/B)
| stage | idea | how | output |
|---|---|---|---|
| shadow_ledger | real system vs a minimal "who is owed what" reference model | AI writes `<harness-dir>/shadow/*.sol` (`HuntShadowLedger is TargetFunctions`, `shadow_*` actions + `property_shadow_*`) from docs/README/natspec only; engine generates `HuntShadowRunner` (Foundry invariant) + `CryticShadowTester` (Medusa) | mismatches -> leads |
| order_swap | same start state + same multiset of accounting actions, two orders -> per-user value must match | generated Foundry fuzz test with snapshot/revert; price-moving actions stay in the shared prefix; orders with different success sets are skipped | value-differs leads |
| fork_diff | the fork's changed money lines | upstream detection by identifier-Jaccard + file stem against `hunt-library/upstreams/registry.json` (pinned public clones); function-level diff; ranks changed math lines on money functions; **partial-port check**: an identifier whose arithmetic role changed vs upstream in one function but not in a sibling | ranked lines + partial-port leads |
| untested_money | money logic no property notices | money-function-only mutants (arith/compare/accounting ops), via-ir builds in <=2 isolated workspace copies, harness invariant suite as killer (baseline failures ignored); `forge --mutate` itself is not used for the A/B because it generated 839 mutants for one file and was OOM-killed | survivors overlaid on the money map |
| time_adversary | generic clock attacks for anything with periods/epochs | periods auto-detected from source (`N weeks/days`, `WEEK/EPOCH/PERIOD=`); generated fuzz tests: skip 1..12 periods, boundary -1s/0/+1s, twice in one block, long gap, different start offsets; every harness `property_*` asserted after each phase | phase-tagged breaks |
| miss_autopsy | learn from misses | `./hunt autopsy` checks which cheap signal (money map, static, fork_diff, untested_money, time_adversary, order_swap, shadow_ledger, fuzz) touched the missed finding; writes `new-stages/miss_autopsy/autopsy-<id>.md` and appends a candidate to `hunt-library/detectors.jsonl` | autopsy.md + detector |

Leads from these stages join the stage-4 ranking (`results.json` `findings[kind=new-stage]`, `new_stages.summary`) with money-map
and promise tags, and get their own `report.md` section. With `--new-stages` the total budget is unchanged: a share
(default 30%) is reserved for them and stages 2-3 run against an earlier deadline (fair A/B at equal wall-clock).

## Deterministic vs AI path
* `--harness generic` (or no AI files): engine auto-deploys in-scope contracts with elementary constructor args, wraps every
  state-changing elementary-arg function, and binds only the auto promises (no-free-profit, ERC20 supply, panics). Always runs all tools.
* AI path: an agent fills `ai-tasks/01-hunt.md` .. `06-should-submit.md`. Step 02 writes Setup/Properties/TargetFunctions into
  `ai-tasks/harness/`; then `./hunt resume <run> --from-stage 2`. Prompts borrow phases from Plamen, chain-shield ai-agent-audit,
  mdpsec bug-bounty-hunting-prompts and should-i-submit (all MIT; cited in each prompt).

## Promise library interface
Reads `/home/box/hunt-library/promises.json` if present (`by_protocol_type` schema, or a list, or `{promises:[...]}`),
plus `checklist.md`. Falls back to `templates/promises_generic.json`. Library types are mapped to engine types
(amm, rewards, lending, vault, staking, bridge, governance, perps, stablecoin, nft); rarer / higher rank_score first.

## Installed tools (see install-logs/)
forge 1.10.1 (foundryup), medusa 1.5.1 + echidna 2.4.0 + ityfuzz nightly 35b7f08 (tools-bin/), slither 0.11.x, halmos 0.3.3,
crytic-compile, solc-select, eth-wake 5.0.0 (uv tools), aderyn 0.6.8 (cargo from git tag; crates.io copy is yanked; needs RUSTC_BOOTSTRAP=1),
Certora Prover built locally from GitHub source (opt/, JDK 21 + cvc5 + z3; `install/certora.sh`). z3/yices from halmos env.

## Licenses
* Engine code: written for TSK (no third-party code copied except below).
* Vendored: Recon-Fuzz/chimera (MIT), foundry-rs/forge-std (MIT/Apache-2.0), plamentsv/plamen (MIT), chain-shield/ai-agent-audit (MIT),
  mdpsec/bug-bounty-hunting-prompts (MIT), mdpsec/should-i-submit (MIT) - in `vendor/` with their LICENSE files; prompts reference / adapt them with citation.
* Tools used as external binaries: Slither, Echidna, Medusa, crytic-compile (AGPL-3.0), Halmos (AGPL-3.0), Foundry (MIT/Apache-2.0),
  Aderyn (GPL-3.0), Wake (ISC), ItyFuzz (MIT), Certora Prover (GPL-3.0). Running them locally is fine; redistributing modified copies would carry their licenses.
* Wake Arena (Ackee's AI product) is not used (closed/paid); only its published method (graph money paths before hunting) is reimplemented.

## v1.5 (8 Dec 2026)

- Off by default, still runnable: `--enable-tool ityfuzz`, `--enable-tool order_swap`, `--enable-tool forge-symbolic`
  (repeatable, or `--enable-tool all`). Zero finds and zero confirmations in three blind contests.
- AI review step before the harness: `ai-tasks/01b-review.md`. Reviewers write `ai-tasks/review/<letter>/claims.json`
  and forge tests; `hunt resume --from-stage 2` replays the tests and checks that the harness binds each proven claim
  (`/// claim <id>`).
