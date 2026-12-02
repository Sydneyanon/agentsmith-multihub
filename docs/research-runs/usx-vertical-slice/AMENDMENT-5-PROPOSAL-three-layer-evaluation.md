# Amendment 5 (PROPOSAL, 2026-11-30): a three-layer evaluation system (replaces the Amendment 4 authoring route)

> **Status: PROPOSAL / DECISION DOCUMENT. Not in force.** It changes no hash-locked file. The preregistration, the slice plan and the
> isolation plan stand exactly as approved. It takes effect only when the owner approves a dated amendment, and each layer below gets its
> own pre-registered spec (metrics, thresholds, claim) committed **before** that layer is run. S1's first draft stays discarded; the
> exposure record stays.

## 1. Decision context (owner, 2026-11-30)

Forcing an AI-authored sealed set (Amendment 4, option 1) is being set aside. The feasibility gate passed — a fresh model will write the
hard categories — but the real cost is the **production of enough suitable hidden cases** under isolation, which is heavy, uncertain
(mid-set refusal risk) and paid. The owner's direction: **do not hold AgentSmith hostage to one benchmark-authoring method.** Build
evaluation from real, existing vulnerabilities in layers, label each honestly, pause G-SEAL, keep the approval gates. This proposal
compares that against Amendment 4 and sets out how to do it without weakening what any result can claim.

## 2. The one rule that makes this honest

**Each layer supports a different claim, and the claim is fixed to the layer.** Public data never proves blind performance. The layers
are additive evidence, not interchangeable, and no report may promote a weak-layer result to a strong-layer claim.

## 3. A fact that makes layers 1–2 more meaningful than they first look

Contamination from a bug being *public* matters when the solver can **memorise the answer** — i.e. for an AI/LLM-based engine. It does
**not** help a **deterministic** analyzer: Slither, the structural analyzer and the execution validators run the same algorithm whether
or not the bug is famous. AgentSmith's operational core is deterministic (the AI reasoning engine #9 is not operational). So public and
historical sets are a genuine test of **what AgentSmith actually runs today**, subject to one discipline: we must not have **tuned the
engines on those specific cases**. The exposure register already tracks exactly this, and it already shows the split we need.

## 4. The three layers

### Layer 1 — public datasets (capability check)
- **Claim:** "the frozen engines fire on known, labelled vulnerability patterns." A capability and regression check. **Not** blind, not
  novel-discovery, no independence claim.
- **Data, with the register's verdict already recorded:**
  - `smartbugs-curated@230e649…` — logged **blind** in `eval/exposure.json` (not a development input): usable as a held-out capability
    set for the deterministic engines.
  - `crytic-not-so-smart-contracts@020dbdbde…` — logged **seen / tuned**: a **development input**, therefore **burned** — usable only as
    a non-evidential regression check, never counted as a result.
  - SolidiFI — appears only in planning notes, not in the register as used; **verify it is not a development input** before any use.
- **Metrics:** detection rate per labelled class; false positives on any clean/fixed files the set provides. No twins → no FPR_ctrl.
- **Cost/effort:** low; **no author VM, no keys, no spend, no AI authoring.** Runs on disposable databases in the existing sandbox.

### Layer 2 — historical real-world cases (external-validity test)
- **Claim:** "the frozen engines detect **real, confirmed** vulnerabilities from audits and bug bounties." Strong external validity;
  **not** a novelty/independence claim (these were publicly disclosed). For the deterministic engines this is meaningful; any
  AI-reasoning engine result here carries a memorisation caveat.
- **Each case carries (owner's spec):** the original vulnerable code, the vulnerability, the corrected code, evidence it was real, and
  independent confirmation where available. The **corrected code acts as a twin-like control** → an FP-on-fix measure is possible, which
  layer 1 usually lacks.
- **This connects to existing design:** `docs/architecture/security-knowledge-library-design.md` (the historical-bug library you asked
  about earlier). **Critical separation:** a case used as a **test target** must be **held out of any knowledge library the engines
  read** — otherwise it is teaching to the test, and prereg §2.13 forbids an external corpus as an arm input regardless. Target set ≠
  engine input.
- **Contamination discipline:** every case screened against `eval/exposure.json` and the engine freeze (`88031fc`); a case the engines
  were built or tuned against is excluded or logged `seen` and not counted. Fork/RPC-dependent cases are excluded (the sandbox forbids
  RPC).
- **Cost/effort:** moderate (curation, screening, packaging each case to the compile/validator contract). No VM, no AI authoring, no
  paid API. Some human curation time.

### Layer 3 — small sealed, human-authored set (the only blind claim)
- **Claim:** "the engines detect vulnerabilities their authors never saw." The genuinely independent, held-out claim — what the original
  S1/S2 were for.
- **Author:** qualified human security researcher(s) under independent control, blind to the engines (no development role, no sight of
  the template/class tables). Smaller than 21+; the floors and thresholds are set **before** authoring, honestly reflecting the smaller
  n and wider intervals (prereg §3.11 power).
- **Infrastructure already built and preserved:** the author VM, G-ISO, the validator, the sealing/commitment flow and the phone-key
  (KEY-1) path all apply unchanged — only the author changes from an AI session to a human. **G-SEAL is paused, not discarded; this is
  the path that reuses it.**
- **Cost/effort:** money and coordination (a paid human auditor); slowest. Preserved as the path to the strongest evidence, commissioned
  when it is worth it.

## 5. Three-layer vs Amendment 4 (the AI-author route)

| | Amendment 4 (blind AI-authored sealed set) | This proposal (three layers) |
|---|---|---|
| Strongest single claim | Yes — blind, sealed, twinned, category-controlled | Only via layer 3 (preserved, later). Layers 1–2 are weaker-but-honest, available now |
| Evidence available soon | No — needs isolation rebuild, xAI account, cost, refusal risk | **Yes** — layer 1 almost immediately; layer 2 after curation; no VM/spend/AI-authoring for layers 1–2 |
| Safety/isolation burden | High (allow x.ai on VM, new pins, re-verify, new account) | None for layers 1–2; layer 3 reuses the existing, verified author-VM setup |
| Contamination | Clean by construction (novel, sealed) | Managed by the exposure register per case; layers 1–2 openly non-blind |
| Risk it stalls | Real (model may refuse mid-set) | Low for layers 1–2 (no generation); layer 3 depends on commissioning a human |
| Honesty exposure | One strong claim | Three labelled claims; the discipline is in the labelling |
| Fit to what AgentSmith runs today | Tests the full intended claim | Tests the **deterministic core that actually works now**, immediately |

## 6. Gate discipline preserved (nothing skipped)

- The frozen preregistration is **unchanged** until the owner approves a dated amendment; this is a proposal.
- Each layer gets its **own committed spec before it runs**: the exact metrics, thresholds and the claim it supports. No post-hoc
  threshold changes; a change after seeing results voids that layer's result (the existing rule).
- Every result is **labelled by layer**; the north-star metric (independently confirmed non-duplicate vulnerabilities) is only claimed
  where a layer supports it (layer 3, or real production outcomes under Option B).
- The engine commit stays frozen at `88031fc`; the exposure register is the contamination record.

## 7. Effect on G-SEAL and the USX milestones

- **G-SEAL: paused, preserved.** It becomes layer 3's gate. We do **not** claim the original S1/S2 requirements were met; they were not.
- **The USX slice plan** (G1 memory core → … → S6/S7) is unaffected as engineering: it builds capability regardless of which evaluation
  layer scores it. The *evaluation* milestones (M11 acceptance runs) are what this amendment reshapes — into per-layer scored runs.
- **Option B (production worker)** is a fourth, real-world evidence stream (actual confirmed bounty outcomes), independent of all this;
  it proceeds on its own track and its own approvals.

## 8. Recommendation and sequence

1. **Approve this as the evaluation direction** by a dated amendment (I draft it; it edits only the named prereg sections, chiefly §2
   custody/§3 metrics, and pauses G-SEAL explicitly).
2. **Layer 1 first** — cheapest, immediate, clearly labelled weak claim: run the frozen engines on `smartbugs-curated` (held-out) under a
   pre-committed spec; use `crytic not-so-smart` only as a non-evidential regression check. No VM, no spend.
3. **Layer 2 next** — stand up the historical corpus per `security-knowledge-library-design.md`, with per-case exposure screening and the
   target-set/engine-input separation; score with the FP-on-fix control.
4. **Layer 3 preserved** — commission a human-authored small sealed set when the owner judges the stronger claim is worth the cost; it
   reuses the author VM and G-SEAL unchanged.
5. **Do not** present any layer-1/2 result as blind performance.

## 9. Decision requested

- Adopt the three-layer system as the evaluation direction (yes / change)?
- If yes: shall I draft the dated amendment (prereg edit + G-SEAL pause) and the **layer-1 pre-registered spec** first, as the cheapest
  immediate step — no VM, no spend, no authoring — leaving layers 2 and 3 to their own later specs?

No prereg edit, no scoring run and no spend happens until you answer.
