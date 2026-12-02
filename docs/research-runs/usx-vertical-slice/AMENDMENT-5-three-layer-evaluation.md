# Amendment 5 (2026-11-30): three-layer evaluation; G-SEAL paused

> **Status: APPROVED and FROZEN, 2026-11-30 (owner).** A dated amendment in the manner of Amendments 1–3: it records a change agreed
> after G0 and takes precedence from its date. It **does not edit the bytes** of `PREREGISTRATION.md`, `usx-vertical-slice-plan.md`,
> `ISOLATION-VERIFICATION-PLAN.md`, `DECISION-SHEET-G0.md` or `G0-APPROVAL.md`, so the G0 hashes remain valid; the owner's instruction
> was to keep this as a dated amendment rather than silently rewrite the original preregistration. Rationale and the option comparison
> are in `AMENDMENT-5-PROPOSAL-three-layer-evaluation.md`. The sections below state what, from this date, the preregistration's effective
> meaning is where it differs from the frozen text; the frozen text is read subject to this amendment.

## What this amendment changes (precise, section by section)

1. **Evaluation architecture (new, prereg §1 / §3 preface).** The single sealed-benchmark endpoint is replaced by a **three-layer**
   system; each layer carries its own pre-registered spec, committed before it runs, and supports only its own claim:
   - **Layer 1 — public datasets:** a capability / regression measurement of the frozen engines. **Not blind, not independence.**
   - **Layer 2 — historical real-world cases:** detection of real, confirmed, publicly-disclosed vulnerabilities (with their fixes as
     controls). External validity; **not** novelty/independence. Per-case exposure screening; target set kept out of any engine input.
   - **Layer 3 — small human-authored sealed set:** the only layer that supports the **blind** claim; reuses the author VM and G-SEAL.
2. **G-SEAL (prereg §4.3): PAUSED, not met.** The original S1/S2 counts (§2.3) and the AI-authored-set custody (§2.1) are **not**
   withdrawn; they are **deferred** to Layer 3 and explicitly marked "not satisfied." No result may claim the S1/S2 bar was met. The
   discarded S1 draft and its exposure stay recorded.
3. **North-star metric (execution-plan / prereg §1).** Unchanged in definition. It is **claimable only** where a layer or a real
   production outcome (Option B) supports it — i.e. never from Layer 1, and from Layer 2 only with the disclosed external-validity
   caveat. Each reported number is tagged with its layer.
4. **Data-source rule (prereg §2.13): unchanged and reaffirmed.** No external corpus is an arm input. A Layer-2 case used as a test
   target is held out of any knowledge library the engines read (`security-knowledge-library-design.md`).
5. **What does NOT change.** Engine freeze at `88031fc`; strict matching, FDP/FPR_ctrl definitions where twins exist; independent
   evaluation on fresh VMs for Layer 3; the exposure register as the contamination record; no post-hoc threshold changes; the approval
   gates.

## Not in this amendment
No engine change, no production change, no new spend. Layers 2 and 3 get their own specs later. Layer 1 is registered
separately in `eval/layer1/REGISTRATION.md` (committed before its run). This amendment edits no frozen file; it is the dated record.
