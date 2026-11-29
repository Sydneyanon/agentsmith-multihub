# Independent review 1 of the USX vertical-slice preregistration and plan (at 6844a7c)

Reviewer: an independent Fable 5.2 session (read-only; nothing run; no held-out corpus read), requested by the owner. Recorded verbatim
in substance by the coordinator; finding IDs are the reviewer's. Owner decisions on these findings are recorded in the change log of
the revised preregistration.

**Verdict:** NOT sound to freeze as written. Sound once the four critical findings are fixed and the major ones fixed or accepted.

## Critical
- **C1. The baseline cannot produce tier-2 claims on this benchmark**, so "+30 points" reduces to "arm C recall >= 30%".
  `template-author.ts:91,97,137` refuses constructors and anchors with parameters; usx-investigation-1 recorded 0 tier-2 and "the three
  templates fit nothing in scope"; M2 makes a single-contract harness unable to match cross-contract seeds. R_B ~ 0, c = 0 by
  construction, so McNemar is automatically satisfied (b=6, c=0, p=1/64). S2's bar (30% absolute) is weaker than S1's (50%). Section
  2.5's "a baseline that sees the same table" is wrong (code frozen at 88031fc cannot use the table). Fix: state expected R_B; add a
  baseline-reachable comparison (seeds in T_C \ L_B, not even localised by the baseline) with a threshold on S2, plus tier-1 noise;
  raise the S2 absolute floor to match S1; name the primary endpoint honestly.
- **C2. Recipe/actor/role/invariant-binding provenance for sealed protocols is undefined.** Templates X1, V3, R3 and applicability
  depend on recipe content. Author-written leaks the oracle; evaluator/LLM-filled is an unblinded degree of freedom; code-at-F
  derivation is never exercised before freeze (USX uses the human path). Fix: preregister one path: recipe derived by code at F from the
  author's deployment script plus a neutral public-schema facts file (actors, roles, honest operations, no relations), identical for a
  protocol and its twin; zero evaluator or LLM input; derivation failure is a recorded outcome; the D set uses the same automatic path.
- **C3. Judged matches and owner strikes are post-hoc decisions on the primary endpoint.** Property classes overlap; authors pick one
  class blind to the template->class table; mismatches resolved after opening the key; owner strikes after totals. Fix: key lists a SET
  of acceptable classes per seed, fixed before sealing (M4 = membership); primary endpoint uses strict matches only; judged figures are a
  labelled sensitivity analysis; remove the owner strike or make it blind to totals and arm.
- **C4. Twin pairing breaks blinding and the control gate.** Pair diffs reveal the fix set; unpaired protocols are identifiable as
  wholly safe; plan 3.4 has the engine run C-TWIN (engine receives pairings); subjective item 6 gates tier 2 so a judge can void a false
  claim on a control. Fix: engines never receive pairings; each protocol runs in isolation; C-TWIN run by the evaluator harness after
  all arms; item 6 judged before C-TWIN on re-blinded ids; wholly safe protocols get dummy pairs; the clean-controls gate counts
  mechanical candidates (items 1-4) on controls; the judge may remove credit but never excuse a control violation.

## Major
- **M1. Cross-contract definition satisfied by almost any value-moving bug** (the protocol token counts as a second account; condition
  3 trivially true). Fix: standard token-ledger writes via transfer/mint/burn do not count unless the token is in C_root; require
  C_root and C_victim to span two protocol accounts, or the exploit fails when the other account is replaced by a spec-conformant stub.
- **M2. Other definition gaps:** OFT interactions via a mock endpoint (say test-double-mediated interactions count); attacker-deployed
  and factory-created contracts unclassified; beacon/ProxyAdmin and view/oracle root causes cannot satisfy write-only M2 (use "written
  or read, as the key specifies per account"); ">=1 cross-contract in each of DIA, DEL" conflicts with the new definition (natural
  DIA/DEL bugs are cross_code); add `code_units_essential`; M2 cites §2.1 but the terms are in §2.2.
- **M3. FPR definition:** an empty branch ("matches no seed and reproduces on the twin" cannot be tier 2); candidates killed by C-TWIN
  vanish though on real targets they are the false positives; seed-related unmatched claims dilute the denominator; gate vacuous if
  FPR_B = 1. Fix: count candidates passing items 1-4 but failing C-TWIN as false positives, per arm; replace the ratio gate with an
  absolute cap bounded above by the baseline's.
- **M4. Zero tolerance on controls with no adjudication for genuine unintended bugs in "safe" code.** Fix: preregister who decides (not
  development, preferably not the same evaluator), the standard (a concrete exploit with loss by an unprivileged actor), and how such
  cases are counted.
- **M5. No bundle verification before development, no defect rule at S6.** Fix: a mechanical pre-seal validator in the author sandbox
  (counts, exploit pass/fail, offline compile, comment hygiene, twin diff = recorded fixes) with its output hash in the commitment; a
  first evaluator step re-validating exploits before any arm, with a frozen exclusion rule and "set invalid below minimum n".
- **M6. Seed masking and non-independence** (~5 seeds per protocol; forge reports one counterexample per invariant; the twin fixes all
  seeds at once; within-protocol seeds share fate). Fix: each exploit passes with all other seeds fixed and fails with only its own fix;
  >=8 protocols with <=3 seeds each; report a protocol-clustered sensitivity analysis.
- **M7. A3 confounded by budget and randomness.** Fix: a budget-matched placebo arm (X plus the same number of extra campaigns,
  untargeted or randomly targeted); define the combination effect against it; consider a threshold above 1.
- **M8. Attacker model, honest set and cheatcode limits not preregistered.** "Honest equivalents" undefined; privileged calls in
  tier-2 sequences unaddressed; the existing allowlist (`registry.ts` CHEATCODE_ALLOW) includes `deal`, `etch`, `load`; no rule against
  `vm.store`/`vm.etch`/`vm.mockCall` or direct calls to test doubles. Fix: freeze an actor and privilege model and in-scope environment
  manipulation; an allowlist with no write to protocol code, storage or balance except through calls; test doubles callable only through
  enumerated handler operations; a mechanical evaluator check; the same threat model given to authors (`attacker_privileges` in the key).
- **M9. Several v1 templates wrong as stated** (R1 vs renounceRole; D2 vs namespaced storage; B3 vs in-flight messages; X2 vs fees;
  G1/aggregate invariants vs contract-held, burned and fee balances; K4 single formula); non-template invariants have no C-QUAL. Fix:
  correct before G3 with a MANDATORY independent review; define C-QUAL or tier-2 ineligibility for non-template sources; widen the D set.
- **M10. Budgets infeasible and hardware-dependent** (~45 min x >=10 protocols for arm C alone; >12 h per set with all arms; wall-time
  kills break reproducibility; depth 100 likely too shallow). Fix: budget in runs and depth only; wall caps as safety margins with kills
  counted; deterministic priority order for targeted campaigns; redo the arithmetic; evaluator crash restart rules.
- **M11. Author transcript reachable during development** (G-SEAL precedes S1-S5; session-reading tools exist; evaluator transcripts
  hold plaintext and the key). Fix: author sessions under a separate account or owner machine, or deleted by the owner at G-SEAL;
  development sessions without session-reading tools; unique canary strings in every case with a mechanical grep of the repository,
  database and development transcripts recorded in FREEZE.json; an audit of development tool calls for foreign session ids.
- **M12. A4 "learning" is exact-key memoisation.** Fix: rename it "exact-key reuse verified"; compare every token and wall figure
  against run 2c only; define the N_h = 0 case; do not let A4 support a learning claim; optionally one behavioural measure.
- **M13. Baseline and packaging fairness.** Authors not told the acquisition limits (24 dependencies, depth 2, 1 MiB blob, implicit
  forge-std remapping, vendored offline dependencies); the author cannot build the tools image without repository tooling. Fix: a public
  packaging contract plus one unsealed example protocol proven through both 88031fc and F; report per-arm compile and deploy coverage;
  declare the comparison uninformative below a stated coverage.
- **M14. Hierarchy and decision table.** Acceptance is a conjunction of ~8 gates (power loss): at true recall 50%, P(S1 R>=0.5) ~ 0.59,
  P(R_x>=0.5, n_x=9) = 0.5; at 40%, S2 passes ~87%, S1 ~26%. No rule for S2 after S1 fails; H1 worded for arm X but gated on arm C;
  "especially cross-contract" has no S2 test. Fix: a frozen decision table for every S1/S2 combination; a rule for S2 after S1 failure;
  arm X recall reported and H1 aligned; R_x on S2 and pooled as declared secondaries.

## Minor
Twin compile failure loophole (require ABI-preserving fixes); define normalised forge output hashing; specify the deterministic
bipartite matching (e.g. lexicographically smallest matched seed set); M3 "calls" top-level vs anywhere; A1 re-run protocol selection
rule; deletion wording (container destruction is the real control); key delivery: direct owner->evaluator only; freeze and hash the
evaluator brief in FREEZE.json; evaluator hand-checks every match; state the control sample-size bound (~22-25% per-protocol); record
seed difficulty strata.

## Safety
The sandbox is adequate. Add: treat all target text as data (prompt injection) and give author and evaluator sessions no outbound
tools; verify inline `forge-config:` annotations cannot change ffi, fs permissions, fuzz seed, runs or depth (record in FREEZE.json);
`forge test` only, never `forge script`, `--broadcast` or RPC flags; record no-seccomp as a limit; assert zero AI spend; the migration
script refuses non-disposable database URLs; generated (not copied) `vm.setEnv` values.

## Threshold proposals (owner decided; see change log)
S2 absolute floor >= 0.50 plus |T_C \ L_B| >= 4; pooled S1+S2 secondary; S2 >= 30 seeds across >= 8 protocols, <= 3-4 per protocol;
>= 50% cross-contract after the M1 fix, with ">=1 cross-contract in OFT, XACC, PRIV" and ">=1 cross_code in DIA, DEL"; >= 4 wholly
safe protocols per set; an absolute FPR cap (e.g. <= 10% of candidates) bounded by the baseline's; A3 Delta vs placebo >= 2 pooled;
LR3 against 2c only; budgets in runs and depth.

## Could not assess
Forge 1.5.1 behaviour (inline config, invariant determinism, shrinking, setEnv, JSON byte-stability); whether the acquisition path at
88031fc can ingest the bundles; which session-reading tools sessions will have; real budget hit rates; the scorer, class table,
template bodies, honest handlers and D set (not yet written).
