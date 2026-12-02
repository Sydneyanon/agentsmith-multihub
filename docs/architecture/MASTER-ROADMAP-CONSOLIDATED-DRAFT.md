# AgentSmith MultiHub — Consolidated master roadmap (DRAFT, pending owner approval)

> **This is a consolidated VIEW, not a replacement.** It does not delete, rewrite or renumber any existing roadmap. The originals remain
> authoritative historical sources: `docs/ROADMAP.md` (canonical Phase 5.x), `docs/execution-plan.md` (M-series B), `docs/architecture/system-understanding-plan.md`
> (M-series C), `docs/architecture/integrated-research-architecture.md` (M-series D), `docs/architecture/usx-vertical-slice-plan.md`
> (S0–S7), `docs/architecture/usx-multi-engine-integration-roadmap.md` (I1–I8). Full evidence and the discrepancy register are in
> `docs/architecture/MASTER-ROADMAP-STATUS-AUDIT.md`. **Nothing here authorises implementation, spending, deployment or approval.**
>
> Status vocabulary (as required): COMPLETE · PARTIALLY COMPLETE · IN PROGRESS · BLOCKED · PAUSED · AWAITING APPROVAL · NOT STARTED ·
> UNVERIFIED. "dev" = development-only (disposable DBs, draft migrations, sandbox); production state is separate and, where carried from
> prior records without re-probing, marked UNVERIFIED.
>
> **Owner decision, 2026-12-02: Hunt is out of scope.** The separate Hunt pipeline (`sydneyanon.github.io/hunt`, repository
> `Sydneyanon/hunt`, the `huntd` engine) is not part of the active programme or the future architecture: it is not revived, integrated or
> investigated further. AgentSmith MultiHub is the single owner of discovery and research, and its own hub (`/hub/` Operations view and
> `/public/bounties.json`) is the only dashboard this programme measures against. The Hunt repository is **not** deleted: that would need
> the owner's explicit confirmation. The existing AgentSmith collector keeps running unchanged.

## A. The master structure (what sits above what)

**One agreed programme, the rest supporting — this is what the source documents establish, not an assumption:**
- **`docs/ROADMAP.md` (Phase 5.0–5.8 + workstreams) is the parent programme.** Evidence: it declares itself "the permanent source of truth…
  Individual task prompts, PR descriptions and summaries **must not contradict it**" (lines 3–5); series **B** is titled "Execution plan
  **towards** one research engine" and numbers itself against the Phases; series **C** says "the owner approved **only this vertical
  slice**" (an experiment measured against the engines); series **D** is the APEX plan, and APEX is ROADMAP workstream 5.5‑APEX. So B, C,
  D, S0–S7 and I1–I8 are **supporting workstreams beneath Phase 5.x — not four competing programmes.** (For the owner to ratify; it is what
  the sources say.)

1. **`docs/ROADMAP.md` — the canonical programme (Phase 5.0–5.8 + workstreams).** The permanent destination and source of truth. **"5.2"
   lives here as Phase 5.2 = Repository acquisition and sealed snapshots**; its *implementation* is **Task 5.2** (branch
   `claude/task5-2-repository-acquisition`, PR #10, commit `8e0121d`) — same subject, two registers (programme phase vs task).
2. **Three supporting M-series (execution plans / experiments), each distinct — do not merge:**
   - **B — `execution-plan.md` M1–M11:** a dependency-ordered *execution sequence* over the Phase 5.x foundation.
   - **C — `system-understanding-plan.md` M0–M11:** the USX *execution-based system-understanding experiment*. **The USX vertical slice
     (S0–S7) and the I1–I8 integration roadmap are subsets of series C.** This is where the recent compile-profile / recipe work lives.
   - **D — `integrated-research-architecture.md` M0–M11:** the *APEX-integration* full plan.
3. **Supporting stages within the USX work (series C) — not replacements for the parent programme:** USX vertical slice **S0–S7** (gated
   G0…G7) and integration roadmap **I1–I8**.
4. **Other supporting documents (not separate roadmaps, not dropped):** release/production/operational plans
   (`first-production-release-plan.md`, `option-b-release-plan.md`, `hub-production-plan.md`), the autonomy/ML design set
   (`autonomous-architecture.md`, `ml-readiness.md`), and the task list (`backlog.md`) all sit **under** the Phase 5.x programme as
   execution/operational detail, per `ROADMAP.md`'s own rule that nothing may contradict it.

**Maturity ladder (applied throughout, see Audit §0.2):** Built → Tested(dev) → Integrated → Operational → Proven. The whole research
system today is **Built + Tested(dev)**; **nothing is Integrated into one operating pipeline, Operational in production, or Proven**
(0 confirmed findings).

> **Owner ratification (Audit §10.1):** confirm Phase 5.x is the parent and B/C/D/S/I are supporting. The rest of this document is written
> on that evidence-based footing.

## A★. OPERATIONAL RECOVERY — the first-class priority (before further feature development)

**The ultimate objective is a working, continuously-moving bug-bounty research operation — not the number of components built.** Evidence
(full detail in `MASTER-ROADMAP-OPERATIONAL-RECOVERY-AUDIT.md`) shows the operation is **half-flowing**: discovery runs (hourly collector,
568 programmes, 375 officially confirmed, 169 eligible on release `5c12ebe`, verified 2026-12-02; dashboard serving) but the **research/hunt half has never run in production — 0 research runs, 0 snapshots, 0
findings; no worker exists (A7 R1 grants blocked on Fly; A8 unapproved); bridge/enrichment/monitor are declared but not scheduled.** The
separate Hunt page is out of scope (owner decision 2026-12-02, above). **This is the "too much disconnected development, not enough operation"
problem, now a named priority.**

**Operational Recovery is NOT a new roadmap.** It is the drive to make the **existing Phase 5.x pipeline actually operate**: Phase 5.0
(discovery) → 5.2 (acquisition) → 5.3/5.4/5.5/5.6 (engines) → 5.7 (dossier) → 5.1/5.8 (outcomes/learning), end-to-end, in production. It is
owner-gated and nothing in it is started.

**The one clear flow (target):** Scout → rank/eligibility → bridge (run creation) → research engines → human review/evidence → live dashboard.
The operational audit §1.5 confirms this chain is **wired in code**; the breaks are deployment/activation, not missing connections.

**OR recovery sequence (owner-refined: map first, safety checkpoint, machines last; see operational audit §3.4; all AWAITING APPROVAL):**
1. Confirm current production state and the dashboard's data source. **Done 2026-12-02** (collector healthy; hub feed fresh).
2. **Safety checkpoint:** review the single-run worker's permissions, data access, network restrictions and side effects
   (`WORKER_ONLY_RUN_ID` is a scope limit, not an approval/safety system; draft 0034 approval gate is not in production; R1 role blocked on Fly).
3. Present **one** proposed test target and its exact execution boundaries for approval.
4. Run **one** controlled investigation — only after explicit approval (no autonomous hunting, no submissions, no extra spend).
5. Verify the snapshot, dossier and dashboard record.
6. Only after that succeeds, consider recurring scheduling.

**Not live until proven:** the operation is not called live until one real run appears in the hub's Operations view with its snapshot and
dossier.

**Measure of progress (owner-set):** one real, controlled investigation travels from discovery, through the engines, to an evidence-backed
result visible on the dashboard. That — not the number of components built — is the first meaningful proof the system is flowing.

### How the five tracks relate (one programme, supporting workstreams)

```
                      ┌──────────────────────────────────────────────────────────┐
  PARENT PROGRAMME →  │  Phase 5.0–5.8 (docs/ROADMAP.md) — the research OPERATION  │
                      │  discover → acquire → map → engines → challenge → dossier  │
                      │             → record outcome → learn                        │
                      └───────────┬───────────────┬───────────────┬───────────────┘
                                  │               │               │
      OPERATIONAL RECOVERY  ◄─────┘   makes the Phase 5.x pipeline actually RUN in production
      (this priority)                 (worker + orchestration + outcome recording + honest dashboard)
                                  │
   supporting execution plans ►   ├─ Series B (execution-plan M1–M11): sequences the 5.x FOUNDATION
   & experiments                  │     (B‑M3 outcome API, B‑M8 first adjudicated outcome = the OR goal)
                                  ├─ Series C (system-understanding M0–M11 = USX experiment): proves
                                  │     whether the engines, used together, add measured value (5.4–5.8).
                                  │     Subsets: S0–S7 (gated), I1–I8 (integration). Recent M3/I3a live here.
                                  └─ Series D (integrated-research-architecture M0–M11 = APEX plan):
                                        the 5.5‑APEX workstream's full plan.
```

**Reading of the drift:** Series C (USX experiment) and the recent M3/I1–I3a work are **supporting** — valuable, dev-only, and they
sharpen the engines — but they are **not** the operation. Operational Recovery re-centres the programme on the parent objective: a hunt
actually running, producing verified evidence, and a dashboard that reflects it.

## B. Canonical programme — Phase 5.0–5.8 (+ workstreams), with status

Source: `docs/ROADMAP.md` §1–§3 and `docs/roadmap-reconciliation-2026-11-26.md` (six-level scale: 1 not started … 6 operational).
Production facts carried from 2026‑11‑26, **not re-probed (UNVERIFIED)**.

| Phase | Name | Status (dev unless noted) | Evidence |
|---|---|---|---|
| **5.0** | Bounty discovery (multi-source) + URL intake | PARTIALLY COMPLETE — GitHub-org adapter level 4; **multi-source = NOT STARTED (1)**; URL intake classification (3)/content (2) | `apps/api/src/discovery/`, migration 0008; `roadmap-reconciliation` §2 |
| **5.1** | Research-state foundation | PARTIALLY COMPLETE — store level 4 (dev; schema live but **never used by a production run**); **human-review/outcome API NOT STARTED** | migration 0007; `research-state.ts`; `pr20-review-and-next-steps.md` |
| **5.2** | **Repository acquisition + sealed snapshots** | PARTIALLY COMPLETE — level 4; acquired **one** real public repo via clone path (dev); **GitHub API path never run live**; no production worker | `apps/api/src/acquisition/`; `phase-5-2-status-audit.md`; PR #10 / `8e0121d` |
| **5.3** | Intelligence mapping + attack-surface | PARTIALLY — function-level structure (4); **architecture/attack-surface intelligence NOT STARTED (1)**; protocol model P1/P2/P3 built (4, dev) | `analysis/solidity/`; `protocol-model-p1/p2/p3-evidence.md` |
| **5.4** | Structural smart-contract analysis | PARTIALLY — level 5 on **synthetic** sealed corpora; **FROZEN at `88031fc`**; not tool-compared, not real-world | `eval/results/README.md`; `verify-frozen.sh` |
| **5.4B** | Automated security toolchain | PARTIALLY — assessment (2) **plus** a now-built pinned tools image (forge 1.5.1, Slither 0.11.3, solc set) used by the USX experiment | `security-tooling-assessment.md`; `deploy/tools/tools.lock.json`; `c4-tools-image.md` |
| **5.5** | Specialist research intelligence | PARTIALLY — seven deterministic specialists (5 with 5.4); other classes NOT STARTED | `roadmap-reconciliation` §2 |
| **5.5A** | Weirdness Engine | PARTIALLY — v0 EXPERIMENTAL exists (prototype); formal **definition still not written** | `engine/weirdness/`; ROADMAP §3 |
| **5.5‑APEX** | APEX workstream | AWAITING APPROVAL — shadow/measurement only; prior-art (T‑150) done; explored **2/15** USX contracts, 0 candidates; improvements AP‑0…AP‑10 designed | `apex/`; `apex-weirdness-improvement-plan.md` |
| **5.6** | Independent challenge + review | PARTIALLY — execution validators (4, six classes); **operational human-review loop NOT STARTED (2)** | `analysis/solidity/` validators |
| **5.7** | Research dossiers + reporting | PARTIALLY — dossier builder (4, dev); **no submission-ready template, no human review** | `buildDossier` |
| **5.8** | Frozen benchmarks + learning | PARTIALLY — four sealed corpora + harness (4); **blind rediscovery benchmark NOT STARTED**; **learning NOT STARTED (gated)** | `eval/` |
| cross | Adaptive Research Priority Engine | PARTIALLY — v1 on fixtures/synthetic (4); no real data; must not steer | `adaptive-priority-engine-design.md` |
| op | Live Engine Control Room | PARTIALLY — alpha read-only (3); CR1/CR2 on branch; **not deployed** | `control-room-plan.md` |
| MD | Multi-domain research | NOT STARTED (committed, planning only) | `multi-domain-research.md` |

**Permanent safety boundaries (ROADMAP §G, unchanged):** no active testing without verified scope; no auto-submissions; no unapproved spend;
no production migration/deploy/worker-activation/merge without owner approval; Hunt is out of scope and its repository is not deleted
without explicit owner confirmation; no Vercel; credentials stay with
the owner.

## C. Supporting series B — `execution-plan.md` M1–M11 (foundation execution sequence)

Maps onto Phase 5.x; all `⏸` AWAITING APPROVAL unless noted (source: `execution-plan.md` §2).

| B‑milestone | Meaning | Maps to Phase | Status |
|---|---|---|---|
| M1 | P1 protocol model | 5.3 | COMPLETE (dev) — `protocol-model-p1-evidence.md` |
| M2 | T‑041 identity migration draft (D10 + D1–D9) | 5.0 opp. model | AWAITING APPROVAL (draft) |
| **M3 (series B)** | **Human-review & outcome API** (T‑149 S2) | 5.1/5.6 | NOT STARTED (design) — *not to be confused with C‑M3* |
| M4 | Intake handover (T‑149 S3) | 5.0 | AWAITING APPROVAL |
| M5 | Live **5.2** GitHub API check | 5.2 | BLOCKED (sandbox host allowlist; owner) |
| M6 | P2 then P3 (roles, trust boundaries) | 5.3 | COMPLETE (dev) — P2/P3 built |
| M7 | Migrations applied to a real environment | infra | AWAITING APPROVAL |
| M8 | **First adjudicated outcome on real code** | 5.1/5.6/5.8 | NOT STARTED — *the first point the north-star metric can be measured* |
| M9 | Toolchain sandbox (5.4B) + baselines | 5.4B | PARTIALLY — the pinned sandbox image now exists (dev) |
| M10 | Analyzer classes B–H | 5.4/5.5 | NOT STARTED (dev, no approval needed) |
| M11 | Priority Engine revised experiment (T‑057b) | cross | NOT STARTED |

## D. Supporting series C — `system-understanding-plan.md` M0–M11 (USX experiment) — **where recent work lives**

| C‑milestone | Meaning | Slice/I‑mapping | Status | Evidence / commit |
|---|---|---|---|---|
| **M0** | Preregistration + frozen baseline (`88031fc`) + sealed commitments | S0 (gate G0); G‑ISO | COMPLETE (dev) | `PREREGISTRATION.md`, `G0-APPROVAL.md`, `G-ISO-RESULTS…`, `0050247` |
| **M1** | Chunked blobs (0024) + recall skeleton; APEX/Slither read model by hash | slice S1 (G1) | COMPLETE (dev, draft) — storage built; recall-stage wiring NOT STARTED | `0024_*`; `G1-RESULTS-memory-core.md` |
| **M2** | Memory core substrates (0018–0023) + ANALYSIS_IDENTITIES mirror | — | NOT STARTED | `system-understanding-plan.md` |
| **M3 (series C)** | **Compile profiles** (via‑IR/optimizer/remappings) consumed by Slither/templates/forge (0025) | slice S1; **I1(M3E), I2**; sub-steps M3A–M3E | **COMPLETE (dev)** incl. **real forge+Slither+compileTarget** | `ad8b6e8,62cccd7,d2a0c03,7193751,76f9377,a4999f8,ac7f18a` |
| **M4** | Human triage verdicts + programme knowledge (0028/0029) | — | NOT STARTED | — |
| **M5 (series C)** | **Deployment recipes**: schema, validator, derivation (0026); needs **D4/G‑D4** | slice S2; **I3** | **PARTIALLY** — **I3a schema+static validation COMPLETE (dev)**; **I3b live validation BLOCKED on G‑D4** | `4ff4480`; `research-deployment-recipe-schema.ts` |
| **M6** | Protocol architecture builder (0027 full-plan) + APEX A1–A2 shadow | — / APEX | NOT STARTED | — |
| **M7** | Invariant engine v0 (Foundry) (0030, `engine/invariants/`) | slice S3 (G‑TR/G3); **I5** | NOT STARTED | `usx-vertical-slice-plan.md` §3 |
| **M8** | Hypothesis exchange: leads→campaigns, violations→oracles, linker (0031) | slice S4 (G‑ENF/G4); **I6** | NOT STARTED | §4 |
| **M9** | Engine performance + **combination scorecard**; ablation runner (0032) | slice S5/§5; **I7** | NOT STARTED — *first point a combination benefit can be measured* | §5 |
| **M10** | Scripted pipeline + cost architecture (`scripts/investigate.ts`, 0033) | — | NOT STARTED | §10 |
| **M11** | Acceptance runs (tests 1–4 on sealed S1, test 5 on S2); needs D7 | slice S6/S7 (G5/G6/G7) | PAUSED (Option B / G‑SEAL) | §9 |

### D.1 USX vertical slice S0–S7 ↔ series C (gated)
S0→C‑M0 (G0 ✅, G‑ISO ✅) · S1 memory core→C‑M1+M3 storage (**G1 ✅ dev**) · S2 deployment recipe→C‑M5 (**G‑D4 pending**; G2) · S3 invariant
engine→C‑M7 (G‑TR, G3) · S4 integration→C‑M8 (G‑ENF, G4) · S5 USX run→(G5) · S6/S7 sealed evaluation→C‑M11 (**PAUSED: Option B / G‑SEAL**).

### D.2 Integration roadmap I1–I8 ↔ series C
I1 = **C‑M3E** (Foundry templates) **COMPLETE** · I2 = compile consistency/failure suites **COMPLETE** · I3 = **C‑M5** deployment recipe
(**I3a COMPLETE**, **I3b BLOCKED on G‑D4**) · I4 = APEX AP‑1/AP‑2 (AWAITING independent review; **not started**) · I5 = **C‑M7** invariant
engine (NOT STARTED) · I6 = **C‑M8** hypothesis exchange/linker (NOT STARTED) · I7 = **C‑M9** combination scorecard (NOT STARTED) · I8 =
Sentinel (NOT STARTED; *after* I7 by owner direction). The I-series is a **supporting integration sequence under series C, not a
replacement roadmap**.

**I3 ↔ M5 (established from source; "M5.2" is not defined):** `system-understanding-plan.md:492` defines series‑C **M5 = deployment
recipes (schema, validator, derivation, human correction; draft 0026; needs D4)**; lines 48/516 establish that **D4 = G4 = running the
target's own deploy scripts in the sandbox** (= "G‑D4"). So:
- **I3a (commit `4ff4480`, COMPLETE dev):** the **no‑D4** part of M5 — recipe schema, well-formedness + no-real-secret validation, and
  **static** diamond selector-table validation against the **compiled** ABI. Tests: 9/9 unit; store/validate both DB modes; a real-image
  facet selector-table check. **This is static schema/ABI evidence only — it is NOT proof that USX deploys, initialises or behaves as the
  recipe records.**
- **I3b (BLOCKED — needs explicit G‑D4):** the **D4‑gated** part of M5 — deriving the recipe from the target's deploy scripts and validating
  against a **live in-sandbox deployment** (M5 acceptance: USX ≥ 12/15 contracts deployed; extcodehash, second-init revert, `hasRole`, live
  selector→facet, smoke checks). **Not started; do not begin without G‑D4.**
- **"M5.2":** no source document defines an "M5.2" (no `M5.x` sub-numbering exists). The evidence-based relationship is **I3 → M5**, split by
  the D4 gate above. Phase **5.2** (acquisition) is a separate axis and is unrelated to the deployment recipe. **Closed by the owner:** no M5.2 milestone
  exists in the sources and none is to be invented (Audit discrepancy D10, closed).

## E. Supporting series D — `integrated-research-architecture.md` M0–M11 (APEX integration)
Distinct APEX-centric full plan (M0 preconditions; M2 shared-state; **M3 APEX‑1 assumptions/invariants**; M6 comparative evaluation T‑162).
Status: **DESIGNED / NOT STARTED** (UNVERIFIED beyond design). Its APEX content is tracked operationally via 5.5‑APEX and
`apex-weirdness-improvement-plan.md`.

## F. Dependencies and intended execution order

- **Foundation (canonical):** 5.1 human-review/outcome API (B‑M3) → one production research run → **first adjudicated outcome (B‑M8)** →
  learning (5.8). *This unlocks the north-star metric.* All owner-gated; no production run has ever executed.
- **USX experiment (series C):** M0 ✅ → M1/M3 storage ✅ → **M3 compile-consumption ✅ (I1/I2)** → **M5 recipe: I3a ✅ → G‑D4 → I3b** →
  M6 architecture + APEX AP‑1/AP‑2 → **M7 invariant engine (I5)** → **M8 exchange/linker (I6)** → **M9 scorecard (I7)** → **I8 Sentinel**.
- **Hard rule (carried):** no combined-intelligence or learning claim without it being *demonstrated and measured* (M9). Sentinel (I8)
  comes after M9 has real contribution data.

## G. Preserved paused / postponed work (not abandoned)
Option B isolation + G‑SEAL (**PAUSED**); sealed-set S1/S2 authoring (**PAUSED**, three-layer eval pending); execution-plan B‑M2…M11
(**POSTPONED**, `⏸`); 5.5‑APEX implementation, Weirdness definition, MD, learning/Sentinel (**POSTPONED/committed**). None is deleted here.

## H. What needs owner approval before work can begin
0. **Operational Recovery (first priority, §A★):** each step separately — (1) a read-only current-state check (done 2026-12-02); (2) acceptance of the single-run worker safety review; (3) approval of one specific test target and its boundaries; (4) the one
   controlled run; later (6) any recurring scheduling.
1. Confirm the master structure (A): Phase 5.x canonical; B/C/D supporting.
2. **G‑D4** → I3b (series‑C M5 live recipe validation in the sandbox).
3. APEX independent review → AP‑* (I4).
4. Priority of the next thread: **USX experiment track** (G‑D4/I3b → M7/M8/M9) vs **foundation track** (production run + human-review/outcome
   API, B‑M3/B‑M8).
5. Production M3 connections (production Forge/Slither callers + acquisition-side profile recording) — stay deferred until sign-off.
6. Confirm Option B / G‑SEAL remain paused.

## I. Candidate next milestones (for your decision — nothing is started)

Per your instruction, **no work is recommended to begin**; this lists the candidates so you can choose the next milestone. **I3b and
AP‑1/AP‑2 are explicitly held: do not start.** **Operational Recovery (§A★) is the owner-designated first priority**; its first step is a
read-only state check, and its milestone is the owner-set measure of progress (one controlled investigation from discovery to an
evidence-backed result on the dashboard). Among the remaining tracks below, none is ranked here. Note the original objective is advanced by the
**foundation track**; the USX track is a supporting experiment — **I3a does not make the research system operational.**

**Original-objective (foundation) track — moves the system toward Operational/Proven:**
| Candidate | What it is | Gate / blocker |
|---|---|---|
| **B‑M3 → B‑M8** | Human-review/outcome API (T‑144) → one **production** research run → first adjudicated outcome | Owner-gated; **no production run has ever executed**; unlocks the north-star metric |

**USX experiment track — supporting workstream (series C):**
| Candidate | What it is | Gate / blocker |
|---|---|---|
| **I3b** (C‑M5, D4 part) | Live USX recipe validation in the no-network sandbox | **BLOCKED — needs explicit G‑D4; do not start** |
| **I4 = AP‑1/AP‑2** | APEX dependency sources + shared model by hash (shadow/measurement) | **AWAITING independent APEX review; do not start** |
| **I5 = C‑M7** | Foundry invariant engine v0 | downstream of I3b; G‑TR/G3 |
| **I7 = C‑M9** | Combination scorecard / ablation | first point a combination benefit can be *measured* |

**You asked to decide the next milestone after reviewing this draft and the audit; this document is that input. Nothing has been started,
and neither track is authorised today.**

---
*Consolidated draft prepared from repository evidence; see `MASTER-ROADMAP-STATUS-AUDIT.md` for the discrepancy register and per-claim
evidence. Pending your approval before it is treated as authoritative or any work begins.*
