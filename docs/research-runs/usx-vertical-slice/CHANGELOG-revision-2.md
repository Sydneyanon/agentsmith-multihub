# Change log: revision 2 of the USX vertical-slice plan and preregistration

> **No implementation, benchmark authoring, sealed-material access, migration, deployment or production change occurred.** Revision 2
> edits three documents only: `docs/architecture/usx-vertical-slice-plan.md` ("plan"),
> `docs/research-runs/usx-vertical-slice/PREREGISTRATION.md` ("prereg") and this file. No code, benchmark, sealed bundle, key, migration,
> database, deployment, push or production system was created, read or changed. `eval/heldout*`, benchmark-b and heldout5 were not read.
> `docs/architecture/system-understanding-plan.md` (the 12-milestone roadmap) was not edited. The prereg is still **DRAFT, NOT
> FROZEN**.
>
> Branch `prereg-revision-2`, from `c308553`, 2026-11-29. Inputs: the draft prereg and plan at `c308553`, `REVIEW-1-independent.md`,
> and, read for context only, `apps/api/src/engine/reproduction/registry.ts` (`CHEATCODE_ALLOW`), `template-author.ts` and
> `deploy/tools/sandbox.sh`.

## 1. Owner decisions applied

| # | owner decision | where applied |
|---|---|---|
| D1 | accept the four critical fixes (C1–C4) | §2 below |
| D2 | accept M1–M14 | §3 below |
| D3 | thresholds: S1 recall ≥ 50%; S2 recall ≥ 50%; ≥ 4 S2 seeds not even pointed at; ≥ 4 wholly safe; ≥ 8 protocols, ≤ 3 seeds each; S2 ≥ 30 seeds; FP cap ≤ 10%; ≥ 2 beyond placebo, pooled; savings against 2c only | prereg §2.3, §3.3, §3.6, §3.7, §3.8, §3.9; plan §0 |
| D3a | reconcile the counts mathematically | prereg §2.3 (table, derivation, satisfiability check, authoring margin) |
| D3b | define "identified the class" (not even pointed at) | prereg §3.3 |
| D3c | define the FP denominator | prereg §3.6 |
| D3d | power and FP granularity | prereg §3.6 ("Granularity", "Control sample size"), §3.11 |
| D4 | separate author environment; deletion alternative with residual risks | plan §13; prereg §2.1, §2.10, §4.1 |
| D5 | cost 2.6–4.6M, breakdown by activity and arm; protections preserved | plan §6 |
| D6 | execution boundary unchanged; documents only | this file's header |
| D7 (coordinator relay) | no knowledge library for any arm, recorded data sources; no learning claims; future-integration note | prereg §1, §2.13, §3.8, §4.0, §8; plan §0, §5.1, §8, §14, RK19 |

## 2. Critical findings

| finding | section(s) | old → new |
|---|---|---|
| **C1** baseline cannot produce tier 2; "+30" reduces to `R_C ≥ 30%` | prereg §1 (new "Expected baseline", "Primary endpoint"), §3.3, §3.7, §3.9 (A1-S2a–d), §3.11; prereg §2.10 | "Primary endpoint … arm C minus arm B" → "Arm C's **strict** seed recall on S2 … the conjunction of `R_C(S2) ≥ 0.50`; ≥ 4 … not even pointed at; `D ≥ +30` with McNemar; coverage ≥ 90%". Expected `R_B ≈ 0` stated; McNemar and D declared near-automatic. "a baseline that sees the same table" removed from §2.10. S2 floor raised to 0.50. Tier-1 noise still reported (B5) |
| **C2** recipe provenance for sealed protocols undefined | prereg §2.5 (packaging contract, facts file, "Recipe derivation (one path)"); plan S2 "new" row, §3.1 (V3, R3, X1 use facts only), §3.2 | — → "derived **by code at F** from `script/Deploy.sol` and `facts.json` only … **zero evaluator or LLM input** … failure is a recorded outcome"; facts file has actors, roles, honest operations, chains, test doubles, **no relations**, byte-identical across pairs; D set and EX01 use the same path |
| **C3** judged matches and owner strikes post hoc | prereg §2.4 (`K`), §3.2 (M4, "Judged matches", hand-check) | `property_class` "one of §3.2's vocabulary" → `K`: "the **set of acceptable property classes** … fixed before sealing"; M4 "equals … the evaluator may record a judged match … the owner may strike them" → "the class of r's invariant is **in `K(s)`**"; judged figures "only as a labelled sensitivity figure. They never enter any gate. **There is no owner strike**" |
| **C4** twin pairing breaks blinding and the control gate | prereg §2.4 (`pairs.json` in `key/`), §2.5 (dummy partners), §3.1 items 5–6, §3.6 (FP-CTRL), §4.2 steps 4–6; plan §3.4 | item 5 "C-TWIN … where r is on a seeded protocol" (engine-run) and item 6 judgement → item 5 **blind judgement** by a separate judge session on re-blinded single-instance packets, "may **remove** credit … can never excuse"; item 6 **C-TWIN run by the evaluator harness** after all arms and after judgement. "C-TWIN needs only the twin pairing, which is in `cases/`" → pairing in `key/pairs.json`. Clean-controls gate counts mechanical candidates (items 1–4). Plan §3.4: "Checks. C-INIT, C-QUAL, C-HONEST and C-DET are run, and C-TWIN where a twin exists" → "**C-TWIN is not in the engine**" |

## 3. Major findings

| finding | section(s) | old → new |
|---|---|---|
| **M1** cross-contract too loose | prereg §2.2 ("Counted account", "Cross-contract seed") | "writes protocol state … in ≥ 2 distinct storage contexts" → "`C_root ∪ C_victim` contains **≥ 2 distinct counted accounts**", where a token counts "only if the token's own code is in `C_root`"; ordinary `transfer`/`transferFrom`/`mint`/`burn`/`approve` ledger accesses do not count. The review's alternative stub test was not adopted: a "spec-conformant stub" is not mechanically definable; conditions 1–2 are checked mechanically by V9 |
| **M2** other definition gaps | prereg §2.2 (protocol account: factory-created; not protocol accounts: attacker-deployed; beacons/ProxyAdmins; test-double-mediated interaction; access mode), §2.3 (`cross_code` ≥ 1 in DIA and DEL instead of cross-contract), §2.4 (`code_units_essential`), §3.2 M2 | "≥ 1 in each of DIA, DEL, OFT, XACC and PRIV" → "≥ 1 in each of OFT, XACC, PRIV" plus "`cross_code` ≥ 1 in DIA and ≥ 1 in DEL"; M2 "storage contexts written" → "accesses it in the key's access mode" (written / read / written_or_read); citation fixed to §2.2. LayerZero mock endpoints: "OFT ↔ OFT messages through the mock endpoints are … interactions between the two OFT accounts" |
| **M3** FPR definition | prereg §3.6 | "false if it matches no seed … **and** it also reproduces on the twin" (empty branch) and ratio gate `FPR_C ≤ FPR_B` → classes TP, **FP-CTRL**, **FP-TWIN** (C-TWIN failures **are** false positives), exclusions listed, formula `FPR_a(S) = (FP-CTRL + FP-TWIN) / (TP + FP-CTRL + FP-TWIN)`, fixed cap `≤ 0.10` per set |
| **M4** no adjudication for genuine bugs in controls | prereg §3.6 ("Adjudication"), §4.1; plan §7 | — → adjudicator session (not development, not the evaluator or judge, blind), standard "a concrete loss … or the attacker performs a privileged state change", counting strict with a labelled sensitivity figure (see conflict K1) |
| **M5** no bundle verification, no defect rule | prereg §2.7 (V1–V12, exclusion rule, validity), §2.8 step 4 (validator and output hashes in commitment), §3.10 rows 1 and 6, §4.2 step 3; plan S0 | — → validator at sealing and again by the evaluator before any arm; "set invalid below minimum n" = INCONCLUSIVE rows |
| **M6** seed masking and non-independence | prereg §2.3 (≤ 3 per protocol, ≥ 8 / ≥ 10 protocols), §2.4 (composable fixes), §2.7 V5, §3.7 (clustered intervals), §3.11 | "seeded protocols ≥ 4" → "≥ 8" (S1), "≥ 10" (S2); V5: "with every **other** seed … fixed, the exploit still passes; with **only its own** fix applied, it fails" |
| **M7** A3 confounded by budget | prereg §3.5 (arm P), §3.9 A3; plan §3.3, §5 | "A3 \|Δ_confirm ∪ Δ_localise\| ≥ 1 on S1 **and** ≥ 1 on S2" → "`\|A(S1)\| + \|A(S2)\| ≥ 2` (pooled)" with `Δ = T_C \ (T_X ∪ T_P ∪ ⋃_e T_e)` |
| **M8** attacker model and cheatcodes | prereg §2.6 (new); §3.1 items 3–4 (C-HONEST = attacker calls removed; C-ALLOW); plan §3.2, §3.4 | "replaced by honest equivalents" → "with **every attacker call removed** … there are no 'honest equivalents'"; allowlist and forbidden list (no `deal`/`etch`/`store`/`mockCall` to protocol state; test doubles only through enumerated operations); `attacker_privileges` in the key (see conflict K8) |
| **M9** templates wrong as stated | plan S3 ("before S3a (mandatory)", G-TR), §3.1 (R1, D2, B3, X2, G1, K4 withdrawn, generator C-QUAL), D set widened; prereg §3.1 item 3, §3.2 table, §6 | "R1 … only through a call made by that role's admin" → "… **or by a member renouncing its own role**"; B3 adds "**in-flight** amounts"; X2 adds "**plus amounts credited to fee recipients or third parties**"; G1 "Σ balances" → "over **every holder seen in `Transfer` logs**"; D2 namespaces derived by code or `not_applicable`; "K4 is withdrawn from v1"; review optional → **mandatory** |
| **M10** budgets infeasible, wall-time kills | plan §3.3 (rewritten), §6 machine-time column; prereg §4.2 step 5 | "10 min per seed … 45 min … 12 h compute" → "**No wall-clock budget.** Results depend only on runs, depth and seeds"; broad 512 × 128 × 3 seeds, targeted 256 × 64, ≤ 16 per instance in a deterministic priority order; restart-once rule, `wall_killed`, `compute_limited` flag; arithmetic redone (≈ 13–20 h S1, 15–23 h S2, ASSUMPTION 1,000 calls/s); evaluator crash restart rule |
| **M11** author transcript reachable | plan §13 (new), S0 (G-ISO), §10; prereg §2.1, §2.8 (canaries), §2.10, §4.0, §4.1 | "a separate cloud session … transcript … persists … Mitigations: … instructions forbid reading" → isolated environment (I-B owner machine or I-A separate account), canaries, V-I1–V-I5 including canary grep and tool-call audit recorded in `FREEZE.json`; evaluator, judge and adjudicator also isolated; deletion alternative with residual risks (plan §13.4) |
| **M12** A4 is memoisation | prereg §1 H5, §3.8; plan §0, S5L, §5.1 | "Learning. LR1–LR5" → "**Exact-key reuse verified** … cache correctness … does **not** support any claim of learning"; LR3 "≤ 25% of run 1's and of run 2c's … ≥ 40% fewer than run 1's" → "against run 2c only … ≤ 25% … ≤ 50% … ≤ 60%"; LR2 `N_h(2c) = 0` → `not_applicable` |
| **M13** baseline and packaging fairness | prereg §2.5 (packaging contract, equal acquisition limits, EX01), §3.7 coverage, §3.9 A1-S2cov, §3.10 row 7, §3.3 (NP excludes B-uncompiled instances); plan S0 (c), S5 | — → "≤ 24 dependencies, nesting depth ≤ 2, every file ≤ 1 MiB … implicit remapping … **F must accept exactly the same inputs**"; per-arm coverage reported; below 90% baseline coverage "NOT ACCEPTED (comparison uninformative)" |
| **M14** hierarchy and decision table | prereg §1 (H1 on arm C, H1x), §3.7 (secondaries), §3.9, §3.10, §3.11 | — → complete decision table (rows 0–12); "S2 stays sealed" after any S1 failure; `R_X`, `R_x,C(S2)` and pooled cross-contract recall declared secondaries |

## 4. Minor findings

| finding | section | old → new |
|---|---|---|
| twin compile-failure loophole | prereg §2.4 (ABI-preserving fixes), §2.7 V6, §3.1 item 6 | "fails to compile or deploy on the twin … counts as no violation" → "a compile/deploy/run error on the partner is a **C-TWIN failure**" |
| normalised forge output hashing | prereg §3.1 item 4 | "identical forge output hashes" → canonical JSON of name, status, reason, counterexample, decoded logs; durations removed; paths `<root>` |
| deterministic bipartite matching | prereg §3.2 "Assignment" | "Ties … seeds by `seed_id` order, then claims by record id" → maximum cardinality, then lexicographically smallest sorted seed list, then claim ids |
| M3 calls top-level vs anywhere | prereg §3.2 M3, §2.4 | → "**at any call depth** (CALL or DELEGATECALL)"; `F_ess` external or public only |
| A1 re-run protocol selection | prereg §3.9 A1-R | "chosen by sha256(F ‖ bundle hash)" → exact index formula over re-blinded ids |
| deletion wording | prereg §2.8 step 5 | "The author deletes its plaintext" → "`rm -rf` … is a courtesy; **the control is destruction of the author container**" |
| key delivery direct only | prereg §2.9 | "or, if it must pass through the coordinator, the coordinator forwards it unread" → "never passes through the coordinator … (no fallback)" |
| evaluator brief frozen and hashed | prereg §4.0, §4.1 | → brief hashes (evaluator, judge, adjudicator) in `FREEZE.json` |
| evaluator hand-checks every match | prereg §3.2 "Hand-check" | → hand-check, removal only |
| control sample-size bound | prereg §3.6 | → `1 − 0.05^(1/k)`: 17.1% / 22.1% (S1), 15.3% / 19.3% (S2), 8.4% / 10.9% (pooled) |
| seed difficulty strata | prereg §2.4 `difficulty`, §3.7 | → easy / medium / hard with definitions; reported |

## 5. Safety items

| item | section |
|---|---|
| target text is data; no outbound tools for author and evaluator sessions | prereg §2.1, §4.1; plan §8, §13.1, V-I1 |
| inline `forge-config:` cannot change ffi, fs, fuzz seed, runs or depth | prereg §2.5 (forbidden), §2.7 V10, §4.0 (refusal test in `FREEZE.json`); plan S3 tests |
| `forge test` only; never `forge script`, `--broadcast`, RPC flags | prereg §2.5; plan §8 |
| no-seccomp recorded as a limit | prereg §2.10; plan RK21 |
| assert zero AI spend | plan §6 ("budget ledger is unchanged before and after") |
| migration scripts refuse non-disposable database URLs | plan §8 |
| generated, not copied, `vm.setEnv` values | prereg §2.6; plan §8 |

## 6. Reconciled counts (D3a)

| | S1 | S2 |
|---|---|---|
| seeds | ≥ 18 | ≥ 30 |
| seeded protocols (≤ 3 seeds each) | ≥ 8 | ≥ 10 = ⌈30/3⌉ |
| cross-contract seeds (M1 definition) | ≥ 9, ≥ 1 in OFT, XACC, PRIV | ≥ 15, same |
| `cross_code` seeds | ≥ 2 (DIA, DEL) | ≥ 2 |
| matched twins | ≥ 8 | ≥ 10 |
| wholly safe protocols | ≥ 4 | ≥ 4 |
| dummy partners | ≥ 4 | ≥ 4 |
| safe-control instances | ≥ 16 | ≥ 18 |
| total instances | ≥ 24 | ≥ 28 |

Every category minimum is satisfiable (prereg §2.3). Authoring margins (not thresholds): S1 ≥ 21 seeds on ≥ 9 protocols; S2 ≥ 33 on
≥ 11; ≥ 5 wholly safe each.

## 7. Conflicts needing owner decision

Each is provisionally resolved in the draft as stated; none is resolved silently. The owner confirms or chooses otherwise before G0.

| id | conflict | provisional resolution in the draft | owner options |
|---|---|---|---|
| **K1** | D1 ("the judge … can NEVER excuse a false alarm on a safe control") versus M4 ("preregistered adjudication for unintended bugs in safe protocols"). If an adjudicator confirms a genuine unintended defect in a safe control, either the control gate is failed by a benchmark defect, or someone has excused a control alarm | **strict**: the candidate still counts in A2 and in the FP cap; the adjudication only labels it "benchmark defect" in the report and stop-rule attribution and produces a labelled sensitivity figure (prereg §3.6) | (a) keep strict (recommended: honours D1 literally); (b) exclude an adjudicated control instance and its partner from the control set, provided the floors of §2.3 still hold |
| **K2** | D4 (a separate account) versus D5's "no paid services": a separate claude.ai account may need a paid seat | recommend **I-B**, an isolated VM on an owner machine under the existing subscription (plan §13.1); its isolation from cloud session listings is an ASSUMPTION checked by V-I2 | (a) I-B; (b) I-A with an explicitly approved paid seat; (c) the deletion alternative (plan §13.4) with its residual risks |
| **K3** | D3's "≥ 4 S2 seeds not even pointed at" is a threshold whose attainability depends on the baseline's output, which nobody controls. The owner's definition ("identified the class") was made precise in the baseline's favour (engine classes map to **sets** of property classes; any tier-1 hypothesis counts, whatever its later status), which makes `NP_B` smaller | kept as decided; if `\|NP_B(S2)\| < 4` the gate cannot pass, and that is reported (prereg §3.11, plan RK2) | (a) keep; (b) define "identified" more narrowly (for example only hypotheses that survived their validators), which would enlarge `NP_B` and favour arm C |
| **K4** | D3 "S2 ≥ 30 seeds across ≥ 8 protocols" with "≤ 3 seeds per protocol" | arithmetic: ≥ 10 seeded protocols are required, so "≥ 8" does not bind on S2; at exactly 10 every protocol carries exactly 3 seeds | confirm ≥ 10 (no alternative unless the per-protocol cap changes) |
| **K5** | D5's 2.6–4.6M versus the larger benchmark (≥ 52 instances), the mandatory review, the judge and adjudicator sessions and the placebo: the estimate fits only if authoring averages roughly 15–23k tokens per instance; the optional Fable reviews would exceed 4.6M (up to 4.84M) | optional reviews excluded from the total and need the owner's yes; per-step and cumulative ceilings stop and report | (a) as drafted; (b) fund the optional reviews by lowering other ceilings; (c) raise the ceiling explicitly |
| **K6** | D3's FP cap (≤ 10%) versus D1's zero tolerance on controls: any FP-CTRL already fails A2, so the cap binds only FP-TWIN, and below 9 true positives it allows no false positive at all | as drafted; granularity stated (prereg §3.6) | confirm, or set the cap's numerator to FP-TWIN only (same effect, clearer) |
| **K7** | D3's A3 pooled ≥ 2 versus the rule that S2 stays sealed after an S1 failure | no inconsistency: A3 matters only when S1 passes; pooled allows 2 + 0 | confirm |
| **K8** | M8's allowlist ("no `deal`/`etch` … writes to protocol state") versus the frozen baseline: `registry.ts` `CHEATCODE_ALLOW` includes `deal` and `etch` (CONFIRMED), and baseline code cannot change. If baseline templates use them beyond setUp funding of actors or probe deployment, their candidates become allowlist violations, weakening arm B. Not checked here (documents only) | the same allowlist applied to every arm; `deal` of native ETH to actor EOAs and `etch` to non-protocol addresses allowed in setUp only (prereg §2.6) | (a) as drafted, with a check at S0 of how baseline templates use `deal`/`etch` (reported before G0 freeze is final); (b) exempt arm B's setUp entirely |
| **K9** | M13 "equivalent acquisition limits" constrains development: F may not change acquisition limits, although S1 (memory core) touches acquisition-adjacent code | F must accept exactly the inputs `88031fc` accepts; compared at G5 | confirm |

## 8. What did not change

The category list; the class vocabulary; the USX deployment definition and its 12/15 threshold; Option A key custody; the sandbox;
the out-of-scope list (extended by the knowledge-library exclusion); the full plan `system-understanding-plan.md` (not edited).
