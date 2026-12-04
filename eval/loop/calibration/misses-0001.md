# Miss diagnosis, pass 1 (Q-012)

**Inputs:**
- `matrix-0001.json`;
- per-miss Slither detectors from the raw outputs: `misses-0001.json`, built by `scripts/loop/miss-diagnosis.py`.

A detector counts as **specific** to a class when it fires on at least 50% of that class's vulnerable versions and on at most 20% of other classes' versions. Specific is not the same as validated.

**Scope:** 42 entries are not detected, 35 missed and 7 flagged only. Each has a cause below. There are also false positives on 4 of the 10 fixed versions, 5 flags in all (APEX 4, Weirdness 1 on a version APEX also flagged).

| Id | Cause | Entries | Evidence | Improvement route |
|---|---|---|---|---|
| D1 | **No engine has the capability.** No Structural rule exists, and Slither has no overflow detector. Arithmetic before Solidity 0.8, plus one `unchecked` block. | arithmetic 16 | Slither raises only `solc-version` on 13 of 16 and was not run on 1. `ENGINE_CLASSES` gives arithmetic to no engine (`apps/api/src/library/classes.ts:51`). | New Structural candidate: wrapping arithmetic that reaches state or value, in pre-0.8 files (index.ts already marks them) and in `unchecked` blocks. Foundry T-ARITH@1c (stage-5 branch) to reproduce. |
| D2 | **The signal exists but is mapped to no class.** | time-manipulation 5 | Slither `timestamp` fires on 5 of 5 here and on 19 of 140 elsewhere. | Class-map candidate: `timestamp` maps to time-manipulation. Precision risk: 19 other contracts would also be flagged. |
| D3 | **Randomness from block values that `weak-prng` does not catch.** blockhash or a past block, with no modulo. | bad-randomness 3 missed, 2 flagged only | `weak-prng` is absent on all 5. `deprecated-standards` fires on 5 of 9, but it is not specific to randomness. | Structural candidate: a block value (blockhash, timestamp, number, difficulty) that flows into a payout or winner decision. |
| D4 | **No capability for the class.** Unbounded loops and a failing external call in a loop. | denial-of-service 4 missed, 2 flagged only | `calls-loop`, `costly-loop` and `controlled-array-length` fire on some, but none is specific. Slither was not run on 1 (compile failure). | Structural candidate: an external call or an unbounded loop over a user-growable array on a path that must succeed. Lower priority, because the evidence is weak. |
| D5 | **No capability for the class.** | front-running 4 | Nothing specific. `reentrancy-unlimited-gas` fires on 2 of 4 and is not a front-running signal. | Defer. It needs a transaction-order model, and none exists. |
| D6 | **The library class `other` is heterogeneous.** | other 3 (2 missed, 1 flagged only) | Slither `uninitialized-storage` fires on 3 of 3 here and 0 of 142 elsewhere. | Reclassify these 3 entries (uninitialized storage pointer) under a real class. Then a class-map candidate. |
| D7 | **Obsolete EVM behaviour.** | short-addresses 1 | Nothing fires. | Documented as not pursued: modern clients and ABI decoding reject short addresses. |
| D8 | **Access-control variants not modelled.** Refund without subtraction; confused signature check. | access-control 2, flagged only | Only APEX or Weirdness raised anything; Structural and Slither stayed quiet. | Study both versions. Possibly the H2 state-conditions rule (`brain/hypothesize-state.ts`). |
| D9 | **Foundry only reproduces other engines' leads.** | 131 of 153 vulnerable versions not reproduced | 69 `unsupported_by_model`, 62 with no lead. 1 reproduced, 18 weakened or inconclusive. | Foundry gains follow D1–D3: each new lead class needs a template. T-ARITH@1c and T-RAND@2c exist on the stage-5 branch as development candidates. |
| D10 | **APEX raises on fixed versions** (Weirdness also raises on 1 of them). | 4 of 10 synthetic fixed versions | Hypothesis H-APEX-GIFT. E-C1 was graded insufficient: 1 eval fixed version, against the 3 needed. | Retry needs more fixed versions (Q-017 real pairs). |

## Validation constraint (measured, important)

SmartBugs is small per class: time-manipulation 5, arithmetic 16, bad-randomness 9.
- The library's dev/eval split, `half(sha256(entry id))`, leaves 1–8 eval entries per class.
- The earlier class-map experiment (E-C2) was graded insufficient for exactly this reason.
- SmartBugs is also permanently exposed (entry `exposure` field).

**Consequence:** a gain on these classes can be measured on development material. Proving that it generalises needs more locked examples per class. The routes are:
- real pairs (Q-017);
- recovered DeFiHackLabs contracts (Q-021);
- a new public dataset registered as locked before anyone looks at it.

## Queued improvement iterations (Q-013)

| Iteration | Cause | Change | Dev gain available | Precision cost to measure |
|---|---|---|---|---|
| 1 | D1 | Structural wrapping-arithmetic candidate | up to 16 | arithmetic in non-arithmetic contracts and in fixed versions |
| 2 | D2 | Slither `timestamp` class map | up to 5 | 19 other contracts |
| 3 | D3 | Structural block-value randomness candidate | up to 5 | to be measured |
| 4 | D6 | Reclassify 3 uninitialized-storage entries, then map `uninitialized-storage` | 3 | to be measured |

Each iteration follows the same steps:
1. Preregister.
2. Build on development entries.
3. Grade once on the eval half and on any locked material available.
4. Sentinel (Q-014) recomputes the result before anything is called proven.
