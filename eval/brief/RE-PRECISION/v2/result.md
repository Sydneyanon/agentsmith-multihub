# RE-PRECISION/2 result: all three arms **FAIL** on fresh data

**Development data only.** Pre-registration: `prereg.md`, commit 295ac3e, pushed before any v2 number. The frozen files' sha256
match `prereg.json`, and nothing was changed after the run. Even a clean arm could have been at most a candidate for the lead's
sealed check, because the fresh set has 9 reentrancy positives, below the pre-set minimum of 10. No arm reached that level. The v1
files are untouched, and these failures are kept.

## Run

- 2026-12-06, 04:05:39 to 04:21:57 UTC.
- v1's collector, unchanged, in 4 shards over `universe-fresh.json` (159 files), offline.
- `AGENTSMITH_TOOLS_ROOT=/root/.cache/agentsmith-tools/image-q018`; `scripts/tools-image.sh verify` was verified against lock
  `f0bb47807d03…` before and after.
- Every stderr was empty; the arms raised 0 errors.
- Sealed check: 0 of 159 fresh files and 0 of 623 seen files matched a held-out manifest hash.
- Seen raw output is v1's `../raw/engines-raw.json.gz`. Its uncompressed sha256 `6c7218de32dd…` was checked before use.
- Scoring:
  `npx tsx scripts/re-precision/v2/score-v2.ts eval/brief/RE-PRECISION/v2/universe-fresh.json eval/brief/RE-PRECISION/v2/raw/engines-raw-fresh.json eval/brief/RE-PRECISION/v2/universe-seen.json <v1 raw, gunzipped> eval/brief/RE-PRECISION/v2`.
- Raw output:
  - `raw/engines-raw-fresh.json`;
  - `raw/collect-log.txt`;
  - `raw/per-file.json`: per file and arm, the incumbent and arm flags and location catches, and every dropped item with the rule
    that dropped it.
- Scored output: `result.json`.

## Coverage on fresh data

- **Structural** ran on all 159 files.
- **Slither** ran on 100 files and could not compile 59. Those include **all 7 Q-017 reentrancy positives**: they import sibling
  files that are not in the store.
- So the Slither arms were judged on **2 fresh reentrancy positives** (the synthetic pairs) and 98 negatives.
- Structural was judged on 9 positives and 150 negatives.

## Verdict (fresh data)

| Arm | G: 0 lost location catches | R: removal | M: McNemar (Holm, 3 arms) | N1: random drop | N2: incumbent | Outcome |
|---|---|---|---|---|---|---|
| `s1` (Slither) | yes (2 → 2) | yes (17 → 7; 10 ≥ 5) | yes (p_holm 0.0059) | **no** (p 0.21) | yes | **FAIL** |
| `s1s2` (Slither) | yes (2 → 2) | yes (17 → 7; 10 ≥ 5) | yes (p_holm 0.0059) | **no** (p 0.21) | yes | **FAIL** |
| `t` (Structural) | yes (3 → 3) | yes (17 → 12; 5 ≥ 5) | **no** (p_holm 0.063) | **no** (p 0.36) | yes | **FAIL** |

- **N1.** With only 2 or 3 location catches in the pool, removing 10 or 6 flags at random would also lose nothing most of the time:
  - Slither arms: P(0 lost) = 0.21; expected lost 1.05.
  - Structural arm: P(0 lost) = 0.36; expected lost 0.82.
- So the fresh data cannot tell the arms from chance on the catch side. This is the "too few fresh positives" limit, and it shows up
  in the rule itself.
- `s1` and `s1s2` gave identical results on fresh data: S2-fixed changed no fresh file's outcome.

## Fresh counts (files)

| | `s1`, incumbent → arm | `s1s2`, incumbent → arm | `t`, incumbent → arm |
|---|---|---|---|
| Location catches (located positives analysed) | 2 → 2 (of 2) | 2 → 2 (of 2) | 3 → 3 (of 9) |
| Off-location flags on positives | 0 → 0 | 0 → 0 | 2 → 1 |
| False alarms, non-reentrancy files | 17 → 7 (of 96) | 17 → 7 (of 96) | 14 → 10 (of 141) |
| False alarms, reentrancy fixed twins | 0 → 0 (of 2) | 0 → 0 (of 2) | 3 → 2 (of 9) |
| Precision | 0.105 → 0.222 | 0.105 → 0.222 | 0.150 → 0.200 |

## Seen data (the 623 v1 files): "dev, seen", descriptive only

Location checks: 53 positives with a known location (31 from N-11 labels, 22 from the PoC rule) and 7 unknown.

| Arm | Location catches | Lost | False alarms | Precision | Conditions met |
|---|---|---|---|---|---|
| `s1` | 45 → 41 | 4 | 247 → 159 | 0.154 → 0.205 | R, M, N1 (p 1.4e-4; expected lost 14.1) |
| `s1s2` | 45 → 37 | 8 | 247 → 117 (fixed twins 51 → 0) | 0.154 → 0.240 | R, M, N1 (p 1.0e-5) |
| `t` | 33 → 32 | 1 | 125 → 56 | 0.209 → 0.364 | R, M, N1 (p 1.1e-8) |

Every arm still loses location-checked catches on the seen files. The location check reduced Structural's losses from 4 (v1, file
level) to 1. The three library-call "catches" that v1 counted were not at the exploit.

Lost location catches on seen data, with the rule that dropped them:

| Arm | Lost catch | Dropped by |
|---|---|---|
| `t` | jay | T2 dropped `sell` (`div` library call). The PoC calls `sell`, so the location rule counts it. |
| `s1` | jay, conic-finance, gooddollar `0xaacb…` | at-location detections were only `reentrancy-benign` |
| `s1` | predyfinance | only `reentrancy-events` |
| `s1s2` | the 4 from `s1`, plus burgerswap | modifier `lock` |
| `s1s2` | earningfram, ruggedart, deltaprime | modifier `nonReentrant` |

What these show (a reading, not a re-grading):
- **S2-fixed's known-guard-modifier clause is wrong for real hacks.** In real reentrancy exploits the attacker often enters through
  a function that does hold a guard, by cross-function, cross-contract or read-only reentrancy. A modifier named
  `nonReentrant`/`lock` on the reported function is therefore no evidence that the path is safe.
- **S1 drops real signal.** `reentrancy-benign`/`-events` are sometimes the only Slither detection at the exploited function.

## Status

- BUILT: the three arms, the location rule, the v2 scorer, and their tests.
- CONNECTED: no. Nothing live reads them.
- VALIDATED: no. All arms FAIL on fresh data.
- DEMONSTRATED: no.

The fresh data cannot validate any arm on the catch side. There are 9 reentrancy positives in total, only 2 of which Slither can
compile. A real test needs more real reentrancy pairs, beyond the 7 Q-017 pairs, and ones that compile standalone.

## Not done

- No manual review of individual flags.
- No location label for the 7 seen positives with an unknown location.
- No attempt to compile the Q-017 files with their sibling sources.
- No sealed, held-out or Sentinel step.
- No change to any engine, class map, frozen file or v1 file.
