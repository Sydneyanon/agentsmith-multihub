# AgentSmith MultiHub — Master roadmap status audit

> **Consolidated audit — a recovery and status reconstruction, pending owner review. Not an approval of anything.**
> Audited on branch `dev/research-readiness` @ `4ff4480` (worktree `dev-readiness`), 2026-12. This document does not change any existing
> roadmap; it reconstructs them and rates status from repository evidence. Where evidence is insufficient it says **UNVERIFIED** and names
> what is missing. A passing unit test is not treated as milestone completion; a document asserting completion is not treated as proof.

## 0. The single most important finding (read this first)

**There is no one "M0–M11". There are three different M-series, plus the canonical Phase 5.x programme, and "5.2" is a Phase number, not an
M-milestone.** They are on different axes and must not be merged:

| # | Series | Source document | What it is | "M3" means… | "M5" means… |
|---|--------|-----------------|------------|-------------|-------------|
| A | **Phase 5.0–5.8** (+5.4B, 5.5A, 5.5‑APEX, MD) | `docs/ROADMAP.md` | **The canonical programme / source of truth** (the destination). | — (no M3) | — |
| B | **M1–M11** (no M0) | `docs/execution-plan.md` | A 2026‑11‑26 **dependency-ordered execution sequence** over the Phase 5.x foundation ("one research engine"). | Human‑review & outcome API (T‑149 S2) | — (M5 = live 5.2 GitHub check) |
| C | **M0–M11** | `docs/architecture/system-understanding-plan.md` | The **USX execution‑based system‑understanding "full plan"**. The USX vertical slice (S0–S7) and the I1–I8 integration roadmap are subsets of THIS. | **Compile profiles** (via‑IR/optimizer/remappings) | **Deployment recipes** |
| D | **M0–M11** | `docs/architecture/integrated-research-architecture.md` | An **APEX‑integration "full plan"** (M3 = APEX‑1 assumptions/invariants; M6 = comparative evaluation T‑162). | APEX‑1 assumptions & invariants | — |

**My recent work (M3 compile‑consumption, I1–I3) belongs to series C** (`system-understanding-plan.md`: its M3 = compile profiles, M5 =
deployment recipes), **not** to the execution-plan M-series (B) and **not** to the APEX full plan (D). The term "M3" has been used in this
programme for **three different things**. This is the central discrepancy the audit exists to surface.

**"5.2" — exact source and meaning (strongest evidence first):**
1. **Phase 5.2 = "Repository acquisition and sealed snapshots"** — `docs/ROADMAP.md` §1 (canonical numbering table, line 27). **This is the
   authoritative *programme* meaning of "5.2".** It is a *Phase*, not a sub-milestone of any M-series.
1b. **Task 5.2 = the implementation task of Phase 5.2** — branch `claude/task5-2-repository-acquisition`, **PR #10**, commit **`8e0121d`**
   (`docs/first-production-release-plan.md:36`; dedicated `docs/phase-5-2-status-audit.md`). Task 5.2 *builds* Phase 5.2; they are the same
   subject (repository acquisition) on two registers (programme phase vs implementation task). Distinguishing them matters and both are
   recorded.
2. "full plan **§5.2**" = the **7‑step travel of a hypothesis** (a *section* reference in the APEX/system‑understanding plans, cited by
   `apex-weirdness-improvement-plan.md`), not a milestone.
3. `usx-vertical-slice-plan.md` **§5.2** = "Isolation tokens under Option B" (a *section*), not a milestone.

### 0.1 Which is the parent programme? (established from source, not assumed)

**Phase 5.x (`docs/ROADMAP.md`) is the parent programme — on the documents' own evidence, not merely because an earlier reconciliation said
so:**
- `docs/ROADMAP.md` lines 3–5 declare itself: *"This is the permanent source of truth for what AgentSmith is meant to become… Individual
  task prompts, PR descriptions and summaries **must not contradict it**. If a task needs a change to the architecture or a phase, change
  **this document first**."* That is an explicit, self-declared supremacy over task/PR/plan documents.
- Series **B** is subordinate by its own title: *"Execution plan **towards** one research engine"* (`execution-plan.md:1`), and it is
  numbered against the Phase work (its M5 = "Live **5.2** GitHub API check").
- Series **C** is a scoped experiment, not a rival programme: `usx-vertical-slice-plan.md:13` — *"the owner approved **only this vertical
  slice**; the full plan's remaining milestones remain unapproved"* — and its title is "execution-based system understanding, **measured
  against** the code-reading engines" (an experiment that serves Phase 5.4–5.8).
- Series **D** (`integrated-research-architecture.md`) is the APEX full plan; APEX is a ROADMAP workstream (**5.5‑APEX**, ROADMAP §2I).

**Conclusion (evidence-based):** there is **one agreed programme — Phase 5.x** — and B, C, D, the USX slice (S0–S7) and the integration
sequence (I1–I8) are **supporting workstreams/execution plans beneath it**, not four competing programmes. Any status, task or plan that
contradicts `ROADMAP.md` is subordinate to it until `ROADMAP.md` is itself changed through review (its own rule). *This is for the owner to
ratify, but it is what the source documents establish.*

### 0.2 Maturity ladder (used throughout, to separate progress from operation)

To avoid "built" being mistaken for "working", every status below is additionally placed on this ladder (a claim at a higher rung requires
every lower rung):

| Rung | Means | Example in this programme |
|---|---|---|
| **Built** | Code/schema exists | the recipe schema module exists |
| **Tested (dev)** | Passes tests on disposable DBs / in the sandbox | I3a 9/9 unit + both-mode integration |
| **Integrated** | Wired into the real investigation pipeline (production callers) | **NOT** true of M3/I3a (dev-only callers; production callers deferred) |
| **Operational** | Runs in production against real targets | **NOT** true anywhere — no production research run has ever executed |
| **Proven** | Has produced an independently confirmed, adjudicated result | **NOT** true anywhere — 0 confirmed findings (see scope note below) |

**Two distinctions this ladder must not blur:**
- **Component vs system.** The ladder is applied *per item*. An **individual component can be Integrated and Tested in development** — e.g.
  forge, Slither and `compileTarget` *are* integrated with the shared compile profile and tested in the sandbox (C‑M3/I1/I2), and the USX
  engines were run together end-to-end in `usx-investigation-1`. What is **not** Integrated/Operational is the **overall research system as a
  production pipeline** (dev-only callers; production callers deferred; no production run). So "the system is not operational" and "these
  components are integrated and tested in development" are **both true at once** and are not in conflict.
- **Scope of the "0 tier‑2" fact.** `usx-investigation-1` producing **0 tier‑2 reproduced issues and 0 cross-engine corroboration** is
  evidence **about that one investigation** (one target, passive, at a point in time). It is **not** a blanket statement that no research
  activity in the programme has ever produced value: the structural analyzer scored at level 5 on sealed synthetic corpora and found 7/8
  documented bugs on one real repo (dev evidence, 5.4), and other dev runs exist. The honest claim is narrower: **no
  independently-confirmed, adjudicated production finding exists anywhere (no outcome-recording path exists yet), and the *combined* system
  showed no measured advantage in `usx-investigation-1`.**

**Net:** I3a (and all M3 work) is **"Built + Tested (dev)"** at the component level — **not** Integrated into the production pipeline, **not**
Operational, **not** Proven. The research *system as a whole* is at **Built + Tested (dev)**; it is **not** operational, and nothing is
proven in the "independently-confirmed production finding" sense.

I did not guess, rename, or substitute 5.2. Meaning (1) is recorded below as the milestone; (2) and (3) are in the discrepancy register.

**I3 ↔ M5, and the "M5.2" reference (established from source; not guessed):**
- **I3 (deployment recipe) maps to series‑C M5** — `system-understanding-plan.md:492`: "**M5** | Deployment recipes: schema, validator,
  derivation from scripts, human correction … 0026 … needs **D4**". This mapping is established by the source documents.
- The source splits M5 by the **D4 gate**: `system-understanding-plan.md:48` ("**D4** | Running a target protocol's own deployment scripts
  inside the no-network tools sandbox | M5") and `:516` ("**G4 = D4** | executing target deployment scripts in the sandbox | M5"). **"D4"
  in these documents is the same permission referred to in this programme as "G‑D4".** Therefore:
  - **I3a** = the part of M5 that needs **no** D4: the recipe **schema + validator** and **static** compiled-ABI selector validation.
  - **I3b** = the part of M5 that **requires D4/G‑D4**: deriving the recipe from the target's own deploy scripts and validating against a
    **live, in-sandbox deployment** (M5 acceptance: "USX ≥ 12/15 contracts deployed"). **BLOCKED pending explicit G‑D4.**
- **"M5.2" is NOT defined in any source document.** A literal search finds no `M5.2` / `M5-2` and no `M5.x` sub-numbering; series‑C M5 is a
  single milestone. I therefore do **not** assert a milestone called "M5.2". The established relationship is **I3 → M5 (series C)**, split by
  the D4 gate as above. **Closed by the owner:** no M5.2 milestone exists in the sources and none is to be invented (discrepancy D10, closed). (Note: Phase
  **5.2** = acquisition is a *different* axis and is unrelated to the deployment recipe.)

**Evidence boundary (important, per owner instruction):** the static compiled-ABI selector validation delivered in I3a proves only that a
recipe's declared diamond cut matches the **functions of the compiled source**. It is **NOT** proof that the protocol deploys, initialises,
grants roles, or behaves as the recipe records. That evidence (extcodehash, second-init revert, `hasRole`, live selector→facet, smoke
checks) requires **I3b**, which requires **G‑D4** and has not been done.

---

## 1. What was the original programme supposed to achieve?

From `docs/ROADMAP.md` §0 (the permanent destination): AgentSmith must **discover opportunities independently, monitor changing bounty
information, prioritise research, acquire verified repositories at an exact commit, map architecture and attack surface, run security tools,
generate unusual hypotheses, challenge findings independently, produce evidence-backed dossiers, and learn from outcomes** — as *one*
system, not disconnected projects. The north-star metric is **differentiated, independently confirmed vulnerability discoveries per unit of
time and cost** (ROADMAP §2M). A single GitHub-org monitor is a foundation, not completion.

The Phase 5.x structure (ROADMAP §1): 5.0 discovery + URL intake · 5.1 research state · **5.2 acquisition** · 5.3 mapping/attack-surface ·
5.4 structural analysis · 5.4B toolchain · 5.5 specialists · 5.5A Weirdness · 5.5‑APEX · 5.6 challenge/review · 5.7 dossiers · 5.8 frozen
benchmarks + learning · cross-phase Priority Engine · Control Room · MD multi-domain.

## 2. What changed as the programme developed?

1. **A dependency-ordered execution sequence (M1–M11, `execution-plan.md`, 2026‑11‑26)** was laid over the Phase 5.x work to order the
   foundation (protocol model → identity migration → human-review API → intake handover → live 5.2 → P2/P3 → migrations → first adjudicated
   outcome → toolchain sandbox → analyzer classes → priority experiment).
2. **A new, large sub-programme appeared: the USX vertical slice** (`usx-vertical-slice-plan.md`, `PREREGISTRATION.md`) — a *preregistered
   experiment* asking "does execution-based understanding beat the code-reading engines, measured on sealed sets?" It has its own gates
   (G0, G‑ISO, G‑SEAL, G1, G‑D4, G2, G‑TR, G3, G‑ENF, G4, G5…) and its own parent **"full plan" M0–M11** (`system-understanding-plan.md`).
3. **Two further "full plans"** were written: `system-understanding-plan.md` (M0–M11, memory/execution) and
   `integrated-research-architecture.md` (M0–M11, APEX integration). Both reuse the letter "M" with different meanings.
4. **The recent build work (this session's lineage)** — G1 memory core, M3A–M3E compile-consumption, I1 (M3E), I2 (consistency), I3a
   (deployment-recipe schema) — sits inside series **C** (system-understanding M1/M3/M5) via the USX slice and the I1–I8 integration
   roadmap (`usx-multi-engine-integration-roadmap.md`).
5. **Drift risk:** later-stage experiment work (USX slice, compile-consumption, recipes) advanced while the **Phase 5.0–5.3 foundation
   stayed unverified/idle** (no production run has ever executed; §7 below). This was already flagged in `roadmap-reconciliation-2026-11-26.md`
   §1 ("later-stage work is ahead of the foundation").

## 3. Where exactly are we now?

- **Platform:** Release 1 (security foundation) recorded live at `hub.agentsmithdesk.xyz`, **engine idle, no production worker** (ROADMAP §3;
  not re-probed in this audit).
- **Canonical foundation (Phase 5.0–5.8):** a **well-tested research prototype**, mostly "tested in development only (level 4)" or
  "designed (2)"; **no production research run has ever executed**; confirmed findings cannot yet be recorded (no outcome/human-review API).
  Status unchanged in substance from `roadmap-reconciliation-2026-11-26.md` (not re-probed).
- **USX experiment (series C / slice):** G0 approved; G‑ISO passed; **G1 (memory core) built** on disposable DBs; **M3 compile-consumption
  built and verified with real forge/Slither** (series-C M3); **I3a deployment-recipe schema built** (static only); **G‑SEAL paused**;
  **Option B paused**; the invariant engine (series-C M7 / slice S3) and cross-engine exchange (M8/S4) **not built**; Sentinel **not built**.
- **Engines:** run **alongside** each other, not yet **with** each other. `usx-investigation-1` measured zero cross-engine corroboration and
  **0 tier-2 reproduced issues** on real USX.

## 4. What has genuinely been completed? (evidence-backed)

"Complete" here = implemented **and** supported by the required evidence, at the stated scope (dev-only vs production distinguished).

| Item | Status | Evidence |
|---|---|---|
| **Series C / M0** USX preregistration + frozen baseline (`88031fc`) | **COMPLETE (dev)** | `PREREGISTRATION.md`, `G0-APPROVAL.md`, `DECISION-SHEET-G0.md`, `eval/verify-frozen.sh` |
| **G‑ISO** author-VM isolation | **COMPLETE (dev)** | `G-ISO-RESULTS-bench-author-1.md`; commit `0050247` (G-ISO passed, per session history) |
| **Series C / M1 storage** chunked blobs (draft 0024) | **COMPLETE (dev, draft)** | `db/drafts/s1-memory-core/0024_*`, `G1-RESULTS-memory-core.md` |
| **Series C / M3 storage** compile profiles (0025) + recipe storage (0026) + snapshot→profile link (0027) | **COMPLETE (dev, draft)** | `db/drafts/s1-memory-core/0025_*,0026_*,0027_*`; integration tests both DB modes |
| **M3A** record+link compile profile | **COMPLETE (dev)** | `research-compile-context.ts`; commit `ad8b6e8` |
| **M3B** verified loader `loadVerifiedCompileContext` | **COMPLETE (dev)** | commit `62cccd7` |
| **M3C** forge consumes the profile + **real forge 1.5.1 execution** | **COMPLETE (dev)** | `d2a0c03`; real-exec `76f9377` (forge 1.5.1, solc 0.8.28, verified) |
| **M3D** Slither consumes the profile + **real Slither 0.11.3 execution** | **COMPLETE (dev)** | `7193751`; real-exec `76f9377` |
| **I1 = M3E** Foundry templates consume the profile | **COMPLETE (dev)** | `a4999f8`; real `compileTarget` with via‑IR/optimizer/evm |
| **I2** cross-engine compile consistency + failure matrix | **COMPLETE (dev)** | `ac7f18a` (7/7 unit; 3/3 integration both modes) |
| **I3a** deployment-recipe **schema + static validation** (selector table from compiled ABI) | **COMPLETE (dev)** | `4ff4480` (`research-deployment-recipe-schema.ts`; 9/9 unit; store/validate both modes; real-image facet selectors) |

**Nothing above is a production capability.** All are dev-only, disposable-DB, draft-migration work. None has run in production; none has produced a confirmed finding.

**I3a evidence detail (commit `4ff4480`):** `apps/api/src/research-deployment-recipe-schema.ts` (typed recipe + provenance; `validateRecipeShape`
with a no-real-secret guard; `selectorsOfAbi`/`validateFacetSelectors`). Tests: `research-deployment-recipe-schema.test.ts` **9/9**;
`integration/deployment-recipe.integration.test.ts` validate+store+read bound to a compile profile, **owner and restricted modes**; a
real-image case derived and validated a facet's selector table from a really-compiled ABI (with a tuple arg) and caught a tampered cut.
**Scope caveat (per owner instruction):** this is COMPLETE *as static schema + compiled-ABI validation only*. It is **not** evidence that
USX (or any protocol) deploys or behaves as recorded — that is **I3b**, which is **BLOCKED pending G‑D4**.

## 5. What have we only planned or partially built?

- **PARTIALLY COMPLETE — Phase 5.x foundation (5.0–5.8):** "Built + Tested (dev)" (levels 3–5 per `roadmap-reconciliation-2026-11-26.md`),
  **not Integrated into one operating pipeline, not Operational, not Proven** — no production run, no outcome/human-review API, no
  multi-source discovery, no live GitHub acquisition, no architecture/attack-surface intelligence beyond function-level structure.
  **Evidence basis (honest):** the *code artifacts* are confirmed to exist on this branch (`apps/api/src/discovery/`,
  `apps/api/src/acquisition/`, `apps/api/src/analysis/solidity/`, `eval/`, migrations `0007_research_state.sql`, `0008_discovery.sql` —
  all present). The *test and operational* statuses are **carried from the 2026‑11‑26 reconciliation** (which re-ran the suites on its
  branch); the suites were **not re-run in this audit**, and production state was **not re-probed**. So Phase 5.x status is
  **evidence-backed for "Built", carried-forward for "Tested", and UNVERIFIED-by-this-audit for current operational state.**
- **AWAITING APPROVAL / NOT STARTED — Series C / M5 (deployment recipes), live half (I3b):** the **schema + static validation is built
  (I3a)**; executing USX's own deploy scripts in the sandbox to validate against live bytecode **needs G‑D4** (not granted) → NOT STARTED.
- **NOT STARTED — Series C / M7 (slice S3) invariant engine v0**, **M8 (S4) hypothesis exchange / linker**, **M9 scorecard/ablation**,
  **M10 scripted pipeline**, **M11 acceptance runs**. Designed only.
- **NOT STARTED — Series C / M4** human triage verdicts + programme knowledge (0028/0029); **M6** protocol architecture builder (0027 in the
  full-plan numbering) + APEX A1–A2 shadow.
- **AWAITING APPROVAL — APEX improvements (AP‑0…AP‑10, `apex-weirdness-improvement-plan.md`)** — designed; require an independent review;
  APEX remains shadow/measurement-only (explored **2/15** USX contracts, 0 candidates).
- **NOT STARTED — Sentinel** (`sentinel-plan.md`): design only, no code.
- **PARTIALLY — production M3 connections:** the production Forge caller (`engine/reproduction.ts`), production Slither caller
  (`engine/steps.ts`) and acquisition-side profile recording are **NOT wired** (deferred, need approval).

## 6. What has been paused or postponed?

- **PAUSED — Option B isolation** and **G‑SEAL** (sealed-set authoring/evaluation): explicitly on hold (owner).
- **PAUSED — benchmark authoring (S1/S2 sealed sets):** paused after the classifier blockage; replaced in principle by the three-layer
  evaluation (`AMENDMENT-5-three-layer-evaluation.md`), not yet executed beyond Layer 1 registration.
- **POSTPONED (not abandoned) — execution-plan M-series (B) M2–M11** (identity migration, human-review API, intake handover, live 5.2,
  migrations, first adjudicated outcome, toolchain sandbox, analyzer classes, priority experiment): all `⏸` awaiting approval in
  `execution-plan.md`.
- **POSTPONED — 5.5‑APEX implementation, Weirdness definition, MD multi-domain, learning/Sentinel:** committed, not started (ROADMAP §3).

## 7. Are we drifting away from the original objective?

**Partly — and it was already flagged.** The original objective (ROADMAP §0) is an *operating, learning, discovery-to-dossier research
system*. The recent months' work has gone deep on the **USX execution-based experiment** (series C: memory core, compile profiles,
recipes) while the **Phase 5.0–5.3 foundation remains unverified and idle** (no production run has ever executed; no confirmed finding can
be recorded). `roadmap-reconciliation-2026-11-26.md` §1 says exactly this: "later-stage work is ahead of the foundation… must not continue
into implementation that assumes a working foundation." **Mitigating truth:** the series-C work is *correct and well-evidenced for what it
is*, is dev-only, and directly addresses real gaps the USX investigation found (compile fidelity, the missing selector table, durable
memory). It is not wasted — but it is **not** progress on the canonical foundation, and the two should not be conflated in status reporting.

**This is now a named priority: Operational Recovery** (`MASTER-ROADMAP-OPERATIONAL-RECOVERY-AUDIT.md`, and Consolidated §A★). The
operation is half-flowing — discovery runs hourly, but **the research/hunt half has never run in production (0 runs, 0 snapshots, 0
findings; no worker — A7 blocked; bridge/enrich/monitor declared-not-scheduled).** Re-centring on the parent objective (a hunt actually
running and producing verified evidence) is the recommended direction, ahead of further feature/experiment development.

## 8. What is the critical path from here?

Two parallel tracks, with the honest dependency that **combined-intelligence value (the USX experiment's whole point) cannot be measured
until the engines actually exchange hypotheses and reproduce them**:

- **Foundation track (canonical Phase 5.x / execution-plan M-series B):** the gating fact is that **no production run has ever executed**
  and **confirmed findings cannot be recorded**. Critical path: human-review/outcome API (B‑M3 / T‑144) → one production research run →
  first adjudicated outcome (B‑M8). This is what unlocks the north-star metric. *All owner-gated.*
- **USX experiment track (series C):** I3a ✅ → **G‑D4 → I3b live recipe validation** → **M6 protocol architecture + APEX AP‑1/AP‑2** →
  **M7/S3 invariant engine v0** → **M8/S4 hypothesis exchange (linker)** → **M9 combination scorecard** (the first point a combination
  benefit can be *measured*). Sentinel (M-later) comes **after** M9 produces real contribution data.

## 9. What should we do next?

**Framing (so the experiment does not crowd out the objective):** the agreed objective is the **coordinated research system** (shared
memory, engines that challenge one another, verified findings, measured combined performance) — carried by the **Phase 5.x programme**. The
USX experiment (series C) is a **supporting workstream**, not the objective. **I3a is real progress but does NOT establish that the
research system is operational** (it is Built + Tested(dev) only; nothing is Integrated/Operational/Proven). This audit therefore does
**not** rank the USX track above the foundation track.

**Nothing is started, and nothing is recommended to begin here — you choose the next milestone.** Current holds (your instruction):
**I3b is BLOCKED (G‑D4 ungranted); AP‑1/AP‑2 is not to start yet.** Candidates, grouped, for your decision only:

- **Original-objective (foundation) track — advances the stated programme and the north-star metric:** B‑M3 **human-review/outcome API**
  (T‑144) → one **production** research run → **B‑M8 first adjudicated outcome**. This is the thread that moves the system from
  "Tested(dev)" toward "Operational" and "Proven". Larger, production-facing, owner-gated.
- **USX experiment track — supporting workstream:** **I3b** (series‑C M5, D4 part — **held, needs G‑D4**) → **I5 = C‑M7** invariant engine
  → **I6 = C‑M8** exchange/linker → **I7 = C‑M9** combination scorecard (the first point a combination benefit can be *measured*).
  **AP‑1/AP‑2** sits beside this, **held** pending the APEX independent review.

The two tracks are **not** ranked here; the choice is yours, and neither is authorised today.

**Owner-set measure of progress:** one real, controlled investigation travels from discovery, through the engines, to an evidence-backed
result visible on the dashboard. The operation is **not called live** until that happens on a dashboard proven to be connected to the hub
(see `MASTER-ROADMAP-OPERATIONAL-RECOVERY-AUDIT.md` §3.4/§3.8).

## 10. What decisions or approvals do you need from me?

1. **Which numbering is "the master"?** Confirm that **Phase 5.x (`ROADMAP.md`) is the canonical programme** and the three M-series are
   *supporting execution plans* (B = foundation sequence; C = USX experiment; D = APEX full plan). This resolves the "M3 means three
   things" ambiguity.
2. **G‑D4** — authorise running USX's own deploy scripts inside the no-network sandbox (unblocks I3b, series‑C M5 live validation)?
3. **APEX independent review** — commission it so AP‑* can proceed beyond shadow?
4. **Foundation vs experiment priority** — do you want the next effort on the **USX experiment track** (G‑D4/I3b) or the **foundation
   track** (production run + human-review/outcome API)?
5. Confirm **Option B / G‑SEAL remain paused** (assumed yes).
6. Confirm the **production M3 connections** (production Forge/Slither callers + acquisition-side recording) stay deferred until you sign off.
7. **Operational Recovery (first priority):** approve the recovery *direction*, then each gated step of the owner-refined sequence
   (`MASTER-ROADMAP-OPERATIONAL-RECOVERY-AUDIT.md §3.4`) separately: (1) confirm production state and the dashboard's data source (done 2026‑12‑02; the separate Hunt pipeline is out of scope by owner decision);
   (2) single-run worker safety review; (3) one proposed test target + boundaries; (4) one controlled run; (5) verify snapshot, dossier and
   dashboard record; (6) only then recurring scheduling. Follow-ons (HackenProof fix, outcome/human-review API B‑M3) are separate approvals.
   **Nothing started.**

---

## 11. Discrepancy register

| # | Discrepancy | Detail / evidence | Recommended resolution |
|---|---|---|---|
| D1 | **"M3" means three different things** | B(`execution-plan`)=human-review API; C(`system-understanding-plan`)=compile profiles; D(`integrated-research-architecture`)=APEX‑1 assumptions/invariants | Always qualify the series (e.g. "C‑M3 compile profiles"). This audit does. |
| D2 | **"5.2" is overloaded** | (1) Phase 5.2 acquisition (`ROADMAP` §1 — authoritative); (2) "full plan §5.2" = 7‑step hypothesis travel (section); (3) slice §5.2 = isolation tokens (section) | Treat "5.2" = Phase 5.2 acquisition unless a doc says "§5.2". |
| D3 | **Three separate M0–M11 series exist** | `execution-plan.md` (M1–M11, no M0), `system-understanding-plan.md` (M0–M11), `integrated-research-architecture.md` (M0–M11) | Owner confirms Phase 5.x is master; M-series are supporting sequences (§10.1). |
| D4 | **Draft-migration numbering differs between plans** | The slice uses `db/drafts/s1-memory-core/0024–0027`; the full plan (`system-understanding-plan.md`) numbers 0024–0033 with **different** contents at the same numbers (e.g. full-plan 0027 = protocol-architecture builder; slice 0027 = snapshot→profile link) | Keep slice drafts in their own directory; never cross-reference numbers across plans without the directory. |
| D5 | **USX APEX abstention count** (historical) | README said 8 `abstained_at_deployment`; record says **7** | **Resolved** — erratum E1 (`usx-investigation-1` commit `8313e53`; slice §0.1). Recorded, not open. |
| D6 | **Status inflation risk in prior docs** | `ROADMAP.md` §3 originally rated 5.1 "Implemented and verified"; the reconciliation **corrected** it to level 4 (dev only, never used in production) | Use the reconciliation's six-level scale; "verified" = exercised against the real dependency, not a passing unit test. |
| D7 | **Production facts not re-probed** | Platform "live/idle", migration-applied states are carried from 2026‑11‑25/26 records, **not re-verified** in this audit (no probes without approval) | Mark all production-state claims **UNVERIFIED (not re-probed)** until an approved probe. |
| D8 | **Two research pipelines coexist** | Legacy intake chain vs `repository_research`; they share no snapshot/hypothesis/evidence model (`roadmap-reconciliation` §3.1) | Open owner decision (T‑149 unification); unchanged by recent work. |
| D9 | **`usx-multi-engine-integration-roadmap.md` I-series vs series C** | I1–I8 map onto series-C M-milestones but were authored as their own sequence | Cross-reference table in the consolidated draft (§3) binds I→C; do not treat I as a replacement for C or for Phase 5.x. |
| D10 | **"M5.2" is not defined in any source document** | No literal `M5.2`/`M5-2` and no `M5.x` sub-numbering exists; series‑C M5 ("deployment recipes") is a single milestone, split only by the **D4/G‑D4** gate. Phase **5.2** (acquisition) is a different axis, unrelated to recipes | **CLOSED (owner, 2026‑12):** Phase 5.2 and Task 5.2 are identified; no M5.2 milestone exists in the sources and **none is to be invented**. Established mapping stays: **I3 → series‑C M5** (I3a = non‑D4 part, I3b = D4‑gated part). |
| D11 | **Static compiled-ABI validation must not be read as deployment proof** | I3a validates that a recipe's declared selectors match the compiled source's functions; it does **not** prove deployment, initialisation, roles or behaviour | Report I3a strictly as "schema + static validation"; live-deployment evidence is I3b (G‑D4). Caveat stated in §0 and §4. |

## 12. Source documents inspected (this audit)

Read in full or in the relevant part: `docs/ROADMAP.md`; `docs/execution-plan.md`; `docs/roadmap-reconciliation-2026-11-26.md`;
`docs/phase-5-2-status-audit.md`; `docs/first-production-release-plan.md`; `docs/research-state.md` (5.x task numbering);
`docs/architecture/system-understanding-plan.md` (M0–M11 table); `docs/architecture/integrated-research-architecture.md` (M-table);
`docs/architecture/usx-vertical-slice-plan.md` (§0 scope/M0, §2 deployment, §4 integration, §5 measurement, §0.1 erratum);
`docs/architecture/apex-weirdness-improvement-plan.md` (APEX E‑A*/AP‑*); `docs/architecture/sentinel-plan.md`;
`docs/architecture/usx-multi-engine-integration-roadmap.md` (I1–I8); `docs/research-runs/usx-investigation-1/README.md`;
`docs/research-runs/usx-vertical-slice/{PREREGISTRATION,G0-APPROVAL,DECISION-SHEET-G0,G1-RESULTS-memory-core,G-ISO-RESULTS-bench-author-1,
G-SEAL-PREP-RECORD,AMENDMENT-5-three-layer-evaluation,M3-PLAN-compile-consumption}.md`; the draft migrations `db/drafts/s1-memory-core/`;
and the source/tests for M3A–E, I1, I2, I3a with their commits (`ad8b6e8`, `62cccd7`, `d2a0c03`, `7193751`, `76f9377`, `a4999f8`,
`ac7f18a`, `4ff4480`). Inventory only (not all read in full): the ~110 files under `docs/` (listed via `ls`), many of which are
task/PR records; where a status depends on one not read in full, it is marked UNVERIFIED.

**UNVERIFIED items (insufficient evidence in this audit):** all production-state claims (platform live/idle, which migrations are applied
in production) — not re-probed; the exact current pass/fail of the full Phase 5.x test suites on *this* branch — not re-run here (the
2026‑11‑26 reconciliation ran them on its branch); the integrated-research-architecture (series D) build status beyond "designed".
