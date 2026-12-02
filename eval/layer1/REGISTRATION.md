# Layer 1 pre-registration: public-dataset capability check (SmartBugs-curated)

> **This is a pre-registration. It is committed BEFORE the scoring run.** No threshold or scope here may be changed after results exist;
> a change after seeing results voids the result (it becomes a tuned regression run, not a capability measurement). Part of the
> three-layer evaluation (`docs/research-runs/usx-vertical-slice/AMENDMENT-5-DRAFT-three-layer-evaluation.md`). Registered 2026-11-30.

## 1. The claim this layer supports (and does not)
- **Supports:** "the frozen deterministic engines detect, on a public labelled dataset, X% of the vulnerabilities in the classes they
  declare they cover." A **capability / regression** measurement.
- **Does NOT support:** blind performance, novel-discovery, or independence. SmartBugs is public and may be in model training data —
  irrelevant to the deterministic engines here (they cannot memorise), stated for completeness. This number is never promoted to a
  Layer-2 or Layer-3 claim.

## 2. Dataset (pinned)
- **SmartBugs-curated** at commit `230e649123477eff332742a59a1c7cc6dc286cab` (the same pin recorded in `eval/exposure.json`).
- **Not in the repo** (only the Weirdness-v0 run's output JSONs are under `docs/research-runs/weirdness-v0/smartbugs`). The run fetches
  the source at that exact commit, records the resolved tree hash, and scores that; the hash goes in the results.

## 3. Exposure status (honest)
- SmartBugs-curated is **spent for the Weirdness engine** (scored once as held-out set H2, 0.802; `eval/exposure.json`). **Weirdness is
  excluded from a fresh claim here** — any Weirdness number on it is regression only.
- There is **no exposure record and no prior scored run** for the structural analyzer or the execution validators on this set. The
  source has resided in the repo since Weirdness-v0, so a strong "never seen by a developer" claim is not made; for deterministic
  engines this does not affect detection, and the result is framed as a capability measurement, not blind. The result is added to
  `eval/exposure.json` (status `seen`/`scored`) when the run completes.
- **`crytic not-so-smart-contracts` is a development input (burned):** used only as a non-evidential regression check, never counted.
- **SolidiFI:** no exposure record and not in the repo (verified 2026-11-30) → unused/clean, but **not used in Layer 1.** If used later it
  gets its own registration.

## 4. Engines scored
- **Structural analyzer + execution validators**, frozen at `88031fc`, via `eval/run-eval.ts <corpus> structural`. The **baseline**
  prototype is scored alongside as the comparator (`eval/run-eval.ts <corpus> baseline`).
- **Slither:** a later, optional second pass (needs the pinned tools image / sandbox); if run, it is a separate registered sub-run.
- **Weirdness, APEX, AI reasoning:** excluded (Weirdness spent; the others not deterministic / not operational).

## 5. Declared scope: SmartBugs categories mapped to engine classes (fixed before scoring)
Engine finding classes (from `apps/api/src/analysis/solidity/specialists.ts`): reentrancy, access-control, tx-origin, delegatecall,
delegatecall-target, selfdestruct, overflow, unchecked, unchecked-call.

| SmartBugs (DASP) category | engine class(es) | scored? |
|---|---|---|
| `reentrancy` | reentrancy, reentrancy-execution-validator | **in scope** |
| `access_control` | access-control, tx-origin, delegatecall, selfdestruct | **in scope** |
| `arithmetic` | overflow | **in scope** |
| `unchecked_low_level_calls` | unchecked, unchecked-call | **in scope** |
| `denial_of_service` | — (no dedicated class) | out of scope — **reported, not scored** |
| `bad_randomness` | — | out of scope — reported, not scored |
| `front_running` | — | out of scope — reported, not scored |
| `time_manipulation` | — | out of scope — reported, not scored |
| `short_addresses` | — | out of scope — reported, not scored |
| `other` | — | out of scope — reported, not scored |

Recall is computed **only within the four in-scope categories** (what the engines claim). The out-of-scope categories are **reported in
full** (detections and misses) so nothing is hidden, but a miss there is not counted against the engines — they never claimed those.

## 5a. Refinements fixed before scoring (2026-11-30, no results yet)
- **The dataset is Solidity 0.4.x (142/143; one 0.5).** The frozen analyzer parses it cleanly (smoke: 12/12, 0 problems, 0 crashes),
  so detection patterns transfer for reentrancy / access-control / unchecked. **Arithmetic is the exception:** 0.4.x overflow is silent,
  while the engine's `overflow` detector targets 0.8.x `unchecked{}` semantics; arithmetic recall is therefore reported with this caveat
  and a near-zero there is read as a version-semantics gap, not a pure capability failure.
- **Scoring unit = contract level** (not run-eval's function level): SmartBugs labels are line-level per contract, and contract-level
  detection ("did the engine flag a mapped class anywhere in this vulnerable contract?") is the standard SmartBugs unit and avoids a
  fragile, tunable line→function mapping. Scorer: `eval/layer1/score.ts` (committed before the run).

## 6. Metrics (descriptive; no pass/fail threshold to tune to)
- **Primary:** per-class recall within the in-scope categories = detected labels / total labels, by the `run-eval.ts` unit (file,
  contract, function, class, vulnerable). Reported per class and pooled.
- **Extra findings:** findings in unlabelled functions are reported as a separate count (the harness does not score them as false
  positives, because SmartBugs-curated has no exhaustive "this is clean" labelling). This count is disclosed, not used as a rate.
- **Comparator:** the same metrics for the baseline prototype, side by side.
- **No gate.** This layer has no "the engine works / fails" threshold; it is a measurement. Pre-committed: **every** in-scope class is
  reported including any with zero detections; the run is scored **once**; no cherry-picking.

## 7. Procedure (deterministic, no network to the engines, no spend)
1. Fetch SmartBugs-curated at the pinned commit into `eval/layer1/corpus/` (git-ignored); record the resolved tree sha256.
2. Build `eval/layer1/labels.json` from the dataset's `vulnerabilities.json` using the §5 mapping; **commit the converter and the
   generated labels before scoring** (they are part of the registration, not tuned to results).
3. Run `npx tsx eval/run-eval.ts eval/layer1/corpus structural eval/layer1/results/structural` and `… baseline …`.
4. Write `eval/layer1/results/RESULT.md`: the dataset hash, per-class recall (in-scope), the out-of-scope report, extra-findings count,
   the baseline comparison, the engine commit, and the honest-claim statement. Add the exposure entry.
5. If any engine is later changed, a re-score is **regression**, labelled as such; this held-out-ish capability number is not re-claimed.

## 8. What this run will NOT do
No production, no deployment, no VM, no paid API, no model call, no engine change, no tuning. It reads a public dataset and the frozen
deterministic engines, and reports numbers.
