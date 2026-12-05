# N-13 fixed controls by mutation, and false-alarm rates (re-issued after Grok's review)

The first issue (generator 40af6d1) is kept unchanged in `v1/`. Grok found three generator defects; they are fixed in
7329212 (`scripts/calibration/mutate.ts`):

- RE-GUARD puts `nonReentrant` first, right after the parameter list. v1 appended it after the other modifiers, and 9 mutants
  read `publicnonReentrant`, which does not compile.
- AC-GUARD makes every state-changing public function of each contract that holds a labelled line deployer-only. This now
  covers `UpdateBonusCodeAt`. The deployer variable is declared per contract.
- UC-REQUIRE checks a named result with `require(name)`, which covers 0x663e line 1496.
- New check `fixVerified` (per control, independent of any engine; fields `fix_verified`, `fix_problems`). v1 fails it on
  30 RE-GUARD and 1 UC-REQUIRE. This set passes 139/139. 50 mutants differ from v1.

Controls (`controls.json`, schema `/2`): 139 in all. UC-REQUIRE 52, RE-GUARD 31, RE-TRANSFER 24, AC-GUARD 18, AR-CHECK 14.

Commands:

    npx tsx scripts/calibration/mutate.ts ...                      (controls; see v1/README for the invocation)
    npx tsx scripts/calibration/run.ts --entries <mut>/entries.json --store <mut> --out <run-n> --cache <empty dir n>   (n = 1, 2)
    npx tsx scripts/calibration/false-alarms.ts <run-1>/cells.json <mut>/entries.json --out rates.json

- Determinism: two runs, each with its own empty cache (`run-1.log`, `run-2.log`; 0 hits, 1390 misses each), produced
  byte-identical `cells.json` (sha256 in `cells-sha256.txt`).
- The run logs record HEAD 4df91b6. The mutants came from the working tree that was committed as 7329212. That commit
  changes only `mutate.ts` and its test, and the runner and engines are the same in both commits.

| Engine | v1 (mutation) | Re-issued (mutation) |
|---|---|---|
| Structural (claimed class) | 7/139 = 5.0% | 4/139 = 2.9% |
| Slither (claimed class) | 46/119 = 38.7% | 56/129 = 43.4% |
| Weirdness (any flag) | 40/139 = 28.8% | 39/139 = 28.1% |
| APEX (any flag) | 7/135 = 5.2% | 6/135 = 4.4% |
| Foundry (template supports) | 1/17 | 1/17 |

The synthetic pairs (n=10) are unchanged; see `rates.log`.

By mutation kind (`by-kind.log`). Each cell shows: vulnerable detected | fixed false alarms / analysed | fix noticed / vulnerable detected

| Kind | Structural | Slither |
|---|---|---|
| UC-REQUIRE | 52 \| 0/52 \| 52/52 | 50 \| 3/47 \| 44/50 |
| RE-GUARD | 24 \| 0/31 \| 24/24 | 28 \| 27/28 \| 1/28 |
| RE-TRANSFER | 17 \| 0/24 \| 17/17 | 24 \| 24/24 \| 0/24 |
| AC-GUARD | 15 \| 4/18 \| 11/15 | 6 \| 2/17 \| 4/6 |
| AR-CHECK | 0 \| 0/14 | 0 \| 0/13 |

## Reading
- Slither's rate rose because 10 more RE-GUARD mutants now compile, and Slither does not notice a guard (`reentrancy-eth`;
  27/28). RE-TRANSFER is still 24/24 (`reentrancy-unlimited-gas` mapped to reentrancy). Both are the Phase 3 items Grok
  named. Nothing was tuned here.
- APEX any-flag: 6/135 = 4.4%, by class: access-control 1/17, arithmetic 2/13, reentrancy 3/55, unchecked-call 0/50.
  Per Grok's decision, 7/135 on v1 was a FAIL. The figure on the corrected controls is reported here and not re-labelled:
  Grok decides whether a 4.4% on a corrected set changes the verdict.
- Caveats from v1 still hold: a mutant fixes only the labelled function, so cross-function reentrancy can survive it.
  Mutants are controls, never evidence on real code.
- Status: graded on dev. Not "improved".
