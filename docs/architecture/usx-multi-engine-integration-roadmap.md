# USX multi-engine integration roadmap (audit + plan; no implementation)

> **Status: audit and planning only.** This document inventories the existing engines honestly, assesses APEX, and lays out a
> dependency-ordered plan to turn a *collection of tools* into *one coordinated research system*, measured. It **does not** invent new
> milestones or duplicate existing architecture — it ties the already-built memory/compile work (G1, M3A–M3E) to the cooperation model
> and measurement that already exist in `usx-vertical-slice-plan.md` §4–§5 and the APEX/Weirdness plan. Nothing here is a promotion,
> deployment, or approval to spend. Latest relevant commit: `76f9377`.
>
> **Primary sources (read, not restated):** `docs/research-runs/usx-investigation-1/README.md` (the honest multi-engine run on USX),
> `docs/architecture/usx-vertical-slice-plan.md` (S0–S7 / gates / §4 integration / §5 measurement), `docs/architecture/apex-weirdness-improvement-plan.md`
> (APEX/Weirdness assessment E-A*/E-W* and improvements AP-*/WQ-*), `docs/architecture/sentinel-plan.md`, `docs/architecture/system-understanding-plan.md`,
> `db/drafts/s1-memory-core/` (G1), `docs/research-runs/usx-vertical-slice/M3-PLAN-compile-consumption.md` (M3).

## 0. The one honest finding that frames everything

`usx-investigation-1` ran **every** engine together on the real `scroll-tech/usx-contracts` (Sherlock 273), passively. Result (README §4,
§7): on the 20 in-scope files the combined system covered **nothing beyond Slither alone**; **zero** overlaps between engines; **0**
tier-2 reproduced issues; every in-scope lead was Slither boilerplate a human dismisses in minutes. The engines ran *next to* each other,
not *with* each other. We have multiple tools; we do not yet have a multi-engine intelligence system. This roadmap's job is to build the
exchange that would let one engine's output become another's question — and to **measure** whether that exchange adds real value, rather
than assume it.

---

## 1. Current engine inventory and honest status

Legend: **Built+real** = implemented and demonstrated against real contracts; **Built** = implemented, tested on synthetic/unit only;
**Experimental** = present but quality-gated/measurement-only; **Planned** = design only, no code. "Substrate" matters for independent
verification: structural, Weirdness, the parser validators and APEX's interpreter all share the **parser** substrate (so agreement among
them is corroboration, not independent confirmation); Slither is **Slither IR**; Foundry is **EVM execution**.

| # | Engine | Status | Substrate | Independent or connected | Receives | Produces |
|---|--------|--------|-----------|--------------------------|----------|----------|
| 1 | **Structural Analysis** (`apps/api/src/analysis/solidity/*`, step `investigate_target`/`analyze_structure`) | Built+real, **FROZEN at `88031fc`** (byte-identical; `eval/verify-frozen.sh`) | parser | Independent producer; its leads feed lead-keys + reproduction | sealed snapshot sources, shared model | tier-1 hypotheses + `lead_keys` (scheme 2), evidence spans |
| 2 | **Slither 0.11.3** (`engine/tools/slither.ts`, step `slither_scan`) | Built+real (20/20 in-scope compiled on USX) | Slither IR | Independent producer; **the only engine with in-scope output on USX** | snapshot + dependency sources + remappings (+ M3-D verified profile, mechanism only) | detections → tier-1 hypotheses + lead keys |
| 3 | **APEX shadow** (`apps/api/src/apex/shadow-*.ts`) | **Experimental, measurement-only** (never evidence); explored **2/15** deployable contracts on USX | parser | Shadow: reads sources, writes a record; **nothing is sent to it; its record is read as-is** | in-scope sources only (E-A1), **no dependency code** | a shadow record: explored/abstained per contract, `ShadowCandidate`s (0 on USX), coverage counts |
| 4 | **Foundry / Forge 1.5.1** (`engine/tools/foundry.ts`, template reproducer `engine/reproduction/*`, step `foundry_validate`) | Built+real (sandboxed; M3-C verified-profile path real-executed, commit `76f9377`) | EVM execution | Evaluator: runs on others' leads whose class fits a preregistered template | a harness + snapshot (+ M3-C verified profile) | `supports`/`weakens`/`inconclusive` evaluations, raw output blobs |
| 5 | **Weirdness v0** (`engine/weirdness/{steps,rules}.ts`) | **Experimental** (quality-gated); 0 in-scope questions on USX | parser | Semi-independent; shares the re-derived shared model | shared model + dependency manifest | comparative "questions" (W1–W5a), scored separately |
| 6 | **Execution Validators** (capability `agentsmith-execution-validators`, step `challenge_target`; parser, in `analysis/solidity`) | Built | parser | **Challenge-only**: challenges others' leads where a validator exists for the class | a lead + its class | a challenge verdict; on USX 15/15 gave no verdict (inconclusive / no-validator) |
| 7 | **Shared protocol model & memory** (`analysis/solidity/shared-model.ts`, `research-state.ts`, G1 drafts `db/drafts/s1-memory-core/`, `research-compile-context.ts`) | Model Built; **G1 memory core = draft-only** (chunked blobs 0024, compile profiles 0025, recipes 0026, snapshot→profile link 0027) | — | Shared substrate everything reads | sealed sources + dependency manifest | the shared model; content-addressed blobs/profiles/recipes (disposable DBs only) |
| 8 | **Hypothesis exchange & research decision records** (`research-state.ts` lead keys, `hypothesis_evidence`, `hypothesis_derivations`, `lead-identity.ts`, `engine/decisions.ts`) | Partially built: lead keys, evidence spans, investigation view, decision/coverage records exist; **the cross-engine linker (`localises`/`explains`) is Planned** | — | The rails exchange would travel on | hypotheses + evaluations | investigations, derivations, decision/coverage/outcome records |
| 9 | **Sentinel & performance measurement** (`research_effort` table exists; `sentinel-plan.md`) | **Planned** (no `sentinel` code); per-step effort/tokens are recorded, but no engine-contribution learning exists | — | — | — | (planned) which engine/combination earned useful discoveries |

**What has been demonstrated against real contracts (not inflated):** acquisition + 24 pinned dependencies with provenance (C3); correct
pinned compilation of all 20 in-scope files; real sandboxed Slither; correct scope labelling; the three tiers kept apart; and, new since
the investigation, **real forge 1.5.1 and real Slither 0.11.3 compiling from the same stored verified compile profile** (M3-C/M3-D, commit
`76f9377`). **What has not:** any engine producing a reproduced (tier-2) issue on USX; any cross-engine corroboration; any multi-contract
execution; APEX exploring more than 2/15 contracts.

---

## 2. APEX assessment (particular attention; nothing inflated)

**Observed coverage on USX (`apex-shadow.json`, investigation README §2, erratum E1):** APEX explored **2 of 15 deployable contracts**
(the two Treasury facets), reached **6 of 93 statements**, and completed **0 of 9 entry points**. Of 15 contracts: 2 explored, **7
`abstained_at_deployment`**, **6 `no_entry_points`**. It produced **0 candidates** and **0 would-be hypotheses**; its value was as a
*measurement of blind spots*, not as a finder.

**Why (root causes, each cited in `apex-weirdness-improvement-plan.md` §1.1):**
- **No dependency/inherited code reaches APEX** (E-A1, `apex/shadow-step.ts` filters to in-scope paths). So OpenZeppelin `_disableInitializers`,
  `AccessControl._grantRole`, `ERC4626`, and all LayerZero/OFT surface are invisible → `abstained_at_deployment` or `no_entry_points`.
- **Diamond storage** (E-A4): both explored facets abstain on every entry point at `_getStorage().x`; structs/hashing/assembly are
  unsupported features. No selector/facet table exists (E-A15; proxy/diamond are only syntactic markers).
- **No deployment/proxy context** (E-A15, and investigation §8.3): APEX has no recipe for proxies, initializer args, role grants, or the
  diamond facet→selector table, so it cannot stand contracts up to explore them.
- **Shared model unavailable to the APEX child** on large protocols (E-A13: the 1.9 MB model exceeded the 1 MiB blob limit — **the exact
  gap G1's chunked blobs (draft 0024) were built to close**).
- **Fidelity gaps** (E-A9 no re-entering attacker; E-A10 silent variable shadowing produced a false profit path Foundry rejected) — these
  are *soundness* risks the fidelity gate must name before any APEX output could ever be more than measurement.

**Assessment of the specific questions asked:**
- *Full protocol visibility:* **No** — in-scope sources only.
- *Deployment & inheritance context:* **No** — no recipe, no inherited code.
- *OpenZeppelin / inherited handling:* **No** — abstains on every inherited guard.
- *Cross-contract relationships:* **No** — one contract at a time.
- *Entry-point discovery:* Present but 0/9 completed on USX (blocked by diamond storage + deployment).
- *Diamond/facet handling:* **No** — abstains on `_getStorage()`.
- *Why it abstains:* honestly, by design — it refuses to model what it cannot see (good: no false claims from unmodelled constructs), but
  the *scope* of what it cannot see is almost everything on a modern protocol.
- *Can its findings feed Slither/Foundry for independent verification?* **Partially, by design:** today APEX is shadow-only and nothing is
  sent to it, but its `ShadowCandidate`s are *designed* to become invariant candidates (slice §4.1: `source apex`, counterexample
  sequences seed campaigns) which Foundry (EVM substrate) can then reproduce independently. That path is **Planned, not built**, and
  on USX APEX produced zero candidates, so there was nothing to pass.

**Concrete improvements (already designed as AP-0…AP-10 in `apex-weirdness-improvement-plan.md`; do not change APEX yet):** honest
abstention taxonomy (AP-0); dependency sources in APEX's index (AP-1 = A1); shared model by hash via G1 chunked blobs (AP-2 = A2, now
*unblocked* by draft 0024); pinned semantic summaries for OZ primitives (AP-3); proxy-context deployment (AP-4); named storage regions /
diamond + recipe facet table (AP-5); recipe-driven multi-contract world (AP-6, depends on the S2 deployment recipe); actor/permission
model from evidence (AP-7); close shadowing + re-entering-attacker fidelity gaps (AP-8); would-be claims → replayable invariant candidates
(AP-9); whole-protocol map + abstention-driven work queue (AP-10). **All APEX changes are out of the vertical slice and require an
independent preregistered review before they count as anything but shadow measurement.**

---

## 3. Proposed engine cooperation architecture

The cooperation model **already exists as design** in `usx-vertical-slice-plan.md` §4; this section states it in the five required terms
and marks build status. The guiding rule (binding): **no engine simply repeats another's analysis, and any engine may challenge another's
claim rather than accept it.** Corroboration within the parser substrate is labelled as corroboration, never as independent confirmation.

**The five distinct relationships (do not conflate them):**
1. **Shared information** — every engine receives the *same* verified protocol context: sealed sources, dependency sources + usable
   remappings, the shared model (by hash), and the verified **compile profile** + (future) **deployment recipe**. *Built:* compile profile
   + context loader (M3A/B), forge+Slither consuming it (M3C/D). *Not shared context, but a repeat:* re-running the same detector on the
   same code. The difference is the point of the whole effort.
2. **Independent analysis** — each engine analyses on its **own substrate** and records its own hypotheses with lead keys. Independence is
   preserved by substrate: a parser-engine agreeing with another parser-engine is *not* independent confirmation; a Foundry (EVM) or
   Slither (IR) agreement with a parser hypothesis is. *Built.*
3. **Hypothesis transfer** — one engine's output becomes another's *question*, via the **frozen mapping table** (§4.1): Slither
   `reentrancy-*`/`arbitrary-send`/access-control/initializer classes, Weirdness W1–W3, and APEX `ShadowCandidate`s map to targeted
   invariant/test candidates; any class without a mapping records `no_mapping` (never silently dropped). *Planned* (the invariant engine
   that consumes the transfer is S3, unbuilt).
4. **Reproduction** — Foundry reproduces a transferred hypothesis or an invariant **against deployed/compiled bytecode**, with a control,
   on the EVM substrate. This is the only path to tier-2. *Built as a mechanism (M3C real-executed); blocked on USX today* by: no
   multi-contract deployment recipe, templates fitting nothing in scope, and parameterized constructors (investigation §6).
5. **Human adjudication** — only the owner promotes a tier-2 technical issue to a tier-3 bounty-ready candidate; the system never
   self-promotes. A durable per-lead-key triage verdict is a *memory gap* (investigation §8.5) to be closed. *Partially built* (decision
   records exist; durable triage memory does not).

**Violations → questions back to the other engines** (§4.2): each invariant violation is written as a hypothesis anchored at the breaking
call; a new deterministic **linker** relates it to existing static hypotheses on the same function (`localises` when same contract+function;
`explains` when mechanism tokens also overlap). Parser validators and template reproduction then challenge it (disclosed as same-substrate
corroboration). **The linker is Planned, not built** (E-S4).

**Stage order of a combined run** (§4.3, extends the investigation's order): acquisition → structural → Slither → APEX shadow → Weirdness →
template reproduction → **recipe validation → invariant registration → campaigns → tier-2 procedure → linker + challenges**. Exactly one
exchange round in each direction (bounds cost, keeps the ablation clean). The last five stages are unbuilt (S2–S4).

---

## 4. Remaining M3 work (compile-context consumption)

M3 turns the shared compile profile into *use* by each engine. Current state and what is dev-safe vs needs approval:

| M3 item | State | Dev-safe now? | Notes / boundary |
|---|---|---|---|
| M3A record+link profile (draft 0027) | **Done** (A) | — | disposable DBs |
| M3B verified loader `loadVerifiedCompileContext` | **Done** (B) | — | distinct typed failures; no fallback |
| M3C Forge mechanism + **dev-only caller** (`engine/reproduction/steps.ts`) + real exec | **Done** (C, `76f9377`) | — | behaviour-preserving; E-ALLOW untouched |
| M3D Slither mechanism (`runSlither` `compile`, `slitherSolcPlan`) + real exec | **Done** (D, `76f9377`) | — | no caller wired |
| **M3E Foundry templates / `compileTarget`** | **Not started** | **Yes, dev-only** | extend `CompileContext` to carry the verified profile; source `compileContextOfRun` from the stored profile. Touches `engine/reproduction/run-template.ts` + `reproduction/steps.ts` (both dev-only, excluded from the production build). **Do not start without separate approval** (owner reserved E). |
| **Production/attended Forge caller** (`engine/reproduction.ts`) | Not wired | **No** — production-built | Needs separate approval; additive + guarded like M3C. |
| **Production Slither caller** (`engine/steps.ts` `slither_scan`) | Not wired | **No** — production-built | Needs separate approval. |
| Acquisition-side profile recording (`recordCompileProfileForRun` into the acquisition flow) | Not wired | **No** — production path | Required so *new* runs record a profile; production change → approval. |
| **Frozen detection engine** (`analysis/solidity/*`, incl. the parser Slither-lead path) | Off limits | **No** | Do not modify without explicit approval. |
| **E-ALLOW + its hash-pinned enforcer** | Off limits | **No** | Never modify. Its `generatedFoundryToml`/`instanceCompilerSettings` are the benchmark boundary. |

**Safe-to-complete in development now (with approval, dev-only):** M3E (Foundry templates), since `reproduction/**` is excluded from the
production build. **Requires separate approval (production or frozen):** the two production callers, acquisition-side recording, and any
touch of `analysis/solidity` or E-ALLOW. The documented temporary backward-compat policy (pragma path until an engine is migrated, guarded
on the draft table existing) and its removal condition stay in force (`db/drafts/s1-memory-core/README.md`).

---

## 5. Dependency-ordered integration roadmap

This maps the existing milestones (`usx-vertical-slice-plan.md` S0–S7, the APEX plan AP-*, `sentinel-plan.md`) to a build order. **Already
complete is marked so, to avoid rebuilding.** Nothing here is approved to build; each item still needs the owner's go-ahead, and the
sealed/Option-B/G-SEAL items remain paused.

**Tier 0 — foundation (DONE, do not rebuild):** C3 acquisition + dependency resolution (real); Structural (frozen `88031fc`); Slither real;
Foundry template reproducer real; APEX shadow (measurement); Weirdness v0; parser validators; **G1 memory core drafts (0024–0027)**;
**M3A/M3B/M3C/M3D** compile-context + real forge/Slither execution.

**Increment ordering (each: Objective · Dependencies · Files/modules · Tests & acceptance · Evidence of completion · Risks/boundaries):**

### I1 — M3E: Foundry templates compile from the verified profile *(dev-only; smallest next step)*
- **Objective.** `compileTarget`/`compileContextOfRun` source compiler settings from the stored verified profile, closing the last M3 engine.
- **Dependencies.** M3B/M3C (done). **Deps:** none new.
- **Files.** `engine/reproduction/run-template.ts` (extend `CompileContext` to carry the profile), `engine/reproduction/steps.ts` (source from the profile), new adapter reuse of `engine/verified-compile.ts`. All dev-only (excluded from prod build).
- **Tests & acceptance.** Both DB modes: `compileTarget` uses the recorded solc/via-IR/optimizer/evm/remappings; a missing/tampered/unsupported profile fails with the typed error; existing reproduction integration tests stay green; a real-image test compiles a target with the recorded profile.
- **Evidence.** Green tests (owner + restricted), real compile of a target via the profile, scope diff shows only `reproduction/**`.
- **Risks/boundaries.** Could change reproduction outputs; guarded/additive; no production or frozen change; E-ALLOW untouched.

### I2 — Consistency + failure suites across forge, Slither, templates *(dev-only)*
- **Objective.** Prove all three engine paths receive **identical** settings from one stored profile, and every failure mode is distinct.
- **Dependencies.** I1. **Files.** new integration tests only (`compile-consistency`, `compile-failures`).
- **Acceptance.** On one run with one profile, forge toml, Slither argv and `compileTarget` agree on solc/via-IR/optimizer/evm and the sorted remapping set; `profile_missing`/`profile_tampered`/`unsupported_setting` fire distinctly on each path. **Evidence.** Green both modes.
- **Risks.** None beyond test flakiness; no production change.

### I3 — S2: human-assisted USX deployment recipe + recipe validation *(split by the G-D4 boundary)*
- **Objective.** Capture and store the per-target **deployment recipe** (proxies, initializer args, role grants, diamond facet/selector table) so contracts can be stood up — the single biggest unblocker for APEX and Foundry (investigation §8.3).
- **I3a — schema + static validation (BUILT 2026-12-02; no G-D4 needed).** `apps/api/src/research-deployment-recipe-schema.ts`: a typed `UsxDeploymentRecipe` (contracts / proxies / roles / diamond facet cuts, each with slice-§2.2 provenance: `derived_from_scripts` / `human_supplied` / `synthetic_test_value` / `test_double_authored`); `validateRecipeShape` (well-formedness + reference resolution + a no-real-secret guard that rejects private-key-shaped values); function-selector derivation from a **compiled** ABI (`selectorsOfAbi`, canonical tuple expansion — verified against solc's keccak); and `validateFacetSelectors` (the declared diamond cut must equal the facets' compiled-ABI selectors, with selector-collision detection). Stored via the existing content-addressed recipe storage (draft 0026), bound to a verified compile profile. The one piece of §2.4 that needs **no deployment** — the selector→facet table from compiled code — is done; it directly addresses APEX's E-A4/E-A15 ("no selector table"). Tests: `research-deployment-recipe-schema.test.ts` (schema + selectors), `deployment-recipe.integration.test.ts` (validate+store+read bound to a profile, both DB modes), and a real-image case deriving + validating a facet's selector table from a really-compiled ABI (tuple arg). Pure module (no DB/image/compileTarget import); nothing runs USX scripts.
- **I3b — live deployment validation (DEFERRED; requires G-D4).** Execute USX's own `Deploy`/`LocalDeployTestSetup` scripts and the generated `RecipeDeploy.t.sol` **inside the existing no-network sandbox** to validate the recipe against live-deployed bytecode: `extcodehash`, initializer state (second init reverts), `hasRole`, live selector→facet, OFT peers, per-contract smoke checks (prereg §3.4 / slice §2.2 step 4). **Owner:** G-D4 is a separate, meaningful permission — not granted here. **Acceptance.** USX deploys N/15 with every human-supplied value listed; a `deployment_recipe_validations` record per run. **Boundary.** scripts run **only** in the sandbox, no network, no real keys (synthetic recorded values only), no production DB.

### I4 — APEX improvements (AP-1/AP-2 first: dependency sources + shared model by hash) *(out-of-slice; independent review)*
- **Objective.** Give APEX the dependency/inherited code and the (now chunked) shared model so it stops abstaining on inherited guards.
- **Dependencies.** G1 chunked blobs (0024, done) unblocks AP-2. **Owner:** independent preregistered APEX review (APEX stays shadow until it passes).
- **Files.** `apps/api/src/apex/*`. **Acceptance.** On USX, APEX reads OZ/LayerZero sources; explored contracts and completed entry points rise from the 2/15, 0/9 baseline — **reported as measurement, not detection**; fidelity gate updated for shadowing/re-entrant attacker (AP-8). **Evidence.** A new APEX shadow record with higher honest coverage; no new *claims* (still shadow).
- **Risks/boundaries.** Soundness (E-A10) — the fidelity gate must name every new approximation; do not loosen it. No detection-threshold change.

### I5 — S3: Foundry invariant engine v0 (multi-contract) *(needs owner; gates G-TR then G3)*
- **Objective.** The execution engine that reproduces hypotheses and tests invariants (V/K/D/B/R/G/X templates) against deployed bytecode — the core of "does execution beat code-reading".
- **Dependencies.** I3 (deployment recipe), M3E. **Owner:** mandatory independent template review (G-TR) before construction; G3 on the frozen template/table commit.
- **Files.** new invariant-engine modules; `engine/reproduction/*`; the frozen mapping table §4.1. **Acceptance (G3).** templates+tables sha256 committed; qualification table all green; **zero** mechanical candidates on the D-set controls (a candidate invokes the stop rule). **Evidence.** The frozen commit F + a clean D-set control run.
- **Risks/boundaries.** This is the largest piece; preregistration rules and the stop rule bind; E-ALLOW/C-ALLOW gates apply.

### I6 — S4: cross-engine hypothesis exchange (the linker) + minimum integration *(needs owner; gates G-ENF then G4)*
- **Objective.** Build the deterministic **linker** (`localises`/`explains`) and wire the §4.1 mapping (static+Weirdness+APEX → invariant candidates) and §4.2 (violations → hypotheses the others challenge).
- **Dependencies.** I5. **Owner:** G-ENF (AT-ENF passes, result sha recorded) before any evaluation; G4 (the 7-step hypothesis travel end-to-end on the D set).
- **Files.** new `linker` module; `hypothesis_derivations`; challenge wiring. **Acceptance (G4).** a hypothesis travels producer→mapping→campaign→violation→linker→challenge end-to-end on the D set with every record present; same-substrate corroboration labelled. **Evidence.** the recorded 7-step travel.
- **Risks/boundaries.** Must not merge distinct lead keys; corroboration-vs-independent labelling is mandatory.

### I7 — S5 + §5: combined-intelligence measurement (arms + scorer) *(needs owner; gate G5; sealed arms are Option B / G-SEAL — paused)*
- **Objective.** Run the ablation arms (B, E_e solo, X execution-only, C combined, P placebo) and the scorer that prints Δ, Δ_confirm/Δ_localise, Lost (§5).
- **Dependencies.** I6. **Owner:** the sealed-set evaluation (S6/S7) is **Option B / G-SEAL and remains paused**; the *non-sealed* USX ablation (arm C vs solo/baseline on USX) can run earlier as a dry run.
- **Acceptance.** A3: `|Δ_confirm ∪ Δ_localise| ≥ 2` pooled over the sealed sets (sealed arms only, when approved). For the USX dry run: the scorer prints every set with counts + seed ids (ids to owner only). **Evidence.** the scorer output + derivation rows.
- **Risks/boundaries.** No invented scores; baselines frozen (`88031fc`); preregistration rules preserved.

### I8 — Sentinel + evidence-based learning *(Planned; last; sentinel-plan.md)*
- **Objective.** Record which engine/combination earned useful discoveries and feed that back — only after the measurement (I7) produces real contribution data.
- **Dependencies.** I7. **Acceptance.** per-engine contribution recorded against adjudicated outcomes; no learning claimed without measured evidence. **Risks.** Do not report measurement as learning (slice §5.1 rule).

**Dependency graph (summary):** I1→I2; I3→(I4 needs 0024 only, can parallel I3)→I5 needs I3+I1; I5→I6→I7→I8. The production callers +
acquisition recording (M3 §4) are independent and gated on separate approval; they are prerequisites for *new runs* to carry profiles but
not for the dev-only ablation.

---

## 6. Measurement and evaluation strategy (does cooperation help?)

The method **already exists** (`usx-vertical-slice-plan.md` §5 + the investigation's per-engine scorecard); it must not be replaced by
invented scores. The design answers "better than individual engines?" by **ablation with a placebo**, on a **seed** unit, with a strict
matching rule, independently evaluated.

- **Baselines (frozen):** arm **B** = all engines at `88031fc`; solo arms **E_e** for e ∈ {structural, slither, apex, weirdness}; **X** =
  execution-only (templates + qualified shared-model invariants, no hypothesis-derived invariants, linker off); **P** = budget-matched
  placebo (same campaign budget as C, aimed at random functions). The combination claim rests on **Δ = T_C \ (T_X ∪ T_P ∪ ⋃_e T_e)** —
  seeds that **only** the combined arm, and **not** the placebo, matched at tier 2.
- **The required metrics map to recorded sets:** unique valid findings per engine → `L_e`/`T_e` with lead-key uniqueness; independently
  reproduced → tier-2 strict matches by a *different substrate*; false positives → deduplicated **mechanical candidates** (the D-set
  control: a single candidate invokes the stop rule); missed vulnerabilities → `NP_B` (seeds the baseline did not even point at); useful
  cross-engine discoveries → `Δ_confirm ∪ Δ_localise` (credited only with a `targeted_by`/`replays` chain or a `localises`/`explains`
  link); redundant findings → overlaps (zero on USX today); abstentions + reasons → the honest abstention taxonomy (AP-0) per engine;
  per-engine contribution → the derivation rows behind each Δ element.
- **Interference is measured, not hidden:** `Lost = (T_X ∪ ⋃_e T_e) \ T_C` — anything the combination *lost* relative to the parts is
  reported and investigated.
- **Independent evaluation:** the scorer is run by the evaluator from the frozen commits; per-case detail stays encrypted to the owner;
  only aggregates return. The sealed-set arms are **Option B / G-SEAL and remain paused**; a **non-sealed USX ablation dry run** (arm C vs
  B and the solo arms on the public USX commit) can establish the pipeline and produce a *methodology* result without any sealed material.
- **What "better" would look like, honestly:** on USX today the combined system's Δ is empty and overlaps are zero — so the *current* honest
  claim is "no measured combination benefit yet." The roadmap's success condition is a **measured, non-empty Δ_confirm∪Δ_localise with a
  derivation chain**, not a narrative.

---

## 7. Risks, boundaries and outstanding owner decisions

**Hard boundaries (binding; unchanged):** no production DB change; no production deployment; no G-SEAL or sealed-benchmark access; no
Option B work; no paid API calls / unnecessary spend; **do not modify E-ALLOW or its hash-pinned enforcer**; **do not modify the frozen
`analysis/solidity` detection engines**; do not change detection thresholds; do not weaken security/isolation controls; preserve existing
commits and baselines. Target scripts run **only** inside the existing no-network sandbox, after G-D4.

**Key risks:** (a) the invariant engine (I5) is large and preregistration-bound — the mandatory template review (G-TR) and the D-set stop
rule guard against over-fitting; (b) APEX fidelity (I4) — new approximations (shadowing, re-entrant attacker) must be named or APEX can
produce unsound paths; (c) cross-engine corroboration being mistaken for independent confirmation — the substrate labelling is mandatory;
(d) cost — each gated step reports measured tokens; the sealed evaluation is the dominant cost and stays paused.

**Outstanding owner decisions:**
1. Approve **I1 (M3E, dev-only)** as the immediate next build? (lowest risk, completes M3 consumption.)
2. Approve the **production callers + acquisition-side profile recording** (so new runs carry profiles) — a production change needing sign-off.
3. Approve **G-D4** (run USX scripts in the sandbox) to unblock **I3** the deployment recipe?
4. Commission the **independent APEX review** so AP-* can proceed beyond shadow?
5. Authorise a **non-sealed USX ablation dry run** (arm C vs baseline/solo) to exercise the measurement pipeline without sealed material?
6. Confirm Option B / G-SEAL remain paused (assumed yes).

---

## 8. Recommended immediate next task

**Build I1 — M3E (Foundry templates compile from the verified profile), development-only.** Rationale: it is the smallest, lowest-risk
step; it completes the M3 compile-consumption layer so **all three** execution/analysis engines (forge, Slither, Foundry templates) draw
from one verified source; it touches only dev-only `reproduction/**` (excluded from the production build), E-ALLOW and the frozen engines
untouched; and it is a prerequisite for the invariant engine (I5) and the measurement dry run. It can be verified the same way as M3C/M3D:
both DB modes on disposable databases, plus a real-image compile of a target through the stored profile.

Everything beyond I1 — the production callers, the deployment recipe (G-D4), APEX improvements, the invariant engine, the linker, and the
measurement arms — waits for the specific owner decisions in §7. No implementation has been started; this document is audit and planning only.
