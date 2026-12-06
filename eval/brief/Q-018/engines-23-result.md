# Q-018: five engines on the 23 newly readable recovered contracts (result)

**Development measurement only.** Descriptive counts on 23 files; not a rate, not sealed evidence, no pass/fail claim. Plan:
`engines-23-plan.md` (committed and pushed before the run, 94ece55). Hit rule as stated there: `apps/api/src/library/classes.ts`
`ENGINE_CLASSES` / `outcomeOf`; only Structural and Slither claim classes.

## Run

- 2026-12-06, started 00:35 UTC, about 9 minutes, offline. Worktree at 94ece55, branch `claude/q018-solc`.
- `AGENTSMITH_TOOLS_ROOT=/root/.cache/agentsmith-tools/image-q018`; `scripts/tools-image.sh verify` before and after: verified against
  lock `f0bb47807d03…` both times.
- `npx tsx eval/brief/Q-018/engines-23-raw/run5-q018.mts <worktree> <23-file index> engines-23-raw/run5-23.json` (the run5 path; the
  copy differs only in reading the image root from `AGENTSMITH_TOOLS_ROOT`). No engine code changed. Empty stderr.
- Raw: `engines-23-raw/run5-23.json` (sha256 `22e66a47093b…`), `engines-23-raw/run5-23-log.txt` (the console log; `*.log` is git-ignored, so it is kept as .txt; `a29fe9e97c96…`). Scored: `engines-23-result.json`.
- Sealed check before the run: 0 of 23 matched a held-out manifest hash; 0 dropped.

## Headline

- **Caught (documented class flagged): 1 of the 16 classed files** (etherfiatomicqueue, access-control: Structural and Slither).
  7 files are `unclassified` and are left out of the hit count.
- As the plan stated before the run, only 1 of the 16 classed files has a class any engine claims. The other 15 are business-logic (4),
  price-manipulation (6), arithmetic (3), signature-replay (2), token-accounting (1): no engine claims those classes, so 0 of them could
  be caught under this rule. The count says more about class coverage than about the engines.
- **Flagged anything: 23 of 23** (Slither on all 23).
- **New catch for the hack entry: none.** The only catch (etherfiatomicqueue) was already caught by Structural on the same file in the
  earlier run. Slither's access-control flag on it is new for Slither (it did not compile the file before), not new for the entry.

## Per engine (23 files; 16 classed)

| Engine | Ran | Did not run (reason: count) | Caught documented class | Flagged anything |
|---|---|---|---|---|
| Structural | 23 | – | 1 (of 16 classed) | 15 (raised a class) |
| Slither | 23 | – | 1 (of 16 classed) | 23 (any detection; all 23 also raised a class) |
| Weirdness | 23 | – | 0 (claims no class) | 14 (at least one question) |
| APEX | 16 | abstained at deployment: 5; abstained at deployment, no entry points: 2 | 0 (claims no class) | 0 (0 violations on all 16) |
| Foundry | 0 | abstained, unsupported_by_model: 11; not applicable (no lead a frozen template covers): 10; abstained, input_invalid: 1; abstained, input_invalid + unsupported_by_model: 1 | 0 | 0 (no support) |

Compared with the earlier run of these same 23 files: Structural, Weirdness and APEX gave identical results (0 differences). The change
is Slither (compile_failed on all 23 before, ran on all 23 now, each on one solc, the one the coverage run chose) and Foundry, whose
abstention reason moved from `old_solidity_not_compiled` (10 files) to `unsupported_by_model` or `input_invalid`: it now compiles
but its model does not support the code. Foundry lead counts rose because Slither now supplies leads; most leads have no template
(reentrancy, divide-before-multiply, strict-equality and others).

The four frozen Stage 5 candidates, run on the same path for parity and not scored: 0 supports (weakens 26, inconclusive 22,
abstained 44).

## Per file

St = Structural, Sl = Slither, W = Weirdness, F = Foundry. Slither column: classes raised (detections, solc). Last column: number of
earlier-run files of the same entry (including this file), and which engines caught the documented class on any of them.

| # | entry, target | class | caught by | flagged by | Structural raised | Slither raised | W questions | APEX | Foundry | earlier run, same entry |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | 20210502-spartan `56-0x3de669c4f1f…` | business-logic | **none** | St, Sl, W | access-control+reentrancy+unchecked-call | access-control+locked-ether+missing-zero-check+reentrancy+unchecked-call (69, solc 0.6.8) | 16 | ran, 0 viol. | abstained:unsupported_by_model | 1: none |
| 2 | 20210915-nimbus-platform `1-0xc0a6b8c534fa…` | business-logic | **none** | St, Sl, W | access-control+reentrancy | missing-zero-check+reentrancy+strict-equality+weak-randomness (29, solc 0.8.0) | 5 | abstained (abstained_at_deployment) | abstained:unsupported_by_model | 1: none |
| 3 | 20211123-ploutoz `56-0x844fa82f1e5…` | unclassified | **n/a (unclassed)** | St, Sl, W | reentrancy | strict-equality (30, solc 0.6.6) | 4 | abstained (abstained_at_deployment) | not_applicable | 1: n/a |
| 4 | 20221027-team-finance `1-0x48d118c9185e…` | unclassified | **n/a (unclassed)** | St, Sl, W | reentrancy+unchecked-call | access-control+reentrancy (87, solc 0.6.2) | 29 | ran, 0 viol. | abstained:unsupported_by_model | 1: n/a |
| 5 | 20230512-lw `56-0x7b8c378df86…` | price-manipulation | **none** | St, Sl, W | access-control+reentrancy | divide-before-multiply+locked-ether+missing-zero-check+reentrancy+strict-equality+unchecked-call+uninitialized-state (98, solc 0.8.6) | 1 | abstained (abstained_at_deployment,no_entry_points) | abstained:unsupported_by_model | 1: none |
| 6 | 20230513-bitpaidio `56-0x9d6d817ea5d…` | business-logic | **none** | Sl | – | reentrancy+strict-equality+unchecked-call (41, solc 0.8.14) | 0 | ran, 0 viol. | abstained:unsupported_by_model | 1: none |
| 7 | 20230721-sut `56-0xf075c5c7ba5…` | business-logic | **none** | St, Sl, W | reentrancy | divide-before-multiply+reentrancy (22, solc 0.8.14) | 2 | ran, 0 viol. | not_applicable | 1: none |
| 8 | 20230723-mintofinance `56-0x0d116ed4083…` | signature-replay | **none** | Sl, W | – | divide-before-multiply+reentrancy (50, solc 0.8.16) | 1 | ran, 0 viol. | not_applicable | 3: none |
| 9 | 20230723-mintofinance `56-0x6afe59db0cb…` | signature-replay | **none** | Sl, W | – | divide-before-multiply+reentrancy (46, solc 0.8.16) | 1 | ran, 0 viol. | not_applicable | 3: none |
| 10 | 20231013-wiselending `1-0x84524baa1951…` | arithmetic | **none** | St, Sl, W | access-control+reentrancy | divide-before-multiply+missing-zero-check+reentrancy+strict-equality+uninitialized-state (271, solc 0.8.21) | 32 | ran, 0 viol. | abstained:unsupported_by_model | 1: none |
| 11 | 20231217-bob `56-0x10ed43c7187…` | price-manipulation | **none** | St, Sl | access-control | missing-zero-check+unchecked-call (31, solc 0.6.6) | 0 | ran, 0 viol. | abstained:unsupported_by_model | 1: none |
| 12 | 20240223-compounduni `1-0x50ce56a32396…` | price-manipulation | **none** | St, Sl | reentrancy | divide-before-multiply+uninitialized-state (45, solc 0.8.7) | 0 | ran, 0 viol. | not_applicable | 1: none |
| 13 | 20240305-woofi `42161-0xeff23b4b…` | price-manipulation | **none** | Sl, W | – | divide-before-multiply+missing-zero-check+reentrancy (41, solc 0.8.14) | 7 | ran, 0 viol. | not_applicable | 1: none |
| 14 | 20240309-unizenio `1-0x97b8210dfe6e…` | unclassified | **n/a (unclassed)** | St, Sl, W | access-control+reentrancy+unchecked-call | access-control+divide-before-multiply+missing-zero-check+reentrancy+unchecked-call+uninitialized-state (104, solc 0.8.12) | 1 | ran, 0 viol. | abstained:unsupported_by_model | 2: n/a |
| 15 | 20240813-vow `1-0x1bbf25e71ec4…` | unclassified | **n/a (unclassed)** | St, Sl | access-control+reentrancy | reentrancy (125, solc 0.6.7) | 0 | ran, 0 viol. | abstained:input_invalid | 1: n/a |
| 16 | 20250705-activepoolscrvusd `1-0xd7954a8c7fa7…` | unclassified | **n/a (unclassed)** | Sl, W | – | divide-before-multiply+missing-zero-check+reentrancy+uninitialized-state (219, solc 0.8.24) | 4 | abstained (abstained_at_deployment,no_entry_points) | not_applicable | 1: n/a |
| 17 | 20260625-oceanbpoolsidestaking `137-0xbb3051df2d…` | token-accounting | **none** | Sl, W | – | reentrancy (49, solc 0.8.12) | 7 | ran, 0 viol. | not_applicable | 1: none |
| 18 | 20260627-cookfinanceissuance `56-0x7db3cbaf736…` | price-manipulation | **none** | St, Sl | initializer+reentrancy | access-control+strict-equality+uninitialized-state (185, solc 0.6.10) | 0 | abstained (abstained_at_deployment) | abstained:unsupported_by_model | 2: none |
| 19 | 20260831-balancerv1bpool `1-0x2257aaac34bc…` | arithmetic | **none** | Sl, W | – | missing-zero-check+reentrancy (21, solc 0.5.12) | 6 | ran, 0 viol. | not_applicable | 1: none |
| 20 | 20260909-etherfiatomicqueue `1-0xd45884b592e3…` | access-control | **St, Sl** | St, Sl | access-control | access-control+reentrancy+uninitialized-state (26, solc 0.8.21) | 0 | ran, 0 viol. | abstained:input_invalid,unsupported_by_model | 1: St |
| 21 | 20260930-mus `1-0x9bdf81e6066d…` | unclassified | **n/a (unclassed)** | Sl | – | access-control+reentrancy+strict-equality+uninitialized-state (105, solc 0.6.4) | 0 | abstained (abstained_at_deployment) | abstained:unsupported_by_model | 1: n/a |
| 22 | 20261006-setprotocol `1-0xb647a1d7633c…` | arithmetic | **none** | St, Sl | reentrancy | divide-before-multiply+missing-zero-check+reentrancy (123, solc 0.5.7) | 0 | ran, 0 viol. | not_applicable | 1: none |
| 23 | 20261124-biswappoolv3 `56-0xc83f96f87f5…` | unclassified | **n/a (unclassed)** | St, Sl | access-control | delegatecall+divide-before-multiply+missing-zero-check+reentrancy+strict-equality+uninitialized-state (186, solc 0.8.16) | 0 | abstained (abstained_at_deployment) | abstained:unsupported_by_model | 1: n/a |

## Noise (flags on classes other than the documented one)

- Slither raised reentrancy on 19 of 23 files and Structural on 12; no file here is documented as reentrancy. Structural raised
  access-control on 9 files and Slither on 6; only one file is documented as access-control. On the classed files these are flags on
  unrelated classes, i.e. noise under this rule; on the unclassed files they cannot be judged.
- Slither's unmapped detectors fired widely: missing-zero-check 11, divide-before-multiply 11, uninitialized-state 9, strict-equality 8.
  divide-before-multiply is near the arithmetic class (3 arithmetic files: wiselending and setprotocol have it, balancerv1bpool does not),
  but the Library mapping does not count it, and a precision warning is not the documented root cause, so it is not counted.
- Slither weak-randomness on nimbus-platform (business-logic) and delegatecall on biswappoolv3 (unclassified) are single, unrelated flags.
- Weirdness asks questions on 14 files; it claims no class, so a question is neither a hit nor a miss.
- The classes come from a keyword rule on incident titles (T3, unchecked). A flag that misses the documented class may still touch the
  real root cause, and a hit (etherfiatomicqueue) is not a confirmed location match: this table checks class only, not line or function.

## Not done

- No line- or function-level location check against the exploit, no manual review of any flag.
- No re-classification of the 7 unclassified entries; no change to the class mapping.
- No rate, no comparison against sealed or held-out sets, nothing graded.
