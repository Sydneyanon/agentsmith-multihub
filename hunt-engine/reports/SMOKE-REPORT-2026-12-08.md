# hunt-engine v1: Ramses smoke report (8 Dec 2026, times Sydney UTC+11)

Target: code-423n4/2024-10-ramses-exchange @ 1ba89267 (past public contest). The contest findings/report were NOT read.
**Not blind:** the AI-step harness (examples/ramses-ai-harness) was written by me knowing the skipped-period issue exists.
Nothing committed or pushed. No paid services, no RPC keys, no live targets.

## Run command
```
cd /home/box/hunt-engine
./hunt run targets/2024-10-ramses-exchange --budget-minutes 40 --name smoke-generic            # deterministic generic harness
./hunt run targets/2024-10-ramses-exchange --budget-minutes 60 --harness ai \
      --harness-dir examples/ramses-ai-harness --name smoke-ai                                  # AI-step harness
./hunt resume <run_dir> --from-stage 4                                                          # regenerate report only
./hunt doctor                                                                                   # tool versions
```

## Installed versions
forge 1.10.1 · medusa 1.5.1 · echidna 2.4.0 · ityfuzz nightly 35b7f08 · halmos 0.3.3 · slither 0.11.6 · wake 5.0.0 · aderyn 0.6.8 · z3 4.12.6 · cvc5 · JDK 21 · Certora (local open-source build, offline, no key).

## Runs
| run | harness | start -> end (Sydney) | stage0 | stage1 | harness | stage2 | stage3 | stage4 |
|---|---|---|---|---|---|---|---|---|
| smoke-generic-20261208-080059 | generic (2 generic props) | 08:00:59 -> 08:45:22 (report regenerated 08:56:24) | 77.5 | 80.3 | 86.3 | 1602.2 | 815.1 | ~0 |
| smoke-ai-20261208-084642 | AI step, 3 props | 08:46:42 -> 09:40:30 (report regenerated 09:45:35) | 78.2 | 78.5 | 28.5 | 2102.4 | 771.8 | 44.8 |

The AI run's 60-min budget went over the ~45-min cap set later (53.8 min to first DONE).

## Skipped-period reward invariant (M-01 / SCOUT-5 "H-SKIP")
Property: `property_seconds_le_period` (promise R-TIME-LE-PERIOD): seconds credited to positions in one period <= period length.
Related: `property_owed_le_funded` (R-CLAIM-LE-FUND).

| run | tool | ran? | broke skipped-period? | evidence |
|---|---|---|---|---|
| generic | all | yes (echidna long failed) | no (harness has no per-period reward property) | generic report "Invariant breaks (0)" |
| AI | foundry-invariant short (792 s) | yes | no: break was rounding dust | Repro_03: excess 2.58e-18 s |
| AI | foundry-invariant long (1230 s) | yes | **YES, proven** | Repro_06: credited 1.9657x one week (+584,067 s); Repro_05 owed 1.9657x funded; replayed with forge -> FAIL as expected |
| AI | medusa short/long | **no**: crytic-compile failed (build-info race) | n/a | logs/stage2-medusa-*.log |
| AI | echidna short/long + verify | **no**: same crytic-compile failure | n/a | logs/stage2-echidna-*.log |
| AI | ityfuzz | no: panic "decode cheatcode failed: UnknownSelector VmCalls" | n/a | logs/stage2-ityfuzz.log |
| AI | halmos | no: "Unsupported cheat code: deployCode" in setUp | n/a | logs/stage3-halmos.log |
| AI | forge symbolic | timeout 521 s, 0 passed | n/a | logs/stage3-forge-symbolic.log |
| AI | certora | generic sanity only | n/a | logs/stage3-certora*.log |
| AI | forge mutation | killed rc 137 after 80.7 s | n/a | logs/stage3-mutation.log |
| side (copy of AI workspace, outside engine) | medusa (config asked to exclude callbacks; exclusion did not take) | yes | property_seconds_le_period + owed FAILED, but sequence still has uniswapV3SwapCallback -> untrusted | side-checks/medusa-side3-callbacks-excluded.log |

Long-phase H-SKIP sequence (Repro_06): hunt_warp(625531) -> pool_mint/swap -> hunt_warp(clamped to 30 days, idle weeks) -> pool_burn.
property_claimed_le_funded: Foundry reported a break but its repro passes -> LEAD only, not proven.

## Side-by-side vs SCOUT-5 (read-only: origin/claude/scout-2 eval/brief/SCOUT-5/{REPORT.md,result5.json,raw/FUZZ/notes/FUZZ-LOG.md}; no harnesses imported, repo untouched)
| tool | SCOUT-5 ran? | SCOUT-5 time | SCOUT-5 broke skipped-period? | ours ran? | ours time | ours broke skipped-period? |
|---|---|---|---|---|---|---|
| Foundry invariant | yes (Idle campaign) | not stated (depth 150 x 48) | **yes** (P8 seconds + claims, Idle) | yes | 792 s short + 1230 s long | **yes, long phase only, 1.97x** |
| Foundry directed test | yes (PeriodSkip.t.sol) | n/a | yes (directed, not unguided) | generated repro (stage4) | ~1 min | yes (replay of fuzzer sequence) |
| Medusa | yes | 300 s | **yes** (property_secondsBounded, 4-call seq) | engine: no (build-info race); side copy: yes | side ~2-7 min | side: FAILED, but harness let callback calls in -> untrusted |
| Echidna | no (unlinked external libraries) | n/a | n/a | generic run yes (predeploy-library workaround); AI run no (build-info race) | 374 s short | no (generic props) |
| Halmos | yes | 363 s | no (timeout on mulDiv) | no (deployCode unsupported) | 104 s | no |
| ItyFuzz | not used | - | - | no (VmCalls cheatcode panic) | 80 s | no |
| Static (Slither/Aderyn/Wake) | not used | - | - | yes | 4-37 s each | not a dynamic check |

## Failures and fixes (engine code; fixes apply to the NEXT runs, the finished runs used old code)
1. ItyFuzz "2 breaks" in generic run = **false positives**: all 250 libafl stats lines show `objectives: 0`, no vulnerability files; the parser matched forge compile-warning source lines printing `invariant_property_*`. Parser fixed (breaks only if objectives > 0); generic report regenerated -> 0 breaks. Also ItyFuzz only fuzzed ~20 s (151.7 s of 267 s went to compiling).
2. Medusa/Echidna crytic-compile: Foundry writes a partial incremental build-info (`source_edits` only) into out/build-info while running -> FileNotFoundError `<id>.output.json` / "foundry-pp/DeployHelper". Fixed: prepare_crytic_artifacts() drops such files; Foundry invariant builds into out-foundry-inv.
3. Echidna auto-link probe recorded "ok" when it never compiled -> now recorded as FAILED and the predeploy-library workaround is applied.
4. Foundry -vvv prints each failing invariant twice -> duplicate breaks/repros. Deduped in parser; stage2 summaries deduped and reports regenerated.
5. Promise tag mapping missed tags with a comment line between `/// promise` and the function. Fixed.
6. Harness bugs (examples/ramses-ai-harness): signed `between(tl, -2000, ...)` with untyped literal -> Panic 0x11 (fixed with int256(-2000)); pool_burn doesn't cap to position liquidity -> Position._updatePosition underflow (Medusa assertion failures; NOT fixed yet); properties had ~1 wei tolerance -> rounding-dust breaks. Added 0.1% tolerance; rechecked all 15 AI-run repros: dust ones pass, H-SKIP ones still fail.
7. Medusa/Echidna call every public function of the harness incl. Setup callbacks and hunt_assertAll (only Foundry restricts selectors). Not fixed; Medusa excludeFunctionSignatures didn't take in the side run.

## Known gaps
- Generic deterministic harness can't deploy complex systems (gauges/periods) -> no reward properties without the AI step.
- Echidna 2.4 auto-link fails on Ramses external libraries (workaround exists).
- ItyFuzz / Halmos unusable with this AI harness (cheatcodes).
- Mutation: invalid mutants / killed; no score.
- Certora: generic sanity only.
- Budget overrun (stage2) in both runs.
- Side effect: earlier `solc-select use 0.8.26` changed the box's global solc default.

## Paths
- Engine: /home/box/hunt-engine (PROGRESS.md has step notes)
- Generic run: /home/box/hunt-engine/runs/smoke-generic-20261208-080059/{report.md,results.json}
- AI run: /home/box/hunt-engine/runs/smoke-ai-20261208-084642/{report.md,results.json}, repros in workspace/test/recon/Repro_*.sol
- Side checks: /home/box/hunt-engine/side-checks/
