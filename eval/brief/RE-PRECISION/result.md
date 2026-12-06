# RE-PRECISION result: candidate `re-precision/1` **FAILS** the frozen rule

**Development data only.** Pre-registration: `prereg.md` (commit 3111533, pushed before any candidate number). The frozen files'
sha256 match `prereg.json`; the scorer and candidate were not changed after the run. Under the frozen rule, a FAIL means nothing goes
to the lead's sealed check. This failure is kept.

## Run

- 2026-12-06, 01:37:40 to 01:53:52 UTC: 4 parallel shards of `scripts/re-precision/collect.mts` over `universe.json` (623 files),
  offline, from worktree commit 3111533.
- `AGENTSMITH_TOOLS_ROOT=/root/.cache/agentsmith-tools/image-q018`. `scripts/tools-image.sh verify` was verified against lock
  `f0bb47807d03…` both before and after the run.
- Every stderr was empty, and the candidate raised 0 errors.
- Engine coverage:
  - Structural ran on all 623 files.
  - Slither ran on 556. It abstained on the rest: compile_failed 66, output_invalid 1.
- Sealed exclusion: 0 of 623 files matched a held-out manifest hash (0 dropped).
- Scoring: `npx tsx scripts/re-precision/score.ts eval/brief/RE-PRECISION/universe.json eval/brief/RE-PRECISION/raw/engines-raw.json eval/brief/RE-PRECISION/diagnosis-ids.json eval/brief/RE-PRECISION`.
- Raw files:
  - `raw/engines-raw.json.gz`: incumbent Structural findings and Slither detections, one record per file. It is stored gzipped;
    the uncompressed sha256 `6c7218de32dd…` equals `inputs.raw_sha256` in `result.json`. Run `gunzip -k` before re-scoring;
  - `raw/collect-log.txt`;
  - `raw/per-file.json`: incumbent and candidate flags per file and engine, with every kept or dropped item and the rule that
    dropped it.
- Scored output: `result.json`.

## Verdict by the frozen rule

| Part | G: zero lost catches | R: removal ≥ required | M: McNemar (Holm) | N1: beats random drop | N2: beats incumbent | Part |
|---|---|---|---|---|---|---|
| Structural | **no (4 lost)** | yes (69 ≥ 32) | yes (p_holm 3.4e-21) | yes (p 6.1e-8) | **no** (catches fell) | **FAIL** |
| Slither | **no (5 lost)** | yes (132 ≥ 62) | yes (p_holm 7.3e-40) | yes (p 1.5e-8) | **no** (catches fell) | **FAIL** |

The candidate passes only if both parts pass, so the overall verdict is **FAIL**.

## Counts (files; each engine counts only the files it analysed)

| | Structural, incumbent | Structural, candidate | Slither, incumbent | Slither, candidate |
|---|---|---|---|---|
| Catches (positives flagged) | 42 / 60 | 38 / 60 | 47 / 52 | 42 / 52 |
| False alarms, non-reentrancy library files | 125 / 402 | 56 / 402 | 196 / 363 | 115 / 363 |
| False alarms, N-13 fixed reentrancy twins | 0 / 54 | 0 / 54 | 51 / 52 | 0 / 52 |
| False alarms, combined | 125 | 56 (−55%) | 247 | 115 (−53%) |
| Precision | 0.251 | 0.404 | 0.160 | 0.268 |
| Flags on unscored files (not judged) | 39 / 107 | 15 / 107 | 59 / 89 | 36 / 89 |

**Against the nulls:**
- **Incumbent:** precision rose for both engines. The candidate still fails N2, because catches fell (G and N2 both need zero
  losses).
- **Random drop of the same number of flags:**
  - Structural: 73 flags removed, expected lost catches 18.4; the candidate lost 4. Exact P(lost ≤ 4) = 6.1e-8; the simulation
    (10,000 draws, seed 20261206) never reached 4 or fewer.
  - Slither: 137 flags removed, expected lost catches 21.9; the candidate lost 5. Exact P(lost ≤ 5) = 1.5e-8.
- So the filter is much better targeted than chance, but it is not loss-free.

## The 9 lost catches (all on recovered contracts; none on SmartBugs or N-13)

| Engine | File (entry / target) | Dropped by |
|---|---|---|
| Structural | 20221229-jay `1-0xf2919d1d…` | T2 (`div`, library-only): `JAY.sell` |
| Structural | 20230612-sturdy-finance `1-0x46bea99d…` | T2 (`init`, library-only): `LendingPool.initReserve` |
| Structural | 20230612-sturdy-finance `1-0x55c64a37…` | T2 (`init`, library-only): `LendingPool.initReserve` |
| Structural | 20230926-xsdwethpool `56-0xfadda925…` | T2 (`sub`, library-only): `BankXToken.burnFrom`, `pool_burn_from` |
| Slither | 20221229-jay `1-0xf2919d1d…` | S1 (only benign and events) |
| Slither | 20230809-earningfram `1-0x863e572b…` | S2 (`EFVault.withdraw` holds a lock) + S1 |
| Slither | 20231216-gooddollar `1-0x0c6c80d2…` | S1 (only events) |
| Slither | 20231216-gooddollar `1-0xaacbaab8…` | S2 (`GoodReserveCDai.initialize`) + S1 |
| Slither | 20240514-predyfinance `42161-0x7b8b944a…` | S1 (only events) |

What these show (reading of the raw output, not a re-grading):
- **Structural.** Each lost "catch" was itself a flag on a library call, such as SafeMath `div`/`sub` or a `ReserveLogic.init` on
  a struct. The incumbent's flag on these documented-reentrancy files therefore did not rest on the exploit's call. The catch is
  counted at file level only, with no location check (prereg §7).
- **Slither.** Three catches rested only on `reentrancy-events`/`-benign`. Two rested on `reentrancy-no-eth` in a function the S2 lock
  rule judged locked. One of those is `initialize`, where the "lock" is an initializer flag, not a reentrancy mutex: S2 mistakes a
  one-time initializer guard for a reentrancy lock.
- The frozen rule counts all nine as lost. They are not re-argued here.

## Sensitivity (descriptive, pre-registered; never the verdict)

| Subset | Structural: lost, false alarms inc → cand, catches | Slither: lost, false alarms inc → cand, catches |
|---|---|---|
| Without the 23 diagnosis files | 4, 117 → 53, 42 | 5, 234 → 109, 47 |
| SmartBugs + N-13 only | 0, 12 → 9, 24 | 0, 80 → 6, 29 (this subset alone meets all five conditions) |
| Recovered only | 4, 113 → 47, 18 | 5, 167 → 109, 18 |

The Slither part's SmartBugs + N-13 reading is descriptive only. It is the population where Slither's reentrancy noise was first
reported (N-13), so it cannot be used as a verdict after seeing the full result.

## Status

- BUILT: the candidate filter, its unit tests, and the universe builder, collector and scorer.
- CONNECTED: no. Nothing in the live engines or the class map reads the candidate.
- VALIDATED: no. It FAILS on dev.
- DEMONSTRATED: no.

**Possible follow-ups.** Each would be a new experiment with its own pre-registration; nothing here is changed after the fact:
- S2 needs to tell a reentrancy mutex (a flag set and then reset around `_`) from an initializer flag.
- The Structural T-rule should be re-tested with a location check, because its four "lost catches" were library-call flags.
- S1 alone loses 3 recovered catches that rest only on `reentrancy-events`/`-benign`.

## Not done

- No location check against exploits, and no manual review of individual flags.
- No sealed, held-out or Sentinel step.
- No change to any engine, class map or frozen file.
