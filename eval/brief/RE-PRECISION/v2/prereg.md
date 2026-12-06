# RE-PRECISION/2 pre-registration: three arms, location-checked catches, verdict on fresh data

Written 2026-12-06 on TSK's approval, before any v2 candidate number is computed. It is committed and pushed before the run.

- **A new experiment.** v1 (`../prereg.md`, `../result.md`: FAIL) stays untouched, and its frozen files are not edited.
- **Development data only.** No outcome here is a promotion. The best possible outcome is "candidate for the lead's sealed check".

## 1. What changed from v1, and why

v1 failed on lost catches. Its result showed two things:
- the lost "catches" were file-level, and several rested on flags that were not at the exploit;
- v1's S2 took a one-time initializer flag for a reentrancy lock.

v2 therefore:
1. checks the location of every catch, and re-scores the incumbents under the same rule;
2. fixes S2;
3. splits the candidate into three arms, each judged on its own;
4. moves the verdict to data that RE-PRECISION has not seen.

## 2. Arms

Code: `apps/api/src/analysis/solidity/re-precision-v2.ts`, which imports the v1 file unchanged. Each arm is a deterministic filter
over the incumbent's own reentrancy items: it can only remove an item, never add one.

| Arm | Engine | Rule |
|---|---|---|
| `s1` | Slither | S1 alone: only `reentrancy-eth` and `reentrancy-no-eth` count |
| `s1s2` | Slither | S1 + S2-fixed |
| `t` | Structural | v1's T1/T2, unchanged: a library-attached call (`using L for T`) is not an external call to its receiver |

**S2-fixed.** A detection is dropped only when the function it names is protected by a reentrancy guard:
- **(a) a known guard modifier.** A modifier of the function is named, case-insensitively, `nonReentrant`, `noReentrancy`,
  `noReentrant`, `reentrancyGuard`, `lock`, `_lock_`, `mutex` or `nonReentrantView`.
- **(b) set and reset.** The function's trace has a guard that reads a state variable V, then a write to V before the first
  external call, AND another write to V after that call.

A flag that is set once and never reset (the initializer/initialized pattern) is not a guard. A variable whose name contains `init`
never counts, even when it is reset. Every definition found under the function's contract and name must be guarded. A function that
is not found is not guarded.

## 3. Data

Both universes are built by `scripts/re-precision/v2/universe-v2.ts` and their sha256 are in `prereg.json`.

### 3a. Fresh: the verdict data (`universe-fresh.json`, 159 files)

These files are not in v1's universe (by sha256), not sealed, and RE-PRECISION has never seen them.

| Source | Role | Files |
|---|---|---|
| Q-017 development pairs (`eval/brief/Q-017/dev-pairs.json`; store `/root/.cache/agentsmith-pairs/pairs/<id>/`), reentrancy vulnerable | positive | 7 |
| Synthetic library pairs (partition `synthetic`), reentrancy vulnerable | positive | 2 |
| Fixed twins of those 9 reentrancy pairs | negative-fixed-twin | 9 |
| Q-017 development pairs, other classes, both versions | non-reentrancy | 47 |
| Synthetic pairs, other classes, both versions | non-reentrancy | 16 |
| N-13 compile-checked controls (`S/mut3`, included) of kinds UC-REQUIRE, AC-GUARD, AR-CHECK: fixed twins | non-reentrancy | 78 |

Here `S` is the session scratchpad.

- **Sealed check.** The same check as v1 was run on every fresh file: its sha256 against every `*sha256` field of the pairs in
  `eval/brief/Q-017/heldout-manifest.json` and `eval/brief/N-12/heldout-2-manifest.json` (70 hashes). **0 of 159 matched**
  (none dropped). Every file's sha256 also matches its own record. No sealed path was opened.
- **Disclosures.** "Fresh" means unseen by RE-PRECISION. It does not mean untouched by the project:
  - the Q-017 development pairs were scored in earlier development work (P1 scoreboard, RP-1). I have not looked at their engine
    output;
  - the 78 N-13 fixed twins are one- or few-line mutants of SmartBugs files that are in the seen set;
  - the synthetic pairs are authored by the project.
- **Too few fresh reentrancy positives.** The fresh set has 9 reentrancy positives, all with a known location, against a pre-set
  minimum of 10 (`MIN_FRESH_POSITIVES`). **No arm can PASS in v2.** An arm that meets every other condition on fresh data is
  reported as "candidate for the lead's sealed check (insufficient fresh positives)". Any other arm is FAIL.

### 3b. Seen: descriptive only (`universe-seen.json`)

- These are the 623 files of v1. They are now seen, and v2's numbers on them are labelled "dev, seen".
- Their raw engine output is v1's `../raw/engines-raw.json.gz`: the same tools lock, the same incumbent runners, uncompressed
  sha256 `6c7218de32dd…`.
- The same sealed check gives 0 matches.

## 4. Exploit location

Each documented-reentrancy file gets a location, fixed before the run from sources that exist independently of any engine output:

| Files | Location source |
|---|---|
| SmartBugs, and the N-13 vulnerable twins (SmartBugs originals) | `eval/brief/N-11/labels.json`: the dataset's labelled lines and the functions that enclose them |
| Q-017 development pairs | the pair record's `location`: functions, and the line range |
| Synthetic pairs | the words of the entry's `explanation.md` that name a state-changing public or external function declared in the file |
| Recovered contracts | see the rule below |

**Recovered contracts.** The location is:
- the functions the entry's DeFiHackLabs PoC calls as `x.f(` or `x.f{…}(`;
- taken from the local PoC copy, whose sha256 must equal the library record's;
- intersected with the state-changing public or external functions declared in the file;
- minus the ERC20 core (`transfer`, `transferFrom`, `approve`, `increaseAllowance`, `decreaseAllowance`, `permit`).

This is lenient: a PoC calls many functions. It is stated as such.

**Location unknown.** A file with no determinable location is "location unknown". It is reported separately and left out of G, R,
N1 and N2. Counts:
- seen: 53 known (31 from N-11, 22 from a PoC) and 7 unknown;
- fresh: 9 known, 0 unknown.

**An item is at the location** when either holds:
- one of its functions is a location function. For Structural this is the finding's function; for Slither, every function element
  of the detection.
- one of its call lines is within 5 lines of a labelled line, or inside a labelled range widened by 5 lines. For Structural this is
  `callLine`; for Slither, the first line of each `external_calls*` element.

A **location catch** is a file where at least one reentrancy item at the location is flagged. The incumbent's catches are its own
items at the location. The arm's catches are its kept items at the location. Both are scored under this one rule.

## 5. Metrics (per arm; per file; paired; only files the arm's engine analysed)

- **Location catches.** Also counted beside them:
  - off-location flags on located positives (neither a catch nor a false alarm);
  - flags on location-unknown positives.
- **False alarms:** flagged non-reentrancy files and flagged reentrancy fixed twins. A file is flagged when the incumbent raises
  the class (`outcomeOf`), or, for an arm, when it keeps at least one item.
- **Precision:** location catches / (location catches + false alarms).

## 6. Pass rule (frozen)

The verdict is computed on fresh data. For each arm:

- **G:** zero lost location catches. A file the incumbent catches at the location must still be caught at the location.
- **R:** false alarms removed ≥ max(5, ceil(25% of the incumbent's false alarms)), and none added. Unchanged from v1.
- **M:** exact two-sided McNemar on the paired negatives, Holm-corrected across the three arms, p_holm < 0.05. Unchanged, except
  that the correction now covers three arms.
- **N1, random-drop null.**
  - Pool: the files the incumbent flags (located positives and negatives).
  - W: the files in the pool where the arm removed the flag, or lost the location catch.
  - The null removes W files uniformly at random. Its lost catches follow a hypergeometric distribution: the pool, the incumbent's
    location catches within it, and W draws.
  - Beaten when P_null(lost ≤ the arm's lost) < 0.05, computed exactly. A seeded simulation is reported beside it (10,000 draws,
    seed 20261206).
  - With no location catch in the pool, N1 cannot be beaten.
- **N2:** precision up, and location catches not down.
- **Sufficiency:** at least 10 fresh location-known positives analysed by the arm's engine.

**Outcome per arm:**

| Outcome | When |
|---|---|
| PASS | every condition, including sufficiency (impossible here: 9 < 10) |
| candidate for the lead's sealed check (insufficient fresh positives) | every condition except sufficiency |
| FAIL | otherwise |

The same table is computed on seen data. There it is labelled "dev, seen", it is descriptive, and it never changes an outcome.

## 7. Run

1. `export AGENTSMITH_TOOLS_ROOT=/root/.cache/agentsmith-tools/image-q018`, then `scripts/tools-image.sh verify` before and after
   (lock `f0bb47807d03…`).
2. Collect the fresh files with v1's collector, unchanged:
   `npx tsx scripts/re-precision/collect.mts eval/brief/RE-PRECISION/v2/universe-fresh.json <raw-fresh.json> k/4`, for k = 0..3,
   then merge the shards.
3. Score: `npx tsx scripts/re-precision/v2/score-v2.ts eval/brief/RE-PRECISION/v2/universe-fresh.json <raw-fresh.json> eval/brief/RE-PRECISION/v2/universe-seen.json <v1 raw, gunzipped> eval/brief/RE-PRECISION/v2`.
   This writes `result.json` and `raw/per-file.json`; `result.md` is written from them.

## 8. Limits stated before the run

- 9 fresh positives is a small set. Even a clean arm is only a candidate for the sealed check.
- The PoC-derived and explanation-derived locations are coarse (function level). N-11 and Q-017 locations come from labelled
  lines or functions.
- Synthetic and mutated files are controls, not real code.
- Nothing here is graded on sealed or held-out material. The sealed check and Sentinel review belong to the lead.
