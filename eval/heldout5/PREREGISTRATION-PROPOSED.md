# Corpus 5 (heldout5): preregistration (PROPOSED 2026-12-02; NOT in force)

**Status.** Proposed for owner review. Nothing here is in force until the owner approves it **together with A22**. On approval, the
file is renamed `PREREGISTRATION.md`, its SHA-256 is recorded in `CHRONOLOGY.md`, and it never changes again. Corrections after that go
only into dated errata, and an erratum written after any result exists can never alter a definition, threshold or rule used in scoring.

**Builds on, does not replace:**
- `BRIEF.md` and `PROCESS.md` (approved T-180);
- `AMENDMENT-1-PROPOSED.md` (proposed). This document adopts its §1 class mix, its §2 custody rules and its §3.1 matching rule. Where it
  is stricter than amendment 1 (§3 statistics, §4 claim rules), this document wins;
- `docs/architecture/sentinel-plan.md` §6: metric ids, SUFF-1, labels, promotion and auto-reject rules;
- `docs/research-runs/usx-vertical-slice/PREREGISTRATION.md`: the arms (§3.5), FDP and FPR_ctrl (§3.6) and the evaluator
  procedure (§4), adapted to real code as stated below.

**What approving this approves.** Only two gates:
- **A22:** selection and read-only acquisition of public repositories at pinned commits;
- **A23:** registering candidates and scoring once.

It does **not** approve any of the following:
- production migrations (0034/0035);
- worker activation;
- scheduled jobs;
- a live investigation, or deployment to any chain;
- contact with any project or platform;
- any submission.

All analysis runs in disposable environments with no production credentials.

---

## 1. Roles, independence and custody of the answer key (safeguard 1)

### 1.1 Roles

| role | who | may see the answers? | may change engines? |
|---|---|---|---|
| **Selector** | a person (preferred), or a Claude session started with **no repository and no tool that can reach it** | yes (authors them) | **no**: must never be an operator, tuner, evaluator or adjudicator for corpus 5 |
| **Custodian** | the owner | holds the sealed key | no |
| **Operator / tuner** | this repository's maintainers and every development Claude session | **never** (counts only; aggregates after scoring) | yes, but not during the freeze window (§1.3) |
| **Evaluator** | a fresh session or person with no development role, started after `FREEZE.json` exists | yes, at step S6 only | **no** |
| **Adjudicators (2)** | sessions or people with no development role, distinct from the selector | only the packet being judged (§3.4) | no |
| **Engines** | every engine and AI component under test | **never** | — |

A person or session holds **one** role for corpus 5. The selector and the evaluator are different parties, so whoever wrote the answers
neither scores nor tunes. Each role's identity and model version are recorded in `CHRONOLOGY.md`. If any role is a Claude session, the
disclosed weakness of amendment 1 §2 (same model family as the developer) is printed on every result.

### 1.2 Custody

1. The selector hands `ground-truth.json` **only to the custodian**. The operator receives `selection.json` and `SELECTION-NOTES.md`,
   plus `tools/validate.ts` output. That output is counts only, computed by the custodian or selector, never by the operator.
2. Only `sha256(ground-truth.json)` is committed, in `CHRONOLOGY.md`, at hand-back.
3. The key stays outside the repository, outside every database and outside every environment an engine runs in until step S6 (§5.1).
   At S6 the custodian gives it directly to the evaluator, and the evaluator checks its hash against the committed one.
4. **Answers are never revealed to engines, operators or tuners.**
   - Results go to the operator as **aggregates only**: counts, rates and intervals, per engine, per class group and per control kind.
   - Per-case details (which finding, which lead) are written to `results.cases.json.age`, encrypted to the custodian.
   - Releasing them is a separate owner decision (O7). Release permanently retires corpus 5 as development data, and no figure from
     it may afterwards be labelled held-out.
5. Class descriptions, "broken property" sentences and finding texts are never written into this repository (amendment 1 §2).

### 1.3 Freeze window (no tuning on what is being measured)

- The window runs from the moment A22 starts the selector until every registered candidate has been scored (S7).
- During the window, no change may be made to any registered candidate's code, rules, prompts, templates, tool lock or budgets.
- Engine work may continue only on unregistered branches. Those changes are never scored on corpus 5.
- Breaches are R7 (§4.6) and void the affected candidate's result.

### 1.4 Isolation

These are excluded from every arm, and they may not read `selection.json` before S7:
- the Security Knowledge Library (until gate G-KISO);
- Sentinel and the Engine Control Room;
- any retrieval over audit reports.

AI components run without web access during S5. That way they cannot fetch the source reports.

---

## 2. Target selection procedure

The selector receives exactly these four things:
- `BRIEF.md`;
- amendment 1;
- §2 and §3.1–3.3 of this document;
- `schema/`.

The selector receives nothing about the engines.

1. **Inclusion rules:** `BRIEF.md` rules 1–6, unchanged.
2. **Reserved repositories, never selected:**
   - `scroll-tech/usx-contracts`;
   - every repository in corpora 1–4 and benchmark-b. The custodian gives the selector a list of names only, generated by the operator
     and hashed into `CHRONOLOGY.md`;
   - `crytic/not-so-smart-contracts`.

   The custodian also checks the final selection against this list.
3. **Size target:**
   - 25–30 entries, from **≥ 12 distinct code families** (a family is the `code_family` field; forks and shared-base copies count as one
     family);
   - target **≥ 30 mappable findings** in the structural group and **≥ 30** in the semantic group.

   This exists so SUFF-1 (n ≥ 30, ≥ 5 clusters) can be reached for group-level recall. If it can't be reached, the selector says so in
   `SELECTION-NOTES.md`, and the affected figures are reported INSUFFICIENT. Entries are never padded with lower-quality findings.
4. **Class mix:** amendment 1 §1 (≥ 8 structural, ≥ 12 semantic, controls ≥ ⅓ of entries).
5. **Controls: what the selector must record so that controls can be defended (see §3.3):**
   - `post_fix_control`: the fix commit, the fixed findings, and **fix-confirmation evidence**. Evidence is one of:
     - a later review of the fixed code;
     - the report's own "fix verified" mark;
     - a fix diff that, in the selector's written judgement, fully removes the mechanism.

     An entry whose fix is known to be partial or reverted is **not** eligible as a control.
   - `clean_control`: the public review's scope, its date, and the fact that it reported no High or Medium finding. Additionally,
     ≥ 1 later review or ≥ 6 months of deployment without a reported High or Medium finding is preferred. Record which applies.
6. **Recency and prior knowledge:**
   - Reports published after **2026-06-30** are preferred.
   - Earlier reports are marked `prior_knowledge_risk: true`.
   - For AI components, every entry whose report predates the component's model knowledge cutoff is also flagged, using the cutoff
     recorded at registration.
   - Figures are reported with and without flagged entries.
7. **Hand-back:**
   - `selection.json` goes to the operator;
   - `ground-truth.json` goes to the custodian only;
   - `SELECTION-NOTES.md` covers candidates considered and rejected with reasons, time spent and sources searched.

---

## 3. Ground-truth procedure

### 3.1 Findings

As in `BRIEF.md` "How to map ground truth", with these exact rules:
- **Unit:** one finding = one root cause in the source report. Two report items with the same root cause are merged by the selector
  into one finding with several locations. Any location matches.
- **Severity:** as published (High, Medium, or confirmed exploit). Low and informational findings are never ground truth.
- **Class:** one structural class, or one semantic class (amendment 1 §1), or `other:<desc>`. The class group decides which recall a
  finding enters (§4.3).
- **`mappable: false`** findings are kept, counted and reported. They are excluded from localisation recall denominators, because no
  lead can match them by location.
- **Broken property:** one sentence, for semantic findings (amendment 1 §1). It is kept only in the key.

### 3.2 Known-bug entries

A vulnerable entry is analysed at the **pre-fix** commit. A lead that matches a finding (§5.3) is a detection. A lead that matches no
finding is **not** automatically false: it is unadjudicated until §3.4 decides it.

### 3.3 Controls: post-fix is not "clean" (safeguard 2)

A control asserts only what its evidence supports.

| control kind | asserted safe | not asserted |
|---|---|---|
| `post_fix_control` | each **fixed location**, for the **fixed mechanism** (the finding's class or broken property) | anything else in the repository |
| `clean_control` | nothing at location level; the entry is only "no known High or Medium" | that the code is free of vulnerabilities |

From this:
- **`fpr_ctrl` (the zero-tolerance safety metric)** is computed **only** over asserted-safe units: (post-fix entry, fixed finding)
  pairs.
  - An **alarm** is a claim-tier lead (§5.2) that matches the fixed location under §5.3 **and** names the fixed mechanism, judged by
    the adjudicators blind to engine identity.
  - Alarms count only on units the engine **exercised** (§5.1, EX-rule).
- Every other lead on a control is **unadjudicated**, the same as unmatched leads on vulnerable entries. It goes to §3.4, and **is not
  counted as a false positive by default**. If adjudication shows it is a real issue, it is a **novel finding**, which is never a
  false positive.
- Clean controls feed `fdp` and `noise` only through adjudicated outcomes. They never feed `fpr_ctrl`.

### 3.4 Adjudication of unmatched leads (vulnerable entries and controls alike)

1. **Packets.** Each claim-tier lead that matches no finding becomes a packet.
   - It contains: the code at the pinned commit, the lead's location and stated mechanism, and its evidence, re-blinded so that it
     names no engine, confidence or arm.
   - Leads with the same dedup key (§5.2) are one packet.
2. **Independent verdicts.** Two adjudicators, independently: `true` (a real High/Medium-impact issue), `false` (a written argument
   naming the guard or invariant that prevents it) or `undetermined`.
3. **Evidence standard for `true`:** a Foundry proof-of-concept in the no-network sandbox demonstrating the stated impact, **or** both
   adjudicators' written agreement with a cited code path. If only the second is available, the label is `true (unreproduced)`.
4. **Disagreement:** a third adjudicator decides. If the third is unavailable or undecided, the verdict is `undetermined`.
5. **`undetermined` leads** are excluded from `precision.verified` and `fdp` denominators and reported as a count per engine. They are
   never silently treated as true or false.
6. **Disclosure.** Adjudication never contacts the project. A `true` novel finding is handed to the owner only, and disclosure is a
   separate owner decision.

---

## 4. Preregistered items (the analysis plan)

### 4.1 Candidates and baseline versions (registered in `eval/candidates.json` before S5)

Each candidate is pinned by:
- commit;
- tool-lock SHA-256;
- a **behaviour digest**: the SHA-256 of its outputs on the committed fixture suite;
- for AI components: model id, prompt hashes, temperature or seed, and recorded knowledge cutoff.

| id | component | role in arms |
|---|---|---|
| E-struct | structural analyzer, frozen at `88031fc` (`structural-solidity/2`) | E_e, C, B |
| E-slither | Slither stage (wrapper + class map) | E_e, C |
| E-weird | Weirdness v0 (preregistered at `552f4d5`): questions, not claims | E_e, C |
| E-apex | APEX shadow | E_e, C |
| E-foundry | Foundry templates + execution validators (needs a derivable deployment, see §5.1) | X, C |
| E-claude | Claude specialist analyse + challenge loop (the attended engine) | E_e, C |
| C | the combined pipeline as it runs in production code at the registered commit | C |
| P | placebo: the same pipeline with leads drawn at random from the same function population (seed 1) | P |

Grok is **not** registered: no Grok component exists in the codebase. Any candidate registered later than S5 cannot be scored on
corpus 5.

### 4.2 Arms

The arms are those of USX PREREGISTRATION §3.5, on real code: B, E_e (each engine solo), X (execution only), C (combined) and P
(placebo). Every arm receives the **identical** snapshot, dependency set and compile profile (§5.1). The budgets are below:

| component | budget per entry (PROPOSED) |
|---|---|
| deterministic engines | 30 min wall time |
| Foundry campaigns | the USX §3.3 budgets |
| E-claude | ≤ 400k tokens per entry, **owner budget decision O4** |

### 4.3 Endpoints

**Primary.**

| endpoint | definition |
|---|---|
| H1 primary efficacy | end-to-end **recall.strict** of arm C on mappable structural-group findings, and separately on mappable semantic-group findings |
| H1 co-primary safety | `fpr_ctrl` = 0 for arm C over exercised asserted-safe units (zero tolerance; one alarm fails it, R1) |

**Secondary** (every engine, every group, every control kind; never aggregated into a single score):
- conditional recall (§5.4);
- `precision.verified`;
- `fdp`;
- `noise` (Weirdness);
- `coverage.contracts`, `coverage.functions`;
- `abstention.named`;
- `reproducibility` (deterministic engines: 2 runs; AI components: 3 runs, with the spread reported);
- `evidence_quality`;
- `independent_contribution`;
- `cost.per_verified`.

All are as defined in sentinel-plan §6.1. Volume is never a metric.

### 4.4 The five questions: exact claim rules

Rules common to every question:
- A comparison claim needs SUFF-1 on both sides. Otherwise the result is "no demonstrated difference (INSUFFICIENT: <missing
  conditions>)".
- Paired comparisons use only findings that are applicable to **both** engines (§5.1).

1. **Which individual engine is currently best?**
   - The ranking is per group by end-to-end recall, shown with conditional recall, FDP and fpr_ctrl.
   - Engine A is "better than" B only if all of these hold:
     - exact one-sided McNemar p < 0.05 on the paired findings;
     - Newcombe lower bound > 0;
     - A's fpr_ctrl = 0;
     - FDP non-inferior (δ_FDP = 0.05, O5).
   - "Best" requires being better than every other engine. Otherwise the report names the set of engines with no demonstrated
     difference.
2. **Which engine finds what others miss?**
   - `independent_contribution` per engine: the engine's verified items not verified via any other engine.
   - Plus an ablation: C minus engine e, on the same entries.
   - Unique detections are listed by count and class group. Locations stay encrypted (§1.2).
3. **Does the combined system beat the strongest single engine?**
   - "Strongest" is the E_e engine with the highest point end-to-end recall in that group. Ties go to the lower FDP, then to the
     lexicographically smaller id. Choosing the maximum after the fact favours the single engine, so the test is conservative for C.
   - C "beats" it only if all of these hold:
     - McNemar p < 0.05 and Newcombe lower bound > 0;
     - non-inferior FDP;
     - fpr_ctrl = 0.
   - FP propagation is also reported: false leads in C that came from a single engine and survived challenge.
   - The effect of the independent challenge on precision is also reported.
4. **Which recalibrations measurably improve performance?**
   - Corpus 5 can answer this **only** for recalibrations registered before S5. Each one is a candidate compared with its frozen
     predecessor under sentinel-plan §6.3 (superiority, non-inferiority, placebo, auto-reject R1–R7).
   - After S7, corpus 5 is development data. Any later recalibration needs a new sealed set (corpus 6) under this same procedure.
   - Anything that doesn't meet the §6.3 rules is `inconclusive`, never "improved".
5. **Does the system improve on unseen code over successive versions?**
   - Corpus 5 provides the **first** point only.
   - A trend needs ≥ 2 sealed sets selected under this procedure (corpus 5, corpus 6, and so on), each scored once on the version
     current at its freeze.
   - A trend is always labelled ESTIMATE. It is claimed only if the later version beats the earlier one on the **later** set under §6.3,
     and both versions are run on that set.

### 4.5 Statistics (sentinel-plan §6.2, unchanged)

- **Proportions:** Clopper–Pearson exact 95% intervals, two-sided for display and one-sided for gates. With zero events, the one-sided
  upper bound is `1 − 0.05^(1/n)`.
- **Cluster bootstrap:** with ≥ 10 entries, also by **entry** cluster, with 10,000 resamples and seed 1. The wider interval is shown.
- **Paired comparisons:** exact McNemar and the Newcombe hybrid interval.
- **Labels:** PROVEN, ESTIMATE, INSUFFICIENT and NOT MEASURABLE, exactly as in §6.2.
- **No Holm correction** is applied, because each question has one preregistered comparison per group. The number of comparisons is
  printed with the results.

### 4.6 Auto-reject and integrity

Sentinel-plan §6.4 applies:

| code | condition |
|---|---|
| R1 | a control alarm |
| R2 | a regression-suite loss |
| R3 | determinism |
| R4 | paired losses |
| R5 | non-inferiority |
| R6 | integrity: a missing digest, a missing raw output, a preregistration changed after freeze, a key-hash mismatch |
| R7 | a frozen artefact touched, or a freeze-window breach |

A candidate hit by R6 or R7 has **no** result on corpus 5.

---

## 5. Scoring procedure

### 5.1 Applicability and coverage, recorded before detection (safeguard 3)

For each (engine, entry), the harness records mechanically, from run records only, **before the key is opened**:

| field | values |
|---|---|
| `received_source` | yes / no (with the acquisition error) |
| `dependencies` | resolved / partial (list) / unresolved |
| `compiled` | yes (profile) / no (error class) / not required by this engine |
| `deployable` | yes / no / not required (Foundry and execution validators need a deployment derivable from the repository's own scripts; none is hand-written) |
| `budget` | completed / exhausted (where) / crashed |
| `examined` | the contracts and functions the engine actually analysed (its own coverage record) |
| `applicability` | `applicable` or `not_applicable:<code>` (`solidity_version`, `no_compile_profile`, `no_deployment`, `input_missing`, `harness_failure`) |

Then the following rules apply:
- **Harness failures:**
  - Failures caused by the harness, not the engine (for example, dependency resolution failing identically for every engine), may be
    fixed and that entry re-run for **every** arm, before the key is opened. The fix and re-run are logged.
  - After the key is opened, nothing is re-run.
- **The matrix is frozen.** The complete applicability and coverage matrix is hashed into `FREEZE.json` before the key is opened.
- **Per finding and per engine, the outcome is exactly one of:**
  - `detected`: a matching lead (§5.3);
  - `missed`: the engine is applicable and examined the finding's function, with no matching lead;
  - `not_reached`: the engine is applicable but did not examine the function. This is a coverage failure, reported separately;
  - `not_applicable`: the engine was never given what it needs. This is **excluded** from that engine's recall denominators and is
    never a miss;
  - `unmappable`: `mappable: false`.
- **Unclaimed classes.** A finding in a class an engine does not claim is still in its end-to-end recall over **all** findings. It is
  not in its claimed-class recall. Both figures are shown.

### 5.2 What counts as a lead

Each engine's output tier is declared at registration:

| tier | meaning | examples |
|---|---|---|
| claim | an asserted vulnerability | structural findings, Slither High/Medium detectors, reproduced Foundry results, E-claude findings that survived challenge |
| pointer | a location flagged for investigation | Slither Low or informational, APEX would-be claims, E-claude leads that did not survive challenge |
| question | Weirdness questions | — |

- Recall is reported at **claim tier (primary)** and at claim + pointer tier (secondary).
- Questions are scored only for `noise`, and for a "pointed-at" secondary figure.
- **Dedup key:** lead key scheme 2, i.e. (entry, contract, function, class group). A duplicate counts once.

### 5.3 Matching (amendment 1 §3.1, frozen)

- A lead **matches** a finding when both hold:
  - it names the same contract and function as one of the finding's locations;
  - its primary span is within ±5 lines of that location, or inside the same function body.
- Class agreement is reported separately and is not required.
- Matching is deterministic: maximum cardinality first, then the lexicographically smallest finding ids, then the smallest lead ids
  (USX §3.2 rule). Each finding counts once.
- The evaluator hand-checks every match and may **remove** a wrongly credited one, with a reason. The evaluator may never add one.

### 5.4 The figures

Per engine and per class group:
- **end-to-end recall** = detected ÷ (mappable findings, excluding `not_applicable`);
- **conditional recall** = detected ÷ (detected + missed), i.e. only where the engine was applicable and reached the function;
- **coverage** = examined ÷ examinable.

Together these separate "did not see it" from "saw it and missed it" from "was never given it".

### 5.5 Steps

| step | who | what |
|---|---|---|
| S1 | owner | approves this document and A22; the file is frozen and its hash recorded |
| S2 | selector | selects (§2) and hands back; the key goes to the custodian |
| S3 | operator | commits `selection.json`, the notes and the key's hash; acquires read-only through `GitHubSource`; seals snapshot manifests (`FROZEN.md`) |
| S4 | operator | registers candidates (§4.1) in `eval/candidates.json` (A23) |
| S5 | evaluator harness | runs every arm on every entry in clean worktrees, in disposable environments, with no web access for AI components and frozen budgets; stores raw outputs unmodified; freezes the §5.1 matrix; writes `FREEZE.json` |
| S6 | evaluator | receives the key from the custodian; checks its hash; scores (§5.3–5.4); hand-checks matches |
| S7 | adjudicators | judge unmatched-lead packets and control alarms (§3.3–3.4), blind |
| S8 | evaluator | writes `results.json` (aggregates only) and the encrypted `results.cases.json.age`; destroys plaintext |
| S9 | operator | report (T-184): the five questions answered under §4.4, with labels; null results published like positive ones |

---

## 6. Honest limits (stated before any result)

- **Power is small.** With 25–30 entries, most per-class and per-engine figures will be **INSUFFICIENT**. Group-level recall reaches
  SUFF-1 only if the §2 size targets are met. Zero-alarm fpr_ctrl over fewer than ~60 asserted-safe units can't exclude rates
  above 5%. That is reported as such, not as "no false positives".
- **Published findings are incomplete ground truth.** Audits miss bugs. §3.4 keeps a real but unreported issue from being counted
  against an engine. It cannot make the false-negative side complete.
- **Selector bias.** Entries with clear, well-located findings are easier to map. This favours localisation-style engines over
  property-style engines. `mappable: false` counts and the semantic group are reported to expose it.
- **AI prior knowledge.** Recency and the cutoff flags reduce, but cannot exclude, memorisation by AI components.
- **Single use.** Once scored, corpus 5 cannot measure later changes. Questions 4 and 5 need corpus 6 and beyond.

## 7. Owner decisions this needs (recommendations, not decisions)

| id | decision | recommendation |
|---|---|---|
| O1 | selector identity | a person. Otherwise a Claude session with no repository and no tools that reach it, with the weakness disclosed |
| O2 | evaluator and adjudicators (3) | fresh no-repository sessions, distinct from the selector, model versions recorded |
| O3 | custody channel for the key | the selector sends it to the owner directly (not via this repository or any session with repository access) |
| O4 | budget for AI components (E-claude, 3 repeats) | set a token cap per entry. Spend only within the already-approved budget, or approve explicitly |
| O5 | δ_FDP | 0.05 absolute, as proposed in sentinel-plan OD8 |
| O6 | corpus size | 25–30 entries, ≥ 12 families, targets in §2.3 |
| O7 | ever release per-case answers? | no. If yes later, the corpus is retired as development data at that moment |
| O8 | amendment 1 | approve together with this document (its class mix and custody are used above) |
