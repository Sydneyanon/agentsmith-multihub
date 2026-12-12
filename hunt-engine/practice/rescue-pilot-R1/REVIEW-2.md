# Rescue pilot R1: second (final) independent review of the reading method (REVIEW-2)

Date: 12 Dec 2026. Authority: TSK approved one final Fable pass, with a cap of 120K billed tokens and a hard limit of US$3. The review was to cover only the fixed map and MAP-PREAMBLE-v2.

Nothing was graded. The nine calibration claims were not read, the answer key was not accessed and no unseen-case results were inspected. No agent transcript was read. CALIBRATION-1.md is unchanged.

## 1. The run

Runner v2, Fable, `--cap-new 120000 --budget-usd 2.8 --price 8,10,0.2,40`. The CLI's dollar cap was set at US$2.80 so that the one-request overshoot stays under US$3.

| Measure | Value |
|---|---|
| Outcome | finished on its own (success); no cap was reached |
| Checks completed | 6 of 6 (`complete: true`) |
| New tokens | 102,752 of 120,000 |
| Peak context / compactions | 87,390 / 0 |
| Requests / tool calls | 16 / 17 |
| Cost (CLI) | US$2.46 (our estimate: US$2.01) |
| Time | 290 s |

Bundle: dev cases only (P01, P07, P11, Renzo), the current map, MAP-PREAMBLE-v2 and the runner. Built by `diagnosis/make_review2.py`.

Full record: `diagnosis/review2/` (review.md, verdict.json, summary.json, prompt, aids).

## 2. Verdict: ACCEPT WITH CHANGES

- All six gaps from the first review were confirmed fixed against the source.
- On the three known bugs:
  - P01: the map leads to the root cause, through the memory-copy flag on `_writeCheckpoint`.
  - P07: the map leads to the root cause (the callers of `decreaseMinipoolCount` exclude `recordStakingError`).
  - P11: the map steers away. It lists `issue` as an unconditional writer of `stakedAt`, and only the preamble's warning that writes are not per branch protects the reader.

## 3. Required changes and what was done (all local, free)

| Required change | Done |
|---|---|
| Struct-field index misses direct `m[k].f` and whole-struct writes (P11 `Token.exists` showed no writer) | Rewritten. It now covers storage pointers, direct state access and whole-struct assignment, and ignores memory structs. `Token.exists` now lists its writers, including `_mint` and `_burn`. Still labelled heuristic |
| Dropped internal call: P07 `createMinipool -> requireValidStateTransition` | Fixed. The cause was a name filter that dropped any function whose name starts with `require`. Builtins are now excluded by type only |
| MEMCOPY-EDIT false on 3 of 4 uses | Now raised only for `T memory v = <storage read>` followed by a field or element write. It skips calls, `new`, return variables and view/pure functions. The three false flags are gone and P01 is still flagged. New on other dev cases: P02 `withdrawBounty` (LW-1 positive) and P02 `createBasket` |
| Preamble wording | Applied verbatim in the new file `MAP-PREAMBLE-v3.txt`. It adds the label list, `this.`, `ext:`, `keys:`, out-of-scope state, and the order of calls versus writes. The PROPOSED header is removed. v1 and v2 are unchanged |
| `keys:` held enum names; low-level targets printed as Slither temporaries | Member names are excluded. Targets are now printed from the source expression, e.g. `address(msg.sender).call` |
| OVERVIEW: inherited entry points; out-of-scope parents; XREF `*` header | Added. Interfaces are not listed as parents. The `*` header now covers overrides and `this.` |
| Immutables missing (P11 constructor) | Immutables are listed and shown as written by the constructor. Constants are still left out |
| Runner: the estimate runs 22% low | `--est-factor` (default 1.3): the backstop stops when the estimate × factor ≥ budget |
| Runner: `--cap-new` and `--price` optional | Both are now required |
| Runner: no timeout test; is the test path right? | Timeout and est-factor tests added. All 9 fake-CLI tests pass against `tools/capped_agent_v2.py`, which is the path `run_tests.sh` already used |
| Runner: confirm prices | Confirmed from the API reference: Opus 5.5 is $4/$20 with cache reads $0.20; Fable 5.2 is $8/$40 with cache reads $0.20. 5-minute cache writes are $5 and $10; 1-hour writes are $8 and $16. If the CLI writes the 1-hour cache, our 5-minute write price would explain the 22% gap. This is unverified, so R2 will price cache writes at the 1-hour rate |
| Runner: one-request overshoot | Documented. Every cap is checked after the request that crosses it, so R2 sets each cap one request below its true limit |

Not done (the reviewer called these recommended, not blocking):

- branch-conditional writes (`W:x?`);
- linking interfaces to implementations by signature;
- the order of external calls against state writes.

The P11 steer-away case therefore rests on the preamble wording.

## 4. Regression after the changes

- **T3, LW-1 dev positives:** identical to before on every mappable case (`results/T3-lw1-dev-after-review2.jsonl`). P03 still crashes Slither.
- **T12 coverage on the unseen cases (counts only):**
  - sukukfi: 173 functions, 0 missing;
  - bitvault: 573, 9 missing (interface stubs, as before);
  - hybra: 470, 0 missing;
  - no bad line ranges in any case.
  
  The bitvault XREF grew from 147 KB to 205 KB because struct fields are now indexed. It is grep-only and never read whole.
- **Flags on dev cases:** `results/flags-dev-after-review2.txt`.
- **Runner tests:** `results/runner-v2-tests-after-review2.txt`.

## 5. Spend against TSK's US$16 ceiling

| Item | Cost (US$) |
|---|---|
| Calibration | 2.60 |
| Review 1 (estimate ~1.76 × 1.22) | ~2.2 |
| Review 2 | 2.46 |
| **Total** | **~7.3** |

## 6. Status

| Step | Status |
|---|---|
| Calibration | PASS |
| Independent challenge | COMPLETE: ACCEPT WITH CHANGES, required changes applied (not re-reviewed) |
| R2 | May now be prepared for TSK's approval. Nothing launches without it |

A frank limit: no reviewer has yet run with MAP-PREAMBLE-v3, and only one real run (the calibration) has used the map at all. Whether the map finds more real bugs is exactly what R2 must measure. Nothing so far shows it.
