# Phase 5.8: benchmark and calibration plan for individual and combined engines (2026-12-02; PROPOSED, needs owner approvals)

**Builds on, does not replace:** `eval/heldout5/BRIEF.md` + `PROCESS.md` (real-code held-out corpus: independent selector, sealed
ground truth, controls; brief approved T-180; **selection/acquisition A22 and scoring A23 not approved**),
`docs/research-runs/usx-vertical-slice/PREREGISTRATION.md` (arms B / E_e / X / C / P, metric definitions §3, FDP and FPR_ctrl §3.6,
independent evaluator and FREEZE.json §4; sealed sets S1/S2 under G-SEAL, **paused**), `docs/vuln-detection-benchmark.md`
(benchmark-b), `eval/exposure.json` (exposure register), the frozen corpora (`eval/verify-frozen.sh`, exit 0 on main 2026-12-02).
Evidence for the current state: `engine-capability-audit-2026-12.md`. Nothing below changes a frozen corpus, baseline or preregistered rule.

## 1. Why a new benchmark is needed
- Every existing structural score is on **synthetic, single-function, AI-authored** corpora that are now tuned on or spent
  (dev 17/0/0/14 … heldout4 20/1/18/40, TP/FP/FN/TN). They measure shapes, not real code.
- **No engine has a real-code baseline**: 0 human-adjudicated real-code outcomes. On USX (the one real protocol run) structural found 0
  in scope, all 15 in-scope Slither leads were noise, the execution validators gave no verdict on 15/15, APEX explored 2/15 contracts.
- So the first job is a real-code baseline per engine, **before** any engine is changed.

## 2. The benchmark (heldout5, as briefed)
20–30 public repositories at pinned commits with published High/Medium findings (location-mapped, fix-confirmed), at least 8 entries
with findings only outside the engines' claimed classes (accounting, oracle, logic, replay, DoS: misses measured honestly), at least
one third controls (`post_fix_control`, `clean_control`), recency for blinding (reports after 2026-06-30, else `prior_knowledge_risk`).
Selected by an **independent selector** who sees neither code nor results; ground truth sealed until scoring (PROCESS.md).

## 3. What is measured, per engine and combined (definitions from PREREGISTRATION §3 where they exist)
Per engine (structural, Slither, Foundry templates, execution validators, condition validators, Weirdness, APEX shadow), **per class
and per entry, never only aggregated**: recall (mapped findings localised), precision and FDP, FPR_ctrl on controls, reproduction rate
(Foundry PoCs that pass the reproduction checks), coverage (contracts/functions examined vs in scope), abstention rate **with causes**
(an abstention is never a detection), evidence quality (share of claims with hash-verified spans and raw outputs), runtime and cost.
Combined (arms as in PREREGISTRATION §3.5): B (baseline), E_e (each engine solo), X (execution only), C (combined), P (placebo); report
unique-per-engine, multi-engine corroborated (lead key scheme 2), found only by C, redundant, contradictory, FP propagation, effect of
independent challenge on precision, and **C versus the strongest single engine**.

## 4. Preregistration items to fix before any scoring (owner approves)
Target selection rules (BRIEF.md); ground-truth criteria and the `mappable:false` rule; classes; baseline versions (structural frozen
at `88031fc`; every other engine pinned by commit + tool lock + a behaviour digest, to be added); primary endpoint (proposed: recall
on mapped High/Medium findings in claimed classes, with FPR_ctrl as a co-primary safety endpoint); secondary endpoints (§3); pass/fail
thresholds against the null (a claimed improvement must beat both the frozen baseline and the placebo arm by the preregistered margin);
independent adjudication (§4 evaluator; human sign-off for any "verified" outcome); reproduction criterion (a PoC that demonstrates the
impact named in the finding, run in the no-network sandbox).

## 5. Isolation and leakage controls (mandatory)
- heldout5 ground truth stays sealed until scoring; the analyzer side sees counts only. No engine change is made after looking at any
  entry; corrections only through dated errata.
- **Security Knowledge Library: excluded** from every sealed set and every arm until gate **G-KISO** is passed with recorded tests
  (`security-knowledge-library-audit-and-plan.md` §4.3); library arms (retrieval / placebo-retrieval / trained model, if ever justified)
  are run only on sets authored **after** the library snapshot, with target-overlap checks done by the custodian.
- **Sentinel: excluded.** It may read non-sealed records only; no access to sealed material, answers or evaluation splits.
- Repositories reserved permanently: USX (`scroll-tech/usx-contracts`, Sherlock 273), anything in corpora 1–4, benchmark-b, Layer 1.
- Forge and tools run with no network (existing sandbox); E-ALLOW policy unchanged.

## 6. Order of work
1. Owner: approve A22 (selection) and the preregistration items in §4. 2. Independent selector produces heldout5 (sealed).
3. Freeze each engine's baseline (commit, tool lock, behaviour digest) and run every arm once; score with A23. 4. Only then improve the
highest-value weakness (one change per preregistered hypothesis), re-run, compare to the frozen baseline and the placebo arm,
independent review, record in the existing ledger (`eval/candidates.json`, `eval/exposure.json`).
