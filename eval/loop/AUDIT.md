# Loop audit: AgentSmith Brain and engines, 2026-12-04

This is a plain account of what exists, sorted into four groups:

- **IMPLEMENTED AND TESTED:** the code exists, tests cover it, and the result was measured on material it was not built on.
- **IMPLEMENTED, UNPROVEN:** the code exists, but no graded result on unseen material shows that it helps.
- **PARTIAL:** some pieces exist, but the path does not run end to end.
- **MISSING:** nothing exists.

Sources are the committed records, cited inline. Nothing here was taken from memory.

## 1. Engines

| Engine | Status | Evidence |
|---|---|---|
| Structural | IMPLEMENTED AND TESTED for its classes; **MISSING time manipulation** until LX-0001 | It ran on 466 of 466 recovered contracts (`docs/research-runs/brain-overnight-2026-12-04/recovered-run/run5-coverage.json`). Before LX-0001 it had no time-manipulation rule at all. |
| Slither | IMPLEMENTED, but it **cannot compile 52% of real contracts** | It ran on 224 of 466; 241 were `compile_failed` (run5). The image has no 0.5.x, 0.6.x or 0.7.x solc; pinning more versions is an owner decision (`analysis/solc-pin-proposal.json`). The class map has no `timestamp` entry, and the c1 rule maps rare detectors to the catch-all "other" (dev precision 6%, `scratchpad/loopwork/c1-derived.json`). |
| Foundry | PARTIAL | It ran on 8 of 466 recovered contracts (136 old Solidity, 112 unsupported by the model) and produced 0 supports. Stage 6 candidates are on development data only. |
| Weirdness | IMPLEMENTED, UNPROVEN | It ran on 466 of 466, with no graded effect. |
| APEX | PARTIAL | It ran on 225 of 466. 610 contracts abstained at deployment (constructor parameters, inline assembly). An opt-in fix awaits the owner. |

## 2. Brain

| Capability | Before this cycle | Evidence |
|---|---|---|
| Engine selection | Fixed: every engine on every file. It did not learn from outcomes. | run5 shows Slither wasted on 241 files. |
| Memory | BUILT (Stage 4: lessons, knowledge records for 919 accounts) | `analysis/knowledge-919.json` |
| Retrieval | FAIL: behaviour features 0.183, against words 0.198 and random 0.171 | `analysis/brain-overnight.json` |
| Experience changing a later decision | **MISSING**. No record shows a stored lesson changing a later plan. | nothing to cite |
| Weakness identification | IMPLEMENTED (blind-spot hypotheses: 187 contracts) | brain-overnight README §G |
| Graded improvement on unseen data | **FAIL**. Every Stage 5 experiment failed or was insufficient. | `stage5-graded/` |
| Sentinel | IMPLEMENTED as a procedure (fresh reviewer and automated recompute). It rejected every Stage 5 candidate. | Stage 5 |
| Self-improvement loop end to end | **MISSING**. No cycle ran from weakness to a graded, reviewed, remembered and re-used result. | this audit |

## 3. Ranked repair list

Each item is ranked by its effect on finding real vulnerabilities, and by whether it can be done without owner action.

1. **Close one honest improvement cycle on unseen data.** Without it, nothing else can be called an improvement. This is LX-0001 (structural time manipulation).
2. **Make the Brain learn from outcomes.** Engine selection repeats the same failure 241 times. This is LX-0002 (Slither compile experience), plus the planner with loop memory.
3. **Slither compiler coverage.** This is blocked on the owner (a compiler pin). It is the single largest coverage gain: 156 more files with 12 pins.
4. **Slither class map** (`timestamp`, `weak-prng`). The candidate exists, but its evaluation is blocked by the missing 0.5.x solc. Registration waits for that.
5. **APEX constructor arguments.** The opt-in fix awaits the owner and would unblock up to 233 deployments.
6. **Retrieval.** It does not beat word overlap. It needs a better representation before it can be used.
7. **Foundry reach.** 136 old-Solidity and 112 model-unsupported files. The Stage 6 candidates need unseen material, which the owner must choose.
8. **The loop's own visibility.** The Loop tab, the persisted ledger and resumable runners are built in this cycle.

## 4. What this cycle changes, and what it does not

This cycle adds the loop ledger (`eval/loop/ledger.json`), two registered experiments and the Loop tab. It does not change any active engine, the Brain's active selection, production or a frozen file. Results are in the ledger and in each experiment folder.
