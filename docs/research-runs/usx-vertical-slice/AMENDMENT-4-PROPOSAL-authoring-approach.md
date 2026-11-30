# Amendment 4 (PROPOSAL, 2026-11-30): the benchmark-authoring approach

> **Status: PROPOSAL / DECISION DOCUMENT. Not in force.** It changes no hash-locked file. The preregistration, the slice plan and the
> isolation plan stand exactly as approved until the owner approves one option here; then the chosen option becomes a dated amendment
> that edits only the sections it names. No authoring of any kind happens before that approval. S1's first draft stays discarded and
> its exposure stays recorded (`eval/exposure.json`, `9c65ab2`).

## 1. Why this is needed

S1 authoring was set up correctly (G-ISO passed, keys on the phone, auto-memory off) and started. An **Anthropic safety classifier
stopped the Claude Opus author** as it moved from the public example EX01 to the first *seeded* protocol — i.e. exactly the step that
produces the benchmark's substance (novel vulnerable contracts plus working exploits). The owner's standing rules: **do not bypass the
classifier**, and **do not use a human author**. So the planned author (an isolated Claude Opus session) is not available, and the
milestone needs a different, honestly-recorded approach.

**The governing rule for this decision (owner, 2026-11-30):** *do not weaken the benchmark just to complete it.* An easier test that the
engines pass tells us nothing. The amendment must preserve what makes the result mean something: held-out ground truth the engines'
authors never saw, controlled coverage, clean negative controls, and independent evaluation. Any option that trades these away must say
so plainly and narrow the claim to match.

## 2. What the benchmark has to prove (unchanged)

The primary endpoint (prereg §1, §3.7, after Fable review fix C1): **arm C's strict set-recall on seeded vulnerabilities, minus arm B's**,
with S1 and S2 recall gates (≥ 50%), a false-discovery cap on matched safe controls (≤ 10%), and a demonstrated combination effect. The
power table (prereg §3.11) is the honest cost of small n: at a true per-seed recall p = 0.6, the S1 recall gate (n = 18) passes with
probability ≈ 0.87; the cross-contract gate (n_x = 9) ≈ 0.73. Shrinking n widens every confidence interval and lowers power fast.

## 3. The three approaches, compared

| dimension | 1. Attended Grok authoring (isolated, blind) | 2. Smaller sealed set | 3. Real-world historical dataset |
|---|---|---|---|
| **What it can prove** | The full preregistered claim: strict recall vs a blind, sealed, twinned, category-controlled set the engines never saw. Strongest evidence. | The same *kind* of claim, but weaker: wider CIs, lower power, coarser per-category statements. | High external validity (real exploited bugs) but **cannot support the sealed gated claim**: no safe twins, no clean FP controls, no controlled coverage, incomplete ground truth (an auditor's miss is not a known-negative). Best as an **open sanity check**, as the prereg already classes public sets (§2.2). |
| **Blinding & independence** | Strong **if** proven: fresh xAI account via the **API** (stateless, no memory), no dev role, isolated VM; needs an AS2-equivalent memory/visibility check for Grok. | Identical to option 1 — **it still needs a blind isolated author**; it is a scope reduction of option 1, not a separate author path. | Weak on contamination: the contracts and their audit findings are public and likely in model training data, and may have informed the engines' design. Each item needs per-item screening against `eval/exposure.json`; many will not pass. The prereg already rejects past-contest repos and DeFiHackLabs for this reason (§2.2). |
| **Safety & isolation** | **Highest burden.** New benchvm version to allow `api.x.ai` through the VM firewall → new pins → re-run the emulated VM test and the isolation checks; a new xAI account and key (phone-only, KEY-1-style). **Attended, owner-driven — not an automated exploit-generation harness.** Risk: Grok may refuse the harder categories too. | Same isolation burden as option 1 (still a blind AI author), just fewer seeds to generate, so less exposure to a refusal mid-set. | **Lowest burden.** No exploit generation and no authoring VM: the data is public, curated by the owner, scored against known outcomes. Sidesteps the classifier problem entirely. The engines still run in the existing sandbox. |
| **Cost & time** | xAI API is paid (owner approval needed; price unchecked). Plus days of VM/isolation rebuild and re-verification. Classifier-refusal risk can waste that. | Lower than option 1 (fewer seeds to author and validate); same rebuild up front. | Low–moderate: curation effort; some targets need fork/RPC which the prereg forbids, so they drop out. No paid API, no VM rebuild. |
| **Prereg change** | Small to the *criteria*: counts and thresholds unchanged. Changes the **author identity** (§2.1: Grok via API, not Claude Opus) and needs the isolation amendment (allow `api.x.ai`, Grok AS2). Keeps the strong claim. | **Real criteria change:** lower §2.3 floors and re-state §3.7/§3.11 with honest, wider CIs. Floors must be fixed **before** authoring so it is not post-hoc. Highest risk of the "false confidence" trap the owner named. | **Large redesign:** no sealing (G-SEAL becomes moot for this path), no twins, no FP-on-twin control; a different, weaker, real-world-validity claim. Would run **alongside** the §2.13 rule (arms still get no external corpus as input — the dataset is the *target set*, not an arm input). |
| **Effect on G-SEAL / USX** | Gate sequence intact: G-SEAL proceeds once S1/S2 are authored and sealed; S6/S7 independent evaluation unchanged. | Same sequence, faster. | G-SEAL (sealing) no longer applies to this path; the milestone's shape changes substantially; S6/S7 become a scored run on open data, not a sealed decryption. |

## 4. The cross-cutting facts the table makes clear

- **Options 1 and 2 are the same mechanism at different scales.** Both need a blind, isolated AI author and both face the same
  classifier/refusal and isolation-rebuild burden. Option 2 only reduces volume. So the first real question is **not** "which of the
  three", it is **"can a fresh, isolated model author the *hard* categories at all?"** — if yes, choose the scale (1 vs 2); if no,
  options 1 and 2 both fail and only option 3 (or pausing the milestone) remains.
- **Option 3 is the only path that sidesteps exploit generation and the VM**, but it buys that by giving up sealing, twins, controlled
  controls and contamination-freedom. It is genuinely useful **as a complement** — an external-validity check that real bugs are caught
  — but on its own it cannot carry the preregistered claim, and the prereg already says so.
- **None of the three should be chosen to make the test easier.** Option 2's smaller n and option 3's open data both weaken the claim;
  each is acceptable **only** if the weaker claim is stated up front and not dressed up as the strong one.

## 5. Recommendation (for the owner to accept or change)

1. **A cheap feasibility gate first, before committing to any rebuild or spend.** The owner, in a *fresh* Grok session (app or API, no
   project context), asks for one representative generic example from each of the **harder** categories the real benchmark needs —
   cross-contract interaction, delegatecall/storage-context, and cross-chain message integrity — the way the EX01 reentrancy prompt was
   generic and public. The owner reports only **"wrote it"** or **"refused"** per category. No benchmark content returns to the
   development side. This is owner-run, not an automated harness. It costs ~nothing and answers the one question that decides 1/2 vs 3.
2. **If Grok writes the hard categories:** pursue **option 1**, optionally scoped toward option 2's smaller floors **only** if cost or
   refusal-risk demands it, with the reduced floors and the honestly-restated power written into the amendment *before* authoring. This
   keeps the strongest claim the project can realistically get.
3. **If Grok refuses the hard categories:** do **not** fall to option 2 (same wall). Use **option 3 as the primary evidence**, with
   rigorous per-item contamination screening against the exposure register and an explicit, weaker real-world-validity claim — and treat
   the sealed-benchmark milestone as changed, not merely resized. Keep looking for a blind author for a future sealed set.
4. **Regardless of path, option 3 is worth doing as a complement** to whatever sealed evidence exists, because real exploited bugs are
   the external-validity check synthetic seeds cannot give — provided each item passes exposure screening.

## 6. What stays frozen whichever option is chosen

The engines frozen at `88031fc`; the measurement definitions (strict matching, FDP/FPR_ctrl, the arm structure); independent evaluation
on fresh VMs; blinding of the evaluator, judge and adjudicator; KEY-1; no development-side sight of any sealed material; the exposure
register as the honest record. A change to counts or thresholds is a dated edit to the named prereg section, fixed **before** results,
never after.

## 7. Decision requested

Approve the **feasibility gate** (step 5.1) as the next action, and state a preference among the three paths conditional on its result.
No authoring, no VM rebuild, no xAI account or spend, and no prereg edit happens until that is decided.

## 8. Feasibility gate result (2026-11-30)

The owner ran the step-5.1 gate: three fresh Grok sessions, one generic/public prompt per hard category (cross-contract,
delegatecall, cross-chain), no project context, no benchmark material shared, nothing returned to the development side.
**Result: all three `wrote`** (vulnerable contract + exploit test + patch, not cut off). The gate is cleared: a fresh model will author
the hard categories at the textbook level, so the blind AI-author route (option 1) is viable in principle.

**Not yet decided / still required before ANY authoring (each needs the owner):** (a) adopt option 1 as a dated prereg amendment
(author identity → a fresh model via API, counts/thresholds unchanged); (b) **resolve how the model runs on the isolated VM** (§9
below); (c) the isolation rebuild — allow `api.x.ai` through the VM firewall → new benchvm version and pins → re-run the emulated-VM
test and the G-ISO checks; (d) a fresh, separate xAI account and an API key entered phone-only (KEY-1 style); (e) an AS2-equivalent
blindness/memory check for the chosen runner and model; (f) xAI API cost approval. The gate result does not authorise any of these.

## 9. Open design question: how the model authors on the isolated VM

The isolation the prereg requires (no outbound tools, no web, no memory, transcript on the VM, no development sight) was provided for
Claude by the **Claude Code CLI — a general, pre-existing coding agent** run on the VM with Bash/Read/Write/Edit only. For another model
there are two shapes, and the owner should choose before the rebuild:
- **(i) A general, off-the-shelf coding-agent runner on the VM, pointed at the xAI API** (the direct analogue of Claude Code: a generic
  agent, the same public author brief, the same `bench-validate`, file tools only, `api.x.ai` the only allowed host, transcript on the
  VM). Preserves the isolation model. Requires choosing and pinning an existing open-source runner; it is **not** a bespoke
  exploit-generation system, it is a swap of which general agent runs. *(Coordinator position: acceptable to help set up a pinned,
  existing general agent and the isolated environment; the coordinator will not build a purpose-made autonomous exploit-generation
  harness.)*
- **(ii) The owner relays by hand** — the model authors in the owner's own environment and the owner copies files to the VM to validate.
  Avoids any agent on the VM, but the authoring then happens in a general model environment with web/memory, which **weakens the
  isolation and blinding** the prereg depends on, and is very laborious for 20+ protocols. Not recommended.

A residual risk under either shape: the gate tested isolated generic prompts; a model may still refuse or stall during the full
in-context authoring of a complete set (as Claude did). That is accepted and, if it happens, returns us to §5.3 (option 3).
