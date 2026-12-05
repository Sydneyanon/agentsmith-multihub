# N-13: fixed controls built by mutation, and their false-alarm rates (final issue: 132 controls)

Earlier issues are kept unchanged:

| Folder | Generator | Controls |
|---|---|---|
| `v1/` | 40af6d1 | 139 |
| `v2/` | 7329212 | 139; Grok's first review |

This issue uses generator 67401db (`scripts/calibration/mutate.ts`, schema `agentsmith-mutation-controls/3`), which adds two checks from Grok's second review:

- **Compile check.** Every control's original file and its fixed file must both compile with a pinned solc that satisfies the file's pragma. A control without such a solc is not included.
  - Pinned solc versions: 0.4.11, 0.4.15, 0.4.26, 0.8.28, 0.8.30 and 0.8.33, from the tools image.
- **No-op calls.** UC-REQUIRE never wraps a low-level call that is never invoked, for example `_addr.call.value(_wei);`. `fixVerified` reports such a line as a problem.

## Controls (`controls.json`)

There are 139 candidates. 132 are included and 7 are excluded, each for its own reason.

Included by kind: UC-REQUIRE 48, RE-GUARD 30, RE-TRANSFER 24, AC-GUARD 17, AR-CHECK 13.

### Every excluded control and why

| Control | Kind | Reason |
|---|---|---|
| mut-ac-guard-access-control-parity-wallet-bug-1 | AC-GUARD | no pinned solc satisfies `0.4.9` |
| mut-ar-check-arithmetic-overflow-simple-add | AR-CHECK | no pinned solc satisfies `0.4.25` |
| mut-re-guard-reentrancy-reentrancy-insecure | RE-GUARD | no pinned solc satisfies `^0.5.0` |
| mut-uc-require-unchecked-low-level-calls-unchecked-return-value | UC-REQUIRE | no pinned solc satisfies `0.4.25` |
| mut-uc-require-unchecked-low-level-calls-0x39cfd754… | UC-REQUIRE | line 97 is a no-op low-level call; no mechanical fix exists |
| mut-uc-require-unchecked-low-level-calls-0x3a0e9acd… | UC-REQUIRE | line 97 is a no-op low-level call; no mechanical fix exists |
| mut-uc-require-unchecked-low-level-calls-0x8fd1e427… | UC-REQUIRE | line 97 is a no-op low-level call; no mechanical fix exists |

The `skipped` list in `controls.json` also has 8 source entries where the mutation has no matching statement, so no control was generated for them:

- AR-CHECK: sb-arithmetic-bectoken.
- RE-TRANSFER: modifier-reentrancy, reentrancy-bonus, reentrancy-cross-function, reentrancy-dao, reentrancy-insecure, simple-dao, spank-chain-payment.

## Commands

```
npx tsx scripts/calibration/mutate.ts library/records/entries.json /root/.cache/agentsmith-library eval/brief/N-11/labels.json <mut3>
```

Run it twice (n = 1, 2), each time with its own empty cache:

```
npx tsx scripts/calibration/run.ts --entries <mut3>/entries.json --store <mut3> --out <run-n> --cache <empty dir n>
```

Then:

```
npx tsx scripts/calibration/false-alarms.ts <run-1>/cells.json <mut3>/entries.json --out rates.json
python3 -I by_kind.py <run-1>/cells.json <mut3>/controls.json
```

- The run logs record HEAD 67401db. The script files the logs show as untracked are the Q-004 and scoreboard files, which were committed later in 6d86171 and are not used by the runner.
- `by_kind.py` reproduces `v2/by-kind.log` byte for byte from the v2 run. It was checked before being used here.

## Determinism

There were two runs, each with its own empty cache:

| Run | Log | Cache hits | Cache misses | Time |
|---|---|---|---|---|
| 1 | `run-1.log` | 0 | 1320 | 1042 s |
| 2 | `run-2.log` | 0 | 1320 | 891 s |

The two runs produced byte-identical `cells.json`: sha256 380bc66c6394517c8d39d889a8cedbd2a712d0cb5ea47037031d525da70c4179 (`cells-sha256.txt`).

## Rates (`rates.log`, `rates.json`): fixed versions flagged

| Engine | Definition | v2 (139) | This issue (132) |
|---|---|---|---|
| Structural | claimed class | 4/139 = 2.9% | 3/132 = 2.3% |
| Slither | claimed class | 56/129 = 43.4% | 56/129 = 43.4% |
| Weirdness | any flag | 39/139 = 28.1% | 35/132 = 26.5% |
| APEX | any flag | 6/135 = 4.4% | **6/128 = 4.7%** |
| Foundry | template supports | 1/17 | 1/17 |

### Cells that did not run

No engine hit its time cap. Every cell that did not run is one of these, with counts given as vulnerable + fixed:

- **APEX:** abstained_at_deployment 4+4.
- **Slither:** compile_failed 3+3.
- **Foundry:**
  - not_applicable 62+60;
  - unsupported_by_model 52+54;
  - input_invalid 1+1.

### APEX false alarms

The 6 APEX false alarms by class:

- access-control 1: multiowned-vulnerable.
- arithmetic 2: integer-overflow-mul, overflow-single-tx.
- reentrancy 3:
  - RE-GUARD reentrance;
  - RE-GUARD simple-dao;
  - RE-TRANSFER reentrance.
- unchecked-call 0.

## By mutation kind (`by-kind.log`)

Each cell reads: vulnerable detected | fixed false alarms / fixed analysed | fix noticed / vulnerable detected.

| Kind | Structural | Slither |
|---|---|---|
| UC-REQUIRE | 48 \| 0/48 \| 48/48 | 47 \| 3/47 \| 44/47 |
| RE-GUARD | 23 \| 0/30 \| 23/23 | 28 \| 27/28 \| 1/28 |
| RE-TRANSFER | 17 \| 0/24 \| 17/17 | 24 \| 24/24 \| 0/24 |
| AC-GUARD | 14 \| 3/17 \| 11/14 | 6 \| 2/17 \| 4/6 |
| AR-CHECK | 0 \| 0/13 | 0 \| 0/13 |

## Reading

- **APEX:** 6/128 = 4.7%, which is under 5%. Grok's verdict rule (#5) is that under 5% on the 132 controls passes when the two runs match, and the two runs are byte-identical. Grok gives the verdict.
- **Slither:** unchanged at 43.4%. It does not notice a reentrancy guard (`reentrancy-eth`, 27/28) or a transfer-based fix (`reentrancy-unlimited-gas` mapped to reentrancy, 24/24). These are the Phase 3 items Grok named. Nothing was tuned here.
- **Mutants are controls, never evidence on real code.** A mutant fixes only the labelled function, so cross-function reentrancy can survive it.
- **Status:** graded on dev. Not "improved".
