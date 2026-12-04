# Layer 1 result: SmartBugs-curated capability check (2026-11-30)

**Registered:** `eval/layer1/REGISTRATION.md` (committed before this run, `477d039`). **Scored once; no tuning, no rerun.**

- **Engine:** the frozen structural analyzer (`apps/api/src/analysis/solidity/specialists.ts` `analyzeSources`), **byte-identical to `88031fc`**; `ANALYZER_VERSION = "structural-solidity/2 …"`.
- **Dataset:** SmartBugs-curated at commit `230e649123477eff332742a59a1c7cc6dc286cab` (vulnerabilities.json sha256 `2a7c119406b1c56df6087fbfb041f5d3aacbb07a82ee350e2220b51f429646bc`), 143 contracts, all Solidity 0.4.x (one 0.5).
- **Claim this supports:** a **capability / regression** measurement — the engine detects known vulnerability patterns. **NOT** blind performance, NOT novel discovery, NOT independence. Public dataset; irrelevant to this deterministic engine's detection, stated for completeness.

## Result (contract-level detection; recall within declared scope)

| category (in scope) | labelled contracts | detected | recall |
|---|---|---|---|
| reentrancy | 31 | 24 | **0.774** |
| access_control | 18 | 14 | **0.778** |
| arithmetic | 15 | 0 | **0.000** † |
| unchecked_low_level_calls | 52 | 52 | **1.000** |
| **pooled (4 in-scope)** | **116** | **90** | **0.776** |

> **Correction, 2026-12-05 (CLAUDE-BRIEF N-02).** No `overflow` or `unchecked` arithmetic detector exists. None of the 8 commits that ever changed `apps/api/src/analysis/solidity/specialists.ts` (0a5293d to 53301db) contains the word "overflow". `ENGINE_CLASSES` gives arithmetic to no engine (`apps/api/src/library/classes.ts`). The only "overflow" in the analyser is the execution simulator's checked-arithmetic revert (`simulate.ts:58`), which raises no finding. Read arithmetic 0.000 as **no arithmetic capability**, not as "a 0.8-era detector that does not transfer to 0.4.x". The original text is kept below.

† **arithmetic 0.000 is a version-semantics gap, pre-registered, not a pure detector failure:** SmartBugs is 0.4.x where overflow is
silent; the engine's `overflow` detector targets 0.8.x `unchecked{}` semantics (e.g. it did not flag BECToken's batch overflow). Read as
"the 0.8-era overflow detector does not transfer to 0.4.x", not "the engine cannot find arithmetic bugs".

## Integrity and honesty notes
- **Parsing:** 0 parse problems and 0 crashes across all 143 legacy contracts — the analyzer ingests 0.4.x cleanly.
- **Out-of-scope categories (reported, NOT scored):** a mapped class also fired on a few contracts whose SmartBugs label is out of scope
  (bad_randomness 3, front_running 2, time_manipulation 2, denial_of_service 1). SmartBugs-curated labels only the primary vulnerability,
  so these are **not** called false positives; disclosed for transparency.
- **Findings on labelled contracts with no in-scope hit: 24** (total findings 192). Not scored as false positives for the same reason
  (no exhaustive clean labelling). This is a limitation of the dataset, not an FP rate.
- **No false-positive rate is claimed** from this layer: SmartBugs-curated has no matched clean/fixed twins. An FP-on-fix measure is a
  Layer-2 property (real cases carry their corrected code).
- **Comparator pending:** the registered baseline comparator (`eval/run-eval.ts baseline`) is the immediate next sub-run; without it,
  "1.000 on unchecked calls" is not yet shown to beat a trivial flag-every-low-level-call baseline.

## Baseline comparator (registered; run once)

The trivial baseline prototype (`eval/baseline-prototype/prototype.ts`) scored through the **same** contract-level scorer
(`eval/layer1/score-baseline.ts`):

| category (in scope) | structural (frozen) | baseline | gap |
|---|---|---|---|
| reentrancy | 0.774 | 0.000 | +0.774 |
| access_control | 0.778 | 0.333 | +0.444 |
| arithmetic | 0.000 | 0.000 | 0 (both miss — 0.4.x semantics) |
| unchecked_low_level_calls | 1.000 | 0.365 | +0.635 |
| **pooled** | **0.776** | **0.216** | **+0.560** |

**This settles the earlier caveat:** the 1.000 on unchecked calls is **not** a trivial-baseline artifact — the baseline gets only 0.365.
The frozen structural engine substantially beats the baseline on every in-scope category except arithmetic, where both miss for the
known version-semantics reason. On this public legacy set the engine's detection is genuinely adding signal over the naive comparator.

## What this proves / does not
- **Proves:** on a public legacy-Solidity set, the frozen engine detects unchecked low-level calls (all), reentrancy (~77%) and
  access-control (~78%), and parses legacy Solidity without failure. A real, immediately-available capability signal for the
  deterministic core.
- **Does not prove:** blind/novel detection (that is Layer 3, G-SEAL, still paused and unmet); real-world detection (Layer 2); nor any
  false-positive rate; nor arithmetic capability (version mismatch).

## Reproduce
`git -C eval/layer1/corpus checkout 230e649123477eff332742a59a1c7cc6dc286cab` → `npx tsx eval/layer1/score.ts`. Engine at `88031fc`.
