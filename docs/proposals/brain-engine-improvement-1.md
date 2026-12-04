# Proposal: the Brain improves all five engines, and requests new ones when the evidence justifies it

**Status: REVISION 8, AMENDED 2026-12-04 (DRAFT for the owner's review). Revision 5 is approved for development; stage 1 is built and deployed (`76c34cf`). Revisions 6, 7 and 8 are drafts: nothing in them is built or approved. Owner decisions recorded 2026-12-04: D-3 yes, E-1 yes. The six owner amendments of 2026-12-04 are listed in §0.5. Stage 2 is not started.** Revision 1 (`55f2ae7`) was
reviewed by the owner, who supported the design and asked for the changes below. The owner's decisions are recorded in §0.

## 0. Owner's decisions (2026-12-03) and what this revision changed

| question | decision |
|---|---|
| 1. Weirdness in the daily cycle | **Yes.** Offline; results recorded. |
| 2. Foundry offline templates | **Yes.** Sandbox only: no network, no RPC, no production execution. |
| 3. APEX on Library entries | **Yes.** Measurement only; no promotion; its production status does not change. |
| 4. Thresholds and pass rules | Direction accepted; details revised (changes 1 and 2 below) before anything is computed. |
| 5. Reports into the hub | **A:** reports reach the hub with normal releases. No new production endpoint or migration. |
| 6. Separate grading session | **Yes, from the beginning.** The builder neither sees the grading examples nor influences grading. |

**Changes the owner asked for, and where they are:**
1. **The evaluation split is by repository or project first, then by vulnerability group.** Related vulnerable and fixed versions
   stay together (§7.1).
2. **False alarms are reported as counts, never as a rate,** until there is enough evidence for one (§2.1).
3. **Improvement and new-engine decisions are separate,** with a fixed ladder of four questions before any new engine (§3).
4. **The three evidence labels are visible everywhere;** a synthetic pass is never called an improvement (§6.2).
5. **Library visibility comes first:** its own heading, an explicit loading error, automated UI tests. The live display is not claimed
   as checked (§9, stage 1).
6. **Stage order** follows the owner's list; all five engines are represented in the cycle early (§11).

**Owner's decisions on revision 2 (2026-12-03), recorded in revision 4:**

| item | decision |
|---|---|
| false-alarm minimum | **Accepted:** 30 safe real examples across 10 independent projects before a rate is displayed; counts only until then (§2.1) |
| group thresholds | **Accepted:** W5 3 misses / 2 projects; W6 2 false alarms / 2 projects, a warning only; W9 5 examples / 3 projects; at least 2 independent groups before a request |
| sealed folder | **Folder accepted; security claim not.** `eval/forge/sealed/` is an **auditable restriction, not secure separation**. Proper isolation needs a separate grading environment the builder cannot access (§6.1) |

**Revision 4 changes:**
1. **The Brain works out improvements.** Evidence rules only rank weaknesses. A second stage produces improvement hypotheses: mechanism,
   proposed change, why it might work, predictions, falsification and test plan. The generators are G1 contrast analysis, G3
   engine-output diagnosis, and optionally G2 model-assisted design. A hypothesis ledger learns which kinds of improvement pass
   grading. The catalogue becomes a label, not the source of ideas (§3.3).
2. **Visible is not running.** Every report says how many entries each engine actually executed on. `not_run` (including
   `not_enabled_yet`) is never counted as running. The offline measurement plan for Foundry and APEX is spelt out (§8).
3. **The group split is specified completely.** There is one deterministic, balanced split for all classes per epoch, with a repair
   step and a per-class usability check before any request (§7.1). Revision 3's "first class" rule is withdrawn.

**Owner's decisions on revision 3 (2026-12-03), recorded in revision 5:**
- The four decisions are accepted: the false-alarm minimum, the project thresholds, the sealed folder (an auditable restriction), and
  cheap diagnostics.
- **Diagnostics run in the same cycle, before the build decision is finalised.** The one-heavy-build-at-a-time rule stays; there are
  no competing engine builds (§3.2).
- **The capability distinction is recorded (§3.4):** the Brain first proposes improvements using the catalogue. Designing new technical
  approaches is a future capability, tested against independent evidence and retained only on approval.
- **Approval:** this proposal is approved for development once that distinction is recorded.

**Scope of the approval:** development and measurement work only. It does **not** approve production deployment, production
migrations, promotion of any engine, or running LOOP-3.

---

It extends `docs/proposals/brain-engine-request-1.md`
(the request format, lock and decision record), which it absorbs as §5 to §6. It fits the existing roadmap: Phase 5.4 (structural),
5.4B (toolchain), 5.5 / 5.5A (specialists, Weirdness), 5.6 (challenge, Foundry), 5.8 (benchmarks) in `docs/ROADMAP.md`, and the
Brain and Forge in `docs/architecture/agentsmith-brain.md` and `brain-continuous-learning.md`. It replaces no governance document,
changes no evidence rule, no frozen baseline, no preregistration, no sealed or held-out material, and no approval gate.

**Labels used throughout.** MEASURED: a committed result file says so (path given). STATED: a document says so, with no result file.
SUSPECTED: an explanation nobody has tested. BUILT / CONNECTED / VALIDATED / DEMONSTRATED are kept separate.

---

## 0.1 Revision 6: investigate freely, claim strictly (kept in revision 7; the owner restated it on 2026-12-03)

**Status of this section: a draft, carried into revision 7. The owner's revision 7 instructions restate its rules, the S0–S3 labels and
the thresholds; they are approved only with revision 7.**

### Why (the owner, 2026-12-03)

Stage 1's first report said *"No action: no kind of bug has enough evidence to justify building an improvement"* because no class has 3
real before-and-after pairs. The owner's objection: that threshold should decide whether an improvement **may be declared successful or
promoted**, not whether the Brain **may investigate a weakness and propose a test**. The engines already have measured misses, false
leads and abstentions. The Brain should use them now, and label every proposal by the strength of its evidence.

Revision 5 already put most thresholds on claims (§2.1, §6). What it got wrong is that three of them also blocked work: the
"at least 2 independent groups before a request" rule (§0, row "group thresholds"), the W5 minimum as the only way into the ladder,
and the Library's `min_real_pairs = 3` deciding the report's outcome.

### R6-1. Gates move from investigation to claims

| step | what it needs under revision 6 | before (revision 5) |
|---|---|---|
| open an investigation of a weakness | one recorded miss, false lead or abstention, or one stated limit in a committed record (strength S0 or above) | W5 to W8 thresholds |
| run a diagnostic (cheap, no engine change) | an open investigation | same, after a threshold |
| write a proposal with vulnerable, safe and regression tests | strength S1 or above (an S0 item first gets a diagnostic to measure it) | at least 2 independent groups |
| present to the owner (revision 7) | a written proposal, shown in Brain → Engine Improvements (§9.1) | — |
| build (one heavy build at a time, unchanged) | the owner's **AUTHORISE** for that proposal version (§5.3); the queue is ordered by strength, independent groups, ability to test, then cost | a ready request |
| keep the change as a **qualified candidate** | passes its tests, loses no existing detection, adds no false alarm on its safe set (R6-4) | unchanged |
| say "graded on unseen material" | at least 2 independent groups held back from the builder (§7.1) | unchanged |
| declare success, state a rate, or promote | strength S3, every existing gate in §6 and the owner's **separate promotion approval** (§5.3) | unchanged |

**Thresholds kept (owner, revision 7):** missed pattern 3 misses across 2 projects; noisy rule 2 false alarms across 2 projects,
a warning only; new engine 5 examples across 3 projects; improvement requests at least 2 independent groups; S3 success at least 3
real before-and-after pairs. False alarms stay counts, never rates, until 30 safe real examples across 10 independent projects.
No S0, S1 or S2 proposal is ever described as a proven improvement.

The W5 to W9 thresholds stay exactly as accepted; they now set the **strength label** and the **order of the queue**, not permission
to look. `promotionValid` is unchanged. Nothing here lets a dev-only result be called a success.

### R6-2. Evidence strength labels (on every weakness, proposal and result)

They sit beside the three evidence-kind labels of §6.2 (practice / labelled development / real), which say *what* the evidence is;
these say *how much* there is.

| label | meaning | what it may support |
|---|---|---|
| **S0 stated** | a limit written in a committed document, with no measured item behind it in our records | an investigation and a diagnostic to measure it; no build |
| **S1 anecdote** | 1 or 2 measured items, or items from a single group | a proposal and a build, labelled "anecdotal"; never a rate |
| **S2 pattern** | at least the W5 / W6 / W7 / W9 minimum, measured, on practice or labelled development material | a proposal, a build, and "qualified candidate" if R6-4 holds |
| **S3 real** | the same, with at least `min_real_pairs` (3) real pairs in the class | everything in S2, plus, with §6 and the owner, a success claim or promotion |

A label is computed from the records by a fixed rule, never chosen, and is printed in the report next to every item.

### R6-3. The eight steps, per weakness (the owner's list, mapped to the design)

1. **Identify the miss.** W5 to W9 plus every S0 stated limit; each item cited by record path and sha256.
2. **Compare misses with detections.** G1 (§3.3) over the same class and engine: which properties the misses share and the detections lack.
3. **Find a common technical reason.** G3 (engine output, abstention codes, raw detector names) plus one diagnostic if the records
   cannot answer. If no reason is found, the item stays `unexplained` and the investigation stays open; nothing is built.
4. **Propose a change.** One catalogue entry (§3.1). Allowed outcomes include **no engine change**: re-route the class to an engine
   that already catches it, correct a label, or record the item as out of the engine's scope. An engine is never changed only because
   it missed something.
5. **Define the tests**, fixed in the request before any build: the cited misses (vulnerable), their fixed sides or written safe twins
   (labelled practice), and the **regression set**: every item the engine detects today, in every class.
6. **Present it to the owner** (Engine Improvements, §9.1). **Claude builds it only after AUTHORISE** for that version (§5.3).
7. **Independent test.** On held-back groups when there are at least 2 (§7.1); otherwise the result is labelled "development only,
   not graded on unseen material", and it says so in the report.
8. **Keep only if** R6-4 holds. A failure is recorded and kept.

### R6-4. The keep rule

A candidate is kept as a qualified candidate only if, on the same run: it locates the vulnerable items it targets (at least the request's
`k`); it **loses no detection in the regression set**; it raises **no new alert on the safe set**; and it changes no frozen file. Any
one failure rejects it. Being kept is not promotion.

### R6-5. What the daily report says instead of "No action"

The outcome sentence is built from the investigation queue and the claim gate separately, for example:

> 8 weaknesses under investigation (2 S0, 2 S1, 4 S2). 1 diagnostic ran. Next build: P-STR-REENT (S2). 0 improvements can be called
> successful: that needs at least 3 real pairs in their class, and the Library has 0.

"No action" is used only when there is truly nothing open. This is a change to `scripts/brain-cycle/report.ts` (`outcomeOf`) and its
golden files; it would be the first item of stage 2 (open question R6-Q2).

### R6-6. First evidence-labelled agenda, from records that exist today

Every number below was read from committed records on 2026-12-03 (`library/records/map.json` and `study.json`, development entries
only; `docs/architecture/engine-capability-audit-2026-12.md`). No sealed material was read. Group counts (§7.1) are not computed yet,
so strengths marked S2 are **provisional** until the stage-3 code computes them. The "likely reason" column is a hypothesis for step 3,
not a finding.

**Checking the owner's list against the records:**

| owner's statement | what the records show | verdict |
|---|---|---|
| Structural missed documented vulnerabilities, including multi-step reentrancy | Structural missed **7 of 33** vulnerable reentrancy items. All 7 are real-world SmartBugs contracts (`sb-reentrancy-0x…`). The teaching examples **cross-function, DAO and modifier reentrancy were detected**. Separately, a stated limit: typed cross-contract calls are not followed (the DAO miss in `local-real-run-1`). No record measures "multi-step" reentrancy | misses **verified**; "multi-step" **not shown by the records** (the misses need step 3 first) |
| Slither missed access-control and initializer problems | access control: **12 of 20 missed**; Structural caught 10 of those 12. Initializer: 0 of 1, and that 1 is our own practice pair | access control **verified (S2)**; initializer **S1, practice only** |
| APEX struggled with inherited code and diamond facets, and produced false leads | 7 deployment abstentions on inherited OpenZeppelin `_disableInitializers` / `_grantRole`; 5 of 13 USX abstentions on diamond storage; no selector table; 2 false leads on `Overflow.add`; 1 and 7 false positives on two self-authored sets; every abstention classified `other` | **verified** |
| Weirdness is noisy but found additional documented bugs | 81 of 101 questions off target on H2 (an upper bound); it added 2 documented-vulnerable functions that Structural and Slither both missed (131 to 133) | **verified** |
| Foundry templates frequently abstained | 33 of 36 dev-baseline attempts abstained: 21 `unsupported_by_model`, 8 `input_invalid`, 4 `old_solidity` | **verified** |

**The agenda.** Rank order is the rule in R6-1: strength, then cost; diagnostics run first and do not wait for the build slot.

| id | engine, weakness | strength | likely reason (to test in step 3) | first step (diagnostic, no engine change) | proposed change if the reason holds | tests |
|---|---|---|---|---|---|---|
| P-STR-REENT | Structural, reentrancy, 7 of 33 missed | S2 provisional | the 7 are real-world contracts; the detected ones are mostly short teaching files. Candidate properties: pre-0.5 call forms, the call inside a helper or loop, the state write in another function | G1 contrast of the 7 misses against the 26 detections over a fixed feature list | one detector extension (catalogue A5), or "out of scope" if the 7 share no property | vulnerable: the 7; safe: written twins (practice); regression: every current Structural detection |
| P-STR-TYPED | Structural, typed cross-contract calls not followed | S0 | stated in the audit; not measured in the Library | count Library and dev items with a typed external call before a state write | call-path extension (A5) only after it is measured as S1 or more | as above |
| P-SLI-AC | Slither, access control, 12 of 20 missed | S2 provisional | the misses are wrong constructor names, unprotected setters and arithmetic-driven ownership bugs; our Slither map has no detector for an ordinary unprotected setter (`protected-vars` needs annotations) | dump Slither's raw detector names on the 20 items (offline, dev only) | **no change to Slither** (a pinned third-party tool): route access control to Structural, which caught 10 of the 12, and map any raw detector that fired but is unmapped (A7) | regression: every current Slither detection; check the routing loses no access-control detection |
| P-SLI-MAP | Slither, unmapped detectors (`timestamp`, `calls-loop` and others) | S0 | records store only mapped classes, so we cannot see whether they fired; time manipulation 0 of 5, denial of service 0 of 5 | the same raw dump on those 10 items | a mapping entry in `capabilities.ts` (A7), then a noise check on the safe set, because `timestamp` is known to be noisy | vulnerable: the 10; safe: their twins; regression: all current Slither detections |
| P-SLI-INIT | Slither, initializer, 0 of 1 | S1, practice only | one practice pair | none beyond the raw dump above | none until a real or labelled item exists | — |
| P-WRD-SCOPE | Weirdness, noise from tests and scripts | S1 | no scope or code-role filter: 4 of 5 USX questions were Foundry `test_*` functions | count, on H2 and USX records, how many questions sit in test or script code | a code-role filter before questions are asked (A7) | **must keep** the 2 documented additions (`Wallet.refund`, `Overflow.add`); safe: questions on test code |
| P-WRD-INHERIT | Weirdness, inherited guards invisible | S1 | only functions declared in the component are compared (`rules.ts:169`), giving a false W1 on an OpenZeppelin-guarded `initialize` | count W1 questions whose function inherits a guard | resolve inherited modifiers before W1 (A3) | regression: every on-target question today |
| P-APX-CAUSE | APEX, every abstention classified `other` | S2 | `classifyUnsupported` has no codes for inherited initializers or diamond storage (`apex/engine/fidelity.ts:43–56`) | none needed: the cause is in the code | new abstention codes only (no detection change), so reach weaknesses become measurable | the recorded abstentions keep their count; each gets a specific code |
| P-APX-REACH | APEX, inherited code and diamond storage | S2 | no inherited-initializer deployment; no selector table | waits for P-APX-CAUSE | reach extension (A2), **measurement only until stage 6** | regression: current APEX leads; the 2 `Overflow.add` false leads must not grow |
| P-FDY-MODEL | Foundry, 21 `unsupported_by_model` | S2 | to find: which template needs which missing fact | group the 21 by template and missing fact (offline, existing records) | one template or model extension for the largest group (A6), **offline sandbox only until stage 6** | regression: the 2 supported and 1 weakened stay the same |
| P-STR-ARITH | Structural, arithmetic 0 of 16 | S2 provisional | not a class Structural claims, so a new detector, not a calibration (W9 path, §4) | none | as in §3.2's illustration; **honest note:** the 16 are old pre-0.8 contracts, where overflow is unchecked; on modern code the value is smaller | — |

**Order (owner, revision 7).** Cheap diagnostics first, offline, development evidence only:
1. Structural reentrancy misses: G1 contrast of the 7 misses against the 26 detections. The misses are **not assumed** to share a cause
   or to be "multi-step"; if they split, each cause gets its own hypothesis. P-STR-TYPED stays S0 until measured.
2. Slither raw detections: record **every** raw detector on the Library items, including those not mapped to a class; check `timestamp`
   and `calls-loop` (and others) against the time-manipulation and denial-of-service examples.
3. The Slither access-control routing opportunity (P-SLI-AC), from the same raw records.
4. APEX abstention reasons (P-APX-CAUSE as the likely first APEX candidate; measurement-only restrictions unchanged).
5. Weirdness noise (precision without losing its 2 documented additions) and Foundry abstentions (existing templates only, offline
   sandbox).
6. Rank the resulting proposals by evidence strength, independent groups and ability to test.

Diagnostics may run in the same cycle as a build; only one heavy build at a time. **The first heavy build is the highest-ranked
justified proposal that the owner has authorised**, not a commitment to any engine. P-STR-REENT is first only if its diagnostic finds a
defensible common cause. This table was written by Claude by hand (open decision D-9).

### R6-7. What does not change

Sealed material, frozen baselines and preregistrations; the promotion gate; one heavy build at a time; G2 deferred; Foundry and APEX
measurement-only until stage 6; no production, migrations, promotion, LOOP-3, spending or budget change.

### R6 open questions: how revision 7 settles them

- **R6-Q1 labels:** kept as S0 to S3 (owner, revision 7).
- **R6-Q2 report change:** the owner asked for it (§8); its timing is open decision D-3.
- **R6-Q3 routing as an outcome:** accepted (owner, revision 7: "Routing a vulnerability class to another engine is an acceptable outcome").
- **R6-Q4 diagnostics:** the owner set the order above; they run when stage 2 or 3 is approved, not before.

## 0.2 Revision 7 (DRAFT for the owner's review): Engine Improvements, owner control, separate approvals

**Status of this section: a draft. Nothing in it is built, committed or approved. Revision 5 stays approved and in force; revision 6's
rules are carried into revision 7 unchanged except where a section says so. Stage 2 is not started.**

**What revision 7 adds (owner, 2026-12-03).**

| owner requirement | where |
|---|---|
| The core cycle: evidence → weakness → investigation → proposal → owner → authorised build → independent test → retained version → separate promotion approval | §0.3 |
| Investigation never blocked by thresholds; S0–S3 labels | §0.1 (revision 6, kept) |
| Every hypothesis states the protected detections and is kept, refuted or not; the Brain learns which approaches work | §3.3 (extended) |
| Diagnostic order and the first build | §0.1 R6-6 (reordered to the owner's order) |
| Proposal record, statuses, owner decisions (AUTHORISE / REJECT / REQUEST MORE EVIDENCE), append-only history | §5.1 to §5.4 |
| Who does what: Brain, owner, Claude, independent grader | §5.5 |
| The daily report | §8 (output, replaced) |
| Brain tab → Engine Improvements | §9.1 |
| Roadmap fit | §13 |
| Unresolved decisions and conflicts | "Open decisions for revision 7" at the end |

## 0.3 The core cycle (owner, 2026-12-03)

The Brain's job is not to run engines and list their weaknesses. It is to turn evidence into tested improvements:

| # | step | who | gate |
|---|---|---|---|
| 1 | collect evidence | the daily cycle (Library study, engine runs) | none |
| 2 | identify weaknesses | the Brain (W1 to W9, plus every S0 stated limit) | none: one item opens an investigation (R6-1) |
| 3 | investigate why | the Brain (cheap diagnostics, G1, G3) | none |
| 4 | generate testable proposals | the Brain (proposal record, §5.1) | a measured item (S1 or above) |
| 5 | present to the owner | Brain tab → Engine Improvements (§9.1) | — |
| 6 | build only authorised changes | Claude | **the owner's AUTHORISE** for that proposal version (§5.3) |
| 7 | independently test | the grading session (§6.1) | the locked request; "auditable restriction, not isolated" |
| 8 | retain successful candidates as new versions | the Forge (stage "Passed grading"; the incumbent stays in use) | the keep rule (R6-4 / §5.2) |
| 9 | promotion | the owner, separately | **a separate promotion approval**, plus `promotionValid` (blind measurement, review), then a normal owner-approved release |

**Claude remains the builder.** Claude designs the detailed technical change. The decision record (§5) states, per proposal and
candidate, which parts came from the Brain's deterministic output and which from Claude or the owner. The Brain is never described as
having designed a solution that Claude designed.

## 0.4 Revision 8 (DRAFT for the owner's review): decisions D-1 to D-9, the Stage 2 sequence, what exists

**Status of this section: a draft. Nothing in it is built, committed or approved. Revisions 5 (approved), 6 and 7 (drafts) are kept
in full; revision 8 resolves or presents their open decisions, corrects two statements about existing infrastructure, and adds the
Stage 2 sequence (§11.1), the exists/designed/to-build table (§10.1) and the list of migrations and releases (§14). Stage 2 is not
started.**

### What revision 8 corrects (checked against the repository on 2026-12-03)

- **The lead-verdict table is a draft, not production.** Revision 7 named `lead_verdicts` as existing infrastructure. It is in
  `db/drafts/b1-brain-verdicts` (built, tested on throwaway databases, **not applied**). The live Brain tab's verdict form falls back to
  the reduced vocabulary stored in `hypothesis_reviews` (migration 0007, applied).
- **`research_target_decisions` (migration 0034) cannot hold an engine-proposal decision without a schema change.** Its `kind` check
  allows only research-target kinds, and it requires a repository, a commit binding and an expiry for a run. Whether 0034 is applied
  in production is recorded inconsistently (`ROADMAP.md` says not applied; `deploy/release.json` ships it) and cannot be checked from
  here without the owner's token. Either way, reusing it would need a migration.
- **Existing infrastructure that does fit:** the **owner-signed approval** mechanism. The owner's Ed25519 key signs an exact statement
  offline, and code verifies it (`apps/api/src/approvals/signed.ts`, `npm run approvals:sign`, `docs/approval-signing-options.md`).
  The private key is never reachable by an AI session, the API or the database. Its verification needs no table.

### D-1 to D-9

Each decision below has: the issue, the choices, the recommendation, its consequences, and whether it blocks Stage 2. **None of
them blocks Stage 2**, because proposals and decisions start at stages 3 and 4. D-1 must be decided before stage 4; the others before
the stage named.

**D-1. Where your decisions are stored, and what stops Claude or the Brain recording one for itself.**
- *Issue.* A decision is only worth something if nobody but you can make it. The page's buttons need somewhere to write, and the
  Forge, which runs in a cloud session from git, must be able to read the decision before it lets Claude build.
- *Choices.*
  - **A. Recorded from the session.** You decide in the Claude session; Claude writes `eval/forge/decisions/<proposal>.jsonl`,
    quoting your message and its time. No migration, no release. **Weakness:** Claude writes the record, so the protection is your
    review, not a barrier. Every entry says "recorded by Claude from the owner's message".
  - **A2. Owner-signed decision statements (reuses the existing signed-approval mechanism).** For each decision you sign a short
    statement ("AUTHORISE P-SLI-AC v1 sha256 … reason …"), using whichever signing option you already choose for research approvals
    (`docs/approval-signing-options.md`, option 3 works on a phone). Claude commits the signed statement; the Forge verifies the
    signature against your public key in the repository and refuses anything unsigned. No migration, no database. Claude **cannot**
    forge one. Cost: a new statement type in the signer and verifier (small code change), and you sign each decision.
  - **B. Buttons on the page writing to a new append-only table** (`engine_proposal_decisions`, modelled on
    `research_target_decisions`: human only by constraint, bearer-token route, sha256-bound). The cycle mirrors the rows into git.
    **Needs a production migration (your explicit approval) and a release**, plus a read of production data by the cycle, which today
    it does not have.
  - **C. Alter `research_target_decisions` to accept engine proposals.** It also needs a migration, and it mixes run approvals with
    engine decisions. Not recommended.
- *Recommendation, settled by the owner on 2026-12-04 (AM-6).* **A is the temporary method from stage 4. A2 is the intended method.**
  A2 is the strongest protection and adds no migration. **B only later, if you want the page's buttons to record the decision directly**; it then becomes a convenience layer over
  the same statement (the page would produce the statement for you to sign).
- *Consequences.* A and A2: no migration, no production change; decisions take effect for building immediately and appear on the page
  at the next release. B: one new migration in its own release, and a decision on how the cycle reads production.
- **Before A2 is implemented (AM-6),** two things are demonstrated and recorded, and the owner reviews them:
  1. *The private signing key is out of reach of every AI session.* The key is generated on a device the owner controls, never
     leaves it, and is never typed or pasted into any session. A written check lists every place an AI session in this project can
     read (the repository and its history, environment variables and secrets of every cloud environment, scheduled-task prompts,
     connected services, Fly secrets, the database, the scratchpad and memory) and shows the private key is in none of them; only the
     public key is committed. This shows the key is absent from every known location an AI session can read; it cannot prove a
     negative beyond those locations, and the record says so.
  2. *Invalid or unsigned approvals are refused.* Tests on the verifier, each must be refused: no signature; a signature from another
     key; a statement altered after signing (decision, proposal id, version, sha256 or reason changed); an expired statement; a
     statement replayed for another proposal or version; a research-run approval statement presented as a proposal decision (and the
     reverse); a malformed statement or signature. A valid signed statement is accepted. The existing run-approval verifier
     (`signed.ts`) keeps passing unchanged.
  Until both are shown, decisions use A, labelled "recorded by Claude from the owner's message".
- *Blocks Stage 2:* **no**. Decided: A, then A2 after the demonstration above.

**D-2. Proposals reach the page only with a release.**
- *Issue.* Under decision 5 (option A, approved), the hub shows the records shipped in its release. New proposals generated by the daily
  cycle appear on the Engine Improvements page only after the next release.
- *Choices.* (a) accept the lag: each batch of proposals is released for your review; (b) let the hub read the `brain-cycle/state`
  branch live, which puts a GitHub credential in production; (c) let the cycle write proposals into the production database, which
  gives an AI session production write access. (b) and (c) were rejected with decision 5.
- *Recommendation.* **(a).** The release only carries records; it needs your deployment approval each time, as now. With D-1 A or A2
  you can still decide in the session the same day; the page catches up at the release.
- *Consequences.* No new credential, endpoint or table. More frequent small releases (documents and records only).
- *Blocks Stage 2:* no.

**D-3. The daily-report change as the first Stage 2 item.**
- *Issue.* Today's report still says "No action" when no class has 3 real pairs.
- *Choices.* First item of Stage 2; a separate stage 1b; or wait until stage 3.
- *Recommendation.* **First item of Stage 2.** Until stage 3 exists there is no investigation queue, so the report will say exactly
  that ("Investigation is not built yet (stage 3). Engines executed: K of 5 …") instead of "No action".
- *Consequences.* Cycle code and its golden files only; the report lives on the `brain-cycle/state` branch. No production change.
- *Blocks Stage 2:* no, but please confirm, because it is the first thing built.

**D-4. Do authorisations expire?**
- *Issue.* An authorisation given today could be acted on months later, against different evidence.
- *Choices.* No expiry; 30 days with no build started; expiry also when the proposal is superseded.
- *Recommendation.* **Expire after 30 days if no build has started, and always when a newer version of the proposal exists** (a
  decision binds to one version already). Renewal is a new decision.
- *Consequences.* Computed from the decision's own timestamp; no table needed under A or A2.
- *Blocks Stage 2:* no (stage 4).

**D-5. Results tested only on development material.**
- *Issue.* Grading on unseen material needs at least 2 independent groups in the class (§7.1). Some classes will not have them, so a
  candidate can only be tested on what the builder saw.
- *Choices.* (a) call it "Passed grading" with a footnote; (b) keep it at "Awaiting independent grading" with the reason "no unseen
  groups in this class yet", and show its development test result separately, labelled **"development test only, not graded"**.
- *Recommendation.* **(b).** "Passed grading" is reserved for an independent grade.
- *Consequences.* None outside the Forge and the page.
- *Blocks Stage 2:* no (stage 5).

**D-6. Passing grading versus the existing promotion requirements.**
- *Issue.* Your workflow goes from "Passed grading" to "Awaiting promotion approval". The existing gate (`promotionValid`, unchanged)
  also needs **a blind measurement** on sealed material and independent review. A check on real code means a development-pool loop,
  which is LOOP-3, and that needs its own approval.
- *Choices.* (a) keep the gate: a candidate waits at "Passed grading" until you approve the blind measurement (and LOOP-3 where it
  applies); only then does it reach "Awaiting promotion approval"; (b) let a passed grade alone reach promotion. That weakens an
  approved gate.
- *Recommendation.* **(a).** The card shows what is still missing ("next: blind measurement, needs your approval").
- *Consequences.* No change to `promotionValid`, the sealed corpora or LOOP-3 governance.
- *Blocks Stage 2:* no.

**D-7. "Withdrawn".**
- *Issue.* Your section list mentions withdrawn proposals; your status list has no Withdrawn.
- *Choices.* Add it; or fold it into Rejected (but Rejected means you declined it).
- *Recommendation.* **Add Withdrawn** (twelfth status), set only by a fixed rule, with the reason shown. Two cases: a diagnostic refutes
  the hypothesis before your decision; or a newer version replaces it ("withdrawn: replaced by v2"). You never use Withdrawn; you
  use Reject.
- *Consequences.* None outside the Forge and the page.
- *Blocks Stage 2:* no.

**D-8. Labels and words.**
- *Recommendation.* Keep exactly as you wrote them: S0 Stated, S1 Anecdote, S2 Pattern, S3 Real; the eleven statuses, plus Withdrawn
  if D-7 is accepted; the evidence-kind labels (practice / labelled development / real) from §6.2.
- *Blocks Stage 2:* no.

**D-9. Claude's agenda versus the Brain's work.**
- *Issue.* The agenda in §0.1 R6-6 (P-STR-REENT, P-SLI-AC, …) was written by Claude by hand from the records. The Brain did not
  produce it.
- *Recommendation.* It stays in this document, labelled "Claude's illustration". It is **not** shown as proposal cards on the page.
  The Brain's own proposals, from the stage 3 code, replace it, with their own ids, and their decision record says which fields
  came from the Brain and which from Claude. Any card whose content Claude wrote carries "written by Claude".
- *Blocks Stage 2:* no.

### What the owner needs to decide

| decision | needed before | recommendation |
|---|---|---|
| Approve revision 8 as amended (and with it 6 and 7) | Stage 2 starts | — |
| D-3 report first | Stage 2 | **decided 2026-12-04: yes** |
| E-1 record every raw engine output in Stage 2 (§11.1, step 2.6) | Stage 2 | **decided 2026-12-04: yes** |
| D-1 decision storage | stage 4 | **decided 2026-12-04: A temporary, A2 intended, after the AM-6 demonstration**; B only if you later want page buttons, with its migration |
| D-4, D-5, D-6, D-7, D-8, D-9 | stages 3 to 5 | as recommended above |

## 0.5 Owner amendments to revision 8 (2026-12-04)

**Owner decisions recorded:** **D-3 yes**: the revised daily report is the first Stage 2 task. **E-1 yes**: Stage 2 keeps all raw
engine output, including Slither detectors not mapped to a class. Revision 8 itself, and Stage 2, are **not yet approved**.

| # | amendment (owner's words, shortened) | where it is written |
|---|---|---|
| AM-1 | Grading stays labelled "auditable restriction, not isolated" until a separate grading environment has been **built and verified**; never claim secure blindness | §6.1, §9.1 |
| AM-2 | Stronger group-split acceptance tests; a class whose safe separation cannot be achieved is marked unusable; the split rules are never weakened | §7.1, "Acceptance tests for the split" |
| AM-3 | Every raw engine result keeps engine and tool versions, input identifier and hash, run configuration, outcome and output hash; tests for missing or mismatched provenance | §11.1, step 2.6 and "Provenance of raw engine results" |
| AM-4 | Stage 2 collects evidence only; it generates no improvement hypothesis or proposal | §11.1, "Stage 2 is evidence collection only" |
| AM-5 | Live-page verification is kept apart from fixture testing; the live page is never called checked until the owner has inspected it | §9, "What is checked, and how it is reported" |
| AM-6 | D-1: A is the temporary method, A2 the intended one; before A2 is implemented, show that the private key is out of reach of every AI session and that invalid or unsigned approvals are refused | §0.4 D-1, "Before A2 is implemented" |

## 1. The five engines today (audit of `feat/tools-compilers-1` @ `1b1296a`)

**Three facts first.**
- **No engine has ever run in production.** The production worker accepts only five bookkeeping steps
  (`worker-runtime.ts:1036,1051`); research steps run only on the attended remote worker
  (`docs/architecture/engine-capability-audit-2026-12.md:26-30`).
- **The daily cycle runs two of the five** (Structural, and Slither when the tools image verifies). It records a reason only when
  Slither does not run. **APEX, Weirdness and Foundry are omitted silently**: the Library's engine type is literally
  `"structural" | "slither"` (`apps/api/src/library/types.ts:65`), and the cycle's own test forbids `forge test`
  (`brain-cycle.test.ts:37`). This is the gap the owner identified, and it is real.
- **None of the five calls an AI model.** All are deterministic, so running them in the cycle costs no AI budget.

| | Structural | Slither 0.11.3 | APEX | Weirdness v0 | Foundry (forge 1.5.1) |
|---|---|---|---|---|---|
| code | `analysis/solidity/pipeline.ts:126` | `engine/tools/slither.ts:126` | `apex/shadow.ts:125`, `apex/engine/*` | `engine/weirdness/rules.ts:154` | `engine/tools/foundry.ts:95`, `engine/reproduction/*` |
| pipeline status | step `analyze_structure`, off by default | optional step, needs the tools image | **one approved target only** (USX, 20 files), measurement only, never evidence | **development only**, no worker runs it | **attended only**; excluded from the production build |
| runs in the daily cycle | yes | yes, or `NOT RUN: <reason>` | **no, no reason recorded** | **no, no reason recorded** | **no, no reason recorded** |
| inputs | sources + shared model; no compile, no dependencies | sources, pinned solc per pragma, remappings, project compiler settings (S7, `e5d9c8e`) | in-scope sources only; no dependency code, no compile | shared model + sources | sources + a test; pinned solc; offline (no fork, no RPC) |
| outputs | hypotheses with spans, lead keys | detections → classes → lead keys, per-file compile records | one audit event (`apex_shadow.reported`): coverage, abstentions, would-be hypotheses | questions (hypotheses `weirdness-rules@0`), lead keys | `hypothesis_evaluations`: supports / weakens / abstained, with test hash |
| classes it covers | reentrancy, access control, initializer, delegatecall, unchecked call, selfdestruct, tx.origin (`capabilities.ts:48`) | the same plus uninitialised state, divide-before-multiply, strict equality, weak randomness, locked ether, missing zero check (`capabilities.ts:51-64`) | invariant breaks: conservation, solvency, actor value, one-way, partition | W1 guard gap, W2 co-write gap, W3 bound gap, W4 return outlier, W5a name contradiction, W5b twin divergence | templates T-AC-ROLE@1 (access control), T-UC-SEND@1 (unchecked call), T-OVF-WRAP@1 (overflow, measurement only); **no reentrancy template** |
| cannot (STATED, `capabilities.ts:138-154`) | accounting, precision, oracles, economics; multi-function patterns | accounting and economics | anything it does not model | it shares the parser with Structural, so agreement between them is not independent | forked or on-chain state; contracts whose constructor it cannot model |

**What is MEASURED** (`apps/api/src/engine-evaluation/registry.generated.ts`, sources in `eval/results/*` and `docs/research-runs/*`):
- **Structural:** heldout4 recall 20/38 with 1 false discovery in 21; heldout2 recall 27/37, false discoveries 10/37;
  benchmark-b-v3 recall 0/8. Development baseline (`eval/dev/engine-baseline-nssc-1/result.json`): 7 of 8 key items.
- **Slither:** noise 254/383 on smartbugs H2; development baseline 3 of 8 key items, 50 of 58 leads on no key item.
- **APEX:** coverage 2 of 15 contracts, 2 of 20 files on USX.
- **Weirdness:** noise 81/101 on H2. Per rule: W1 2/18, W2 2/43, W3 0/3, W4 5/6, W5a 11/31.
- **Foundry:** 36 attempts on the development baseline: 2 support, 1 weakens, 33 abstained. The abstentions were 21 unsupported by
  the model, 8 invalid input and 4 old Solidity. On USX, 6 of 6 named abstentions.

**STATED but without a result file:** Slither's 15 USX leads all judged noise (README only). APEX reached 6 of 93 statements and 0 of
9 entry points; 7 contracts abstained on OpenZeppelin initialisers. Foundry executed 0 of 20 USX files because constructors are not
modelled. Weirdness: 1 of 101 questions survived Foundry, and W2 can never be tested.

**Where the Forge stands:** weaknesses W1 and W2 read only the development baseline, which has two producers (W1's metric is
hard-coded "0 of 2"). W3 and W4 cover only the Brain's own H2 rule. **APEX and Weirdness appear nowhere in the Forge.**

**Where the Library stands:** 1,072 entries: smartbugs 143 labelled, DeFiHackLabs 919 (names and proofs of concept, no vulnerable code
stored), and 10 synthetic practice pairs. **Real vulnerable/fixed pairs: 0.** Every class on the map is "insufficient evidence". All 18
proposals are "seek pairs", none ready.

**What this means for any plan.** Until real pairs exist, every engine weakness the cycle can compute rests on labelled smartbugs files
(vulnerable side only) and 10 synthetic pairs. That data is good for finding reach failures (compile errors, abstentions) and obvious
misses. It cannot measure false positives on fixed code, and it cannot show real-world improvement. Real pairs remain the next
milestone, and this design is built to use them the day they arrive.

## 2. How each engine learns from the Library and the cycle

Each cycle produces, **per engine, per class, per partition**, a count table from the engine's own output:

| outcome | meaning |
|---|---|
| `detected` | a lead, question or supporting test on the vulnerable side, at the labelled function (the matching rule is LOOP-1's: file, contract, function) |
| `missed` | the engine ran cleanly and raised nothing there |
| `flagged_fixed` | it raised the same item on the fixed side of a pair. This is a false-alarm signal, measurable only on pairs |
| `abstained:<code>` | it ran but refused (compile failure, unsupported construct, no template), with the engine's own code |
| `not_run:<reason>` | it could not or may not run on this entry (§8), with a fixed reason |
| `not_applicable` | the class is outside the engine's stated scope (`capabilities.ts`) |

**Disagreements** are listed as pairs of engines with different outcomes on the same item. Agreement between Structural and Weirdness
is marked "not independent" (they share a parser).

**Reasons for a miss are taken only from engine output.** The cause of each miss or abstention is the first of these that the stored
output proves:

| cause | proven by |
|---|---|
| R1 compile | a compile failure or solc abstention, with its text |
| R2 input reach | the item's function lives in a file or dependency the engine was not given (inputs recorded per run) |
| R3 policy | a lead existed but a filter removed it (filter records) |
| R4 executor reach | Foundry or APEX abstained with a code |
| R5 no rule | the engine ran on the right input and has no rule for the class (scope table) |

When none is proven, the cause is **`unexplained`**. That is a valid, recorded answer. A suspected explanation may be written next to
it, labelled SUSPECTED, and it **never counts as evidence** for a request.

### 2.1 False alarms: counts, not rates

For each engine and class, the cycle records **the number of safe examples tested and the number flagged**, with their groups (§7.1).
Safe examples are the fixed side of real pairs, synthetic safe twins, and labelled-safe controls, counted apart by evidence label.

Display example: "Slither, reentrancy: 0 false alarms on 4 safe examples from 2 projects (synthetic 4, real 0)". **No false-alarm
rate is computed or shown** until an engine and class has at least **30 safe real examples from at least 10 independent projects**.
These numbers are to be confirmed by the owner. Even then, the rate is shown with its 95% interval and its sources. Below that, the
hub says "not enough safe examples to state a false-alarm rate". The noise figures already measured (e.g. Slither 254/383, Weirdness
81/101) are shown as recorded, with their source and data set, and are not recomputed or relabelled.

## 3. How the Brain finds and requests improvements to an existing engine

New fixed weakness rules (W5 to W9) sit beside W1 to W4. They are computed from §2's tables, development partition only, with
thresholds written into the code before they are first computed:

- **W5 missed class:** an engine missed at least 3 items of a class it claims, from at least 2 independent projects (§7.1).
- **W6 false alarm:** an engine flagged at least 2 safe examples from at least 2 projects. This opens a look at the rule. It is **not
  a claim about the engine's false-alarm rate** (§2.1). An already measured noise figure may also open it, citing its source.
- **W7 reach:** an engine abstained or failed to run on at least half of at least 10 applicable items, grouped by cause R1, R2 or R4.
- **W8 disagreement:** for one class, one engine detects at least 3 items that another engine claiming the class misses. This is a
  pointer, not proof: the other engine may simply be noisy.
- **W9 new-engine signal:** see §4.

### 3.1 The decision ladder (improvement first; a new engine only at the end)

For every weakness, and for **each engine that claims the class**, the Brain answers four questions in order. Each answer comes from
the stored outcomes and causes (§2), and is recorded with its evidence or as `unexplained`:

| step | question | answered from | if the answer is yes |
|---|---|---|---|
| Q1 | Is the engine failing because it cannot **reach or compile** the code? | causes R1, R2, R4 on the missed items | request an **improvement**: I1, I2 or I4. Stop here for this engine. |
| Q2 | Does the engine **have a rule** for this class? | `capabilities.ts` scope, and cause R5 | if not, go to Q4 |
| Q3 | Is the rule **too noisy**? | W6 counts on safe examples (§2.1) | request an **improvement**: I5, narrowing the rule. |
| Q4 | Can the **existing engine** be improved to cover it? | whether the class fits the engine's kind (fixed table: e.g. a single-function pattern fits Structural or Slither; a state invariant fits APEX; a reproducible exploit fits Foundry) | request an **improvement**: I5, adding a rule. |

A **new-engine request is possible only when the ladder has ended with "no" at Q4 for every engine that claims the class, or no
engine claims it**, and §4's evidence conditions hold. Improvement requests and new-engine requests are separate kinds, written by
separate rules. A new-engine request must carry the full ladder record for every engine as its justification.

**What a weakness turns into.** Each weakness carries its engine, class, examples and proven causes. The ladder outcome maps by a fixed
table to an **improvement approach** for the existing engine:

| cause | approach (existing engine) | examples of what that could mean (to investigate, not to implement blindly) |
|---|---|---|
| R1 | I1 compile configuration | Slither and Foundry compile settings, versions, remappings |
| R2 | I2 input reach | Structural or APEX given inherited and dependency code; APEX resolving proxies and diamond facets |
| R3 | I3 filter correction | with its own exposure check |
| R4 | I4 executor reach | Foundry constructor modelling, deployment, linking; APEX initialisers |
| R5, or W6 | I5 rule refinement | a new or narrowed rule in that engine, e.g. reducing Weirdness W2 or W5a noise without losing its detections |

Whether the explanation holds is decided by the candidate's grading (§6), not by the request.

### 3.2 The intelligence loop: the improvement agenda (owner, 2026-12-03)

**The gap, stated plainly.** Today the Brain measures and reports. The Library's 18 proposals all say "seek pairs", and Claude designs
every actual improvement. The owner's loop makes the next steps explicit Brain responsibilities:

**data in → weaknesses identified → improvement proposals generated → proposals tested → successful improvements retained**

| step | the Brain's output | rule that produces it | what stays with people |
|---|---|---|---|
| data in | new approved records; all five engines run on them | §8 | approving sources |
| weaknesses identified | **a ranked list of engine weaknesses**, each naming the engine, the class, the counts and the data label | W1 to W9, ranking below | nothing |
| proposals generated | for each weakness: **improvement hypotheses** (mechanism, proposed change, why it might work, predictions, falsification, test plan) | §3.3 generators G1 to G3; the ladder decides improve-or-new | the feature list (G1) and the G2 prompt |
| proposals tested | first a **diagnostic test** when the explanation is only SUSPECTED, then a locked request, a build and separate grading | §5, §6 | Claude builds |
| improvements retained | a pass is recorded with its evidence label; only the owner promotes | §6.2, `promotionValid` | owner approval, independent review, blind test |

Every run produces this as an **improvement agenda**, in English in the run report and in the hub. It contains the ranked weaknesses,
one proposal and one test plan each, and **a decision about which to build first**. Even when the decision is "no build yet", the
agenda names the evidence that would change it.

**These are starting hypotheses, not solutions.** Each proposal is labelled as a hypothesis until its grading passes. A proposal never
counts as a finding about the engine beyond its measured counts.

**Ranking (fixed before it is first computed):**
1. **Strongest evidence label:** real pairs, then labelled development data, then synthetic.
2. **Independent groups affected** (§7.1), then items affected: misses for W5, safe examples flagged for W6, abstentions for W7.
3. **Testable now** before not testable: a test plan can run now when the class has at least 2 groups and at least one safe example,
   with no new approval.

Ties go by the fixed class order.

**Build-first decision (fixed):**
- **Cheap diagnostics first, in the same cycle (owner, 2026-12-03).**
  - Every diagnostic test for the top-ranked weaknesses runs in the cycle **before** the build decision is finalised. Examples:
    counting raw detections, or reading abstention codes.
  - Diagnostics read and count; they change no engine.
  - A refuted explanation removes that hypothesis from the build decision.
- **Then the decision.** The top-ranked hypothesis that is testable now and not refuted is chosen.
- **One heavy build at a time.**
  - While a candidate is being built or awaits grading, no other build starts, for any engine. The agenda still ranks, diagnoses and
    writes hypotheses.
  - The next build decision waits until the current candidate is graded (pass or fail) or withdrawn. No competing engine builds.
- If nothing is testable, the decision is "gather data", naming the data needed.

**What the decision record will credit to the Brain:**
- selecting the weakness;
- the improvement hypothesis, when §3.3 produced it;
- the test plan and its numbers.

The code that implements the hypothesis is Claude's. That is recorded honestly.

### 3.3 Two stages: evidence rules rank weaknesses; the Brain works out how to improve (owner change, revision 4)

The ladder and catalogue (§3.1) only map a known kind of problem to a prewritten kind of fix. That is triage, not design. Revision 4
splits the work into two stages with different jobs:

| stage | job | how | output |
|---|---|---|---|
| **A. Evidence rules** | find and rank weaknesses | fixed rules W1 to W9, ranking (§3.2), ladder (§3.1) | the ranked weakness list; nothing about the fix |
| **B. Improvement hypotheses** | work out **how** the engine could improve, **why** it might work, and **how to test** it | the generators below, over the evidence of one weakness | one or more hypothesis records, each with a test plan |

The catalogue remains only as a **label** for the kind of change (compile, input reach, filter, executor, rule). It is no longer the
source of the idea.

#### The hypothesis record (what the Brain must produce)

| part | content |
|---|---|
| mechanism | what the engine does that causes the weakness, stated so it can be false. E.g. "Structural raises no lead when the external call is made through a typed contract reference rather than `.call`" |
| evidence for | the items and counts that support it: which missed items have the property, which detected items lack it, and their groups |
| evidence against | items that do not fit, listed, never dropped |
| proposed change | the technical change to the engine: which input, model fact, rule or harness step, and what it should do differently. A design sketch, not code |
| why it might work | the causal chain from the change to the result |
| predictions, fixed before building | which development items should flip from missed to detected; which should not change; which safe examples must stay quiet; and the expected count on the grading set as a range |
| falsified if | the observation that would show the mechanism is wrong. This is distinct from "the build failed" |
| protected detections (revision 7) | the existing detections that must stay unchanged: by default every current detection of the engine, in every class, and its qualification suites |
| test plan (revision 7) | the vulnerable, safe and regression sets and the pass/fail conditions, as in the request (§5) |
| status (revision 7) | open, refuted, withdrawn, proposed, graded; **every hypothesis is kept, refuted ones included** |
| test plan | diagnostic test first if the mechanism is untested; then twins that differ **only** in the property; then the locked request's grading (§5, §6) |
| status | `hypothesis` → `diagnosed` (confirmed or refuted) → `requested` → `graded: pass` / `fail`. Never "works" before grading passes |

#### Generators: how the Brain produces hypotheses

**G1. Contrast analysis (deterministic, no AI; built first).**
- Every studied item is described by a fixed, versioned set of **features** computed from the engine's own input, such as:
  - compiler version band;
  - inheritance depth;
  - call kinds (low-level, typed, delegate);
  - modifiers;
  - `unchecked` blocks;
  - inline assembly;
  - libraries;
  - proxy patterns;
  - constructor parameter types;
  - whether it compiled.
- For one weakness, G1 compares the engine's **missed** items with its **detected** items of the same class. A feature qualifies
  when:
  - it is present in at least 60% of misses;
  - it is present in at most 20% of detections;
  - it appears in at least 3 misses across 2 groups.
- Each qualifying feature becomes a mechanism ("the engine fails when F"), a proposed change ("make the engine handle F"), and
  predictions (items with F flip; items without F do not).
- The number of features compared is recorded with each hypothesis. Several comparisons make chance matches likely, so a G1
  hypothesis is always `hypothesis` until its diagnostic and grading pass.
- This is the Brain finding the pattern in its own data. The **list of features** is human-written and versioned, which is the honest
  limit of G1.

**G2. Model-assisted design (level 3, future capability (§3.4); not built until the owner decides).**
- A separate session, never the builder, receives only the evidence bundle for one weakness. The bundle holds:
  - development items;
  - engine outputs;
  - G1's contrasts;
  - the engine's relevant source;
  - earlier hypotheses and their grades.
- It writes hypothesis records under a fixed, committed prompt. It cannot see grading items.
- It can propose mechanisms that are not on any feature list. That is the step closest to the Brain inventing an approach.
- Every G2 record must cite evidence for each claim. A record with an uncited claim is rejected by a checker before it is stored.
- **G2 is labelled honestly as model-generated.** The decision record shows `Brain (rule)` for G1, `Brain (model, fixed protocol)`
  for G2, and `Claude (builder)` for the build. The owner decides whether G2 counts towards the Brain's share.

**G3. Engine-output diagnosis.**
- Where an engine's own output names the reason (compile error text, abstention codes, unmapped detector names), the mechanism is
  read from it directly. This covers Foundry's 21 "unsupported by model" abstentions and Slither's possibly unmapped `timestamp` and
  `calls-loop` detections.
- Such a hypothesis starts as `diagnosed` only if the output proves it. Otherwise it starts as `hypothesis`.

#### Learning which improvements work

Every hypothesis is kept in a **hypothesis ledger** (`eval/forge/hypotheses/`), including refuted and failed ones. For each
generator, and for each feature or mechanism kind, the Forge tracks:
- how many hypotheses were confirmed by diagnosis;
- how many passed grading;
- how close the predicted flip count was to the observed one.

These track records feed the ranking. Kinds of change and generators with a failing record rank lower; ones that keep passing rank
higher. This is how the Brain learns which improvements work, measured on its own past predictions rather than asserted. **No hypothesis
is called successful by the Brain.** Success exists only as a `graded: pass` written by the separate grader (§6), with its evidence label.

#### Illustration: what the first agenda would contain

*Revision 4 note:* the column "proposed improvement" below was written with revision 3's ladder and catalogue. In the Brain's own
output it becomes one or more §3.3 hypothesis records. Rows 2 and 6 are G3 diagnoses (the engine's output names the cause). The others
would come from G1's contrasts, or G2 if approved. None of them has been generated by the Brain yet.

**This table was computed by Claude by hand, applying the rules above to committed records, to show the agenda's shape.** It is
**not** a Brain output. It counts as Claude's work in the decision record, and stage 3 replaces it with the Brain's own computation.

Two caveats about the data:
- **The engines have studied 163 code versions, not 1,072:** 143 labelled smartbugs files and the synthetic pairs. The 919
  DeFiHackLabs entries hold no vulnerable code yet.
- **Safe examples exist only as synthetic twins,** so no false-alarm figure on real code exists for any engine.

Counts are from `library/records/map.json` (labelled development data plus synthetic) unless another source is named.

| rank | weakness (measured) | ladder outcome | proposed improvement (hypothesis) | test plan |
|---|---|---|---|---|
| 1 | **Arithmetic:** Structural 0/16, Slither 0/15 | Q1 no compile cause recorded. Q2 neither has an overflow rule (STATED scope, `capabilities.ts`). Q4 a single-function pattern fits Structural | **Improve Structural (I5):** a rule for unchecked arithmetic in pre-0.8 code and `unchecked` blocks. Not a new engine: the ladder says extend the existing one first, although the owner's example suggested a new method | **Success:** on the grading groups, it detects at least half the arithmetic items Structural misses; 0 false alarms on the safe twins, reported as a count; no lost detection in other classes. **Failure:** anything less |
| 2 | **Time manipulation and denial of service:** Slither 0/5 and 0/5 | Q2: Slither has `timestamp` and `calls-loop` detectors, but our detector-to-class map (`capabilities.ts:51-64`) has no entry for them | **SUSPECTED integration cause (I3):** the map drops those detections. **Diagnostic first:** run Slither on those development files and count raw `timestamp` / `calls-loop` detections at the labelled functions | **Diagnosis:** confirmed if raw detections sit at labelled functions. **Then success:** the mapped engine detects them, and false alarms on safe examples are reported as counts. **Failure:** no raw detections, so the cause was wrong; record that and re-rank |
| 3 | **Access control:** Slither 8/20 (Structural 18/21) | Q2: Slither has rules. Q3: noise unmeasured (no safe real examples). Cause of the 12 misses: `unexplained` | **Diagnostic first:** which of the 12 have raw detections of any kind, and which have none. **Improvement** (I3 or I5) only after that | the diagnostic is a count table. **Success** of a later build follows the template |
| 4 | **Reentrancy:** Structural 26/33 | STATED cause for one: a typed-call (DAO-style) miss (audit §2.2). Others `unexplained` | **Improve Structural (I5):** recognise calls through typed contract references | the template; a typed-call synthetic twin as the safe example |
| 5 | **Bad randomness:** Structural 0/9; Slither 4/9 | Structural Q2 no rule; Q4 fits | **Improve Structural (I5)**, lower rank because Slither partly covers it | the template |
| 6 | **Foundry abstains:** 33/36 (`eval/dev/engine-baseline-nssc-1`: unsupported by model 21, invalid input 8, old Solidity 4) | Q1: R4 executor reach, PROVEN by the codes | **Improve Foundry (I4):** deployment and harness support, starting with the largest code | **Success:** abstentions by cause fall on the grading groups with no new false support |
| 7 | **APEX coverage:** 2/20 files on USX (registry); STATED cause: OpenZeppelin inherited initialisers | Q1: R2 / R4 | **Improve APEX (I2 / I4):** inherited code and initialisers | needs APEX on Library entries first (stage 6). Not testable now |
| 8 | **Weirdness noise:** 81/101 on H2; W2 2/43, W5a 11/31 (scorecard) | Q3: noisy | **Improve Weirdness (I5):** narrow W2 and W5a without losing the detections | needs Weirdness in the cycle (stage 2) and safe examples |

**Build first, under these rules as written:** rank 1 (the Structural arithmetic rule), provided its smartbugs files fall in at least
2 groups. Rank 2's diagnostic is cheaper and could run alongside it (open question 4 below). The actual choice is made by the Brain's
code at stage 3, not by this illustration.

### 3.4 What the Brain can do now, and what is future capability (owner, 2026-12-03)

Recorded so that it is not overlooked or overstated. In this proposal the Brain **chooses and explains** improvements. It does **not
yet independently invent new detection methods.**

| level | the Brain… | where the technical approach comes from | status |
|---|---|---|---|
| **1. Select** | picks the weakness, explains it from evidence, picks the kind of improvement, sets the test | the human-written catalogue (§3.1); **Claude designs the detailed solution** | this proposal, first |
| **2. Derive** | finds the pattern behind the misses in its own data and states a falsifiable mechanism with predictions (G1, G3) | still bounded by a human-written feature list and by what engines report; **Claude still designs the detailed solution** | this proposal, after level 1 works |
| **3. Design** | develops a **new technical approach** when the existing options are not sufficient, explains why it should work, and specifies how to test it | the Brain's own reasoning over the evidence (G2 is the first step towards this) | **future capability**: to be developed, and approved by the owner before use |

**At every level, the same rules hold:**
- every approach is tested against independent evidence: unseen grading groups, safe examples and the engine's existing tests (§6);
- a failure is recorded, and the candidate is rejected;
- a pass makes it a **qualified candidate**, retained as a new engine version **only** through the owner's approval gates;
- nothing changes a production engine automatically.

The decision record (§5) shows, per candidate, which level produced its approach. A level-1 or level-2 approach is never described as
invented by the Brain.

## 4. When a new specialist engine is justified

Only when all of these hold (W9), computed by rule:
1. A class has at least 5 development items, real pairs preferred, from at least 3 independent projects (§7.1).
2. Every engine that claims the class misses at least half of them.
3. The decision ladder (§3.1) ended at Q4 with "no" for **every** engine. If any engine stopped at Q1 (reach or compile) or Q3
   (noise), that improvement comes first, because a new engine would hit the same wall or the existing one may already suffice.
4. No open request, improvement or new, already covers that class.

The approach then comes from the **new-engine catalogue** (from `brain-engine-request-1.md`): N1 structural detector for one
mechanism, N2 model fact extension plus hypothesis rule, N3 executor template (property or invariant test), N4 experiment extension.

**Nothing is proposed because a class appears in the intake list.** A class with no evidence produces "seek pairs", which is what the
cycle already does.

**Honest limit:** choosing from a catalogue written by people is selection, not invention. Adding to either catalogue is a human
decision. Genuine invention of methods remains future work.

## 5. The request format and the decision record

`eval/forge/requests/<id>/request.json` (schema `agentsmith-engine-request/1`), produced only by a pure Forge function over committed
records (no AI, no hand edits, and re-running it gives the same bytes):

- **kind:** `improve` (names the engine and the incumbent version) or `new`.
- **weakness:** rule id (W1 to W9), engine, class, and the examples: record path, item id and sha256 of each.
- **evidence:** each example's outcome and proven cause (§2), and the engine output that proves it.
- **approach:** one catalogue entry, chosen by the fixed tables in §3 and §4.
- **evaluation:**
  - examples split by **group** (§7.1), never by single item, into a development set the builder receives and a grading set the
    builder never sees. The request holds only a hash commitment to the grading set (§6.1);
  - negatives: the fixed side of each pair, or safe twins;
  - baselines: the incumbent and every other engine that claims the class;
  - regression suites: every committed qualification suite and frozen baseline of that engine;
  - pass rule (below).
- **pass rule template; only the numbers come from the request:**
  - on the grading set, the candidate gains at least half of the incumbent's misses;
  - it adds no false alarm on the grading set's safe examples, reported as "false alarms / safe examples tested" (§2.1);
  - it loses no item the incumbent detected;
  - it breaks no regression suite;
  - for `new`, it also beats every baseline.

**Lock (the owner's safeguard).**
1. The request is committed and pushed before any build commit. Its sha256 is pinned in `eval/forge/requests/LOCKS.json` and by an
   integrity test.
2. The Forge refuses to grade unless the lock commit is a git ancestor of the first commit of every file the candidate lists as built.
3. After locking, nothing in the request changes. A change is a new request; the old one keeps its result, including a failure.

**Decision record, per candidate.** For each of **weakness, approach, evaluation and pass rule**, it records `Brain` or `Claude` (or
`owner`). `Brain` is recorded only when the field is byte-equal to the Forge function's output at the lock commit, which anyone can
recompute.

**Today: 0 of 3 for every candidate** (C-H2-STATE-2, C-X-STATE-SEQUENCE-2, C-FUNCTION-ID-1, C-SELECTION-1). Nothing is relabelled.

### 5.1 The proposal record (revision 7)

A **proposal** is what the owner decides on. It is built from one hypothesis record (§3.3) by a pure Forge function, so it can say
nothing the records do not. File: `eval/forge/proposals/<id>/v<n>.json` (schema `agentsmith-engine-proposal/1`), with a fixed English
rendering for the hub. A proposal is versioned: any change to its content is a new version with a new sha256, and an earlier decision
never carries over to a new version.

| field (plain-English heading in the hub) | content | source |
|---|---|---|
| engine | one of the five, with the incumbent version | registry |
| weakness | class or rule, e.g. "access control: missed" | W1 to W9 or an S0 limit |
| **What the engine gets wrong** | one sentence, e.g. "Slither missed 12 of 20 access-control examples" | counts from the study |
| **Evidence** | supporting examples and **contradicting** examples, each with record path, item id and sha256; groups | hypothesis record |
| **Evidence strength** | S0 to S3 (R6-2), computed, never chosen; beside it the evidence kind: practice / labelled development / real (§6.2) | fixed rule |
| **Why the Brain thinks it happens** | the hypothesis mechanism, labelled "explanation, not proven" | G1 / G3 |
| **Proposed change** | the kind of change (catalogue label) and a design sketch; "route this class to another engine" and "no engine change" are allowed | hypothesis record |
| **Expected benefit** | the predicted items that should become detected, as a list and a count; labelled "prediction, not a result" | hypothesis predictions |
| **Risks and possible regressions** | the detections it could lose, the safe examples it could start flagging, extra run time, and for routing, what the other engine does not cover | fixed checklist, filled from the records |
| **Protected detections** | every item the engine detects today, in every class, named by count and listed in full on request; plus all committed qualification suites | regression set |
| **Tests and pass/fail** | vulnerable, safe and regression sets; the pass rule with its numbers (§5, R6-4); whether grading on unseen groups is possible this epoch (§7.1) or the result will be "development only" | request template |
| **Who wrote what** | per field: Brain (byte-equal to the Forge function's output), Claude, or owner | decision record |
| **Status** | §5.2, derived | records |
| **History** | every version, diagnostic, decision, build, grade and promotion step, with dates | append-only records |

### 5.2 Statuses (derived from records; only the owner's decisions are entered by hand)

A **weakness** has one of two statuses: **Investigating** (open; diagnostics done and outstanding are listed) or **Needs more evidence**
(the owner returned a proposal, or the investigation found no defensible cause). A **proposal and its candidate** have one of:

| status | when (fixed rule) | Forge stage today (`forge.ts`) |
|---|---|---|
| Awaiting owner decision | a proposal version exists and has no owner decision | — (new) |
| Needs more evidence | the owner's latest decision on it is REQUEST MORE EVIDENCE | — (new) |
| Rejected | the owner's latest decision on it is REJECT | — (new) |
| Withdrawn | set only by a fixed rule, with the reason shown: a diagnostic refutes the hypothesis before a decision, or a newer version replaces it (D-7, recommended in revision 8) | — (new) |
| Authorised for development | AUTHORISE recorded; request locked (§5); no candidate registered yet | — (new) |
| Building | a candidate is registered against the request and not yet frozen for grading | `building`, `built` |
| Awaiting independent grading | the candidate commit is frozen; no `grade.json` | `built` |
| Failed grading | `grade.json` fails the rule, or the keep rule (R6-4) fails | `rejected` |
| Passed grading | `grade.json` passes and the keep rule holds: a **qualified new version**, not a production engine | `qualified-for-real-code-measurement`, `measured-on-real-code` |
| Awaiting promotion approval | a promotion record exists with every `promotionValid` element except the owner's approval | — (new) |
| Promoted | `promotionValid` holds, including the owner's separate approval; the hub says "in production" only after a release containing it is live | `promoted` |

Failed, rejected and withdrawn proposals stay in the record and in the hub's history; nothing is deleted. The Forge's existing stage
derivation is reused; the new statuses sit in front of it (owner decisions) and after it (promotion approval).

### 5.3 The owner's decisions

Each proposal version awaiting a decision offers exactly three:

| decision | means | does **not** mean | required input |
|---|---|---|---|
| **AUTHORISE** | Claude may build and test this proposal version, on development material, and the grading session may grade it | deployment, a production migration, promotion, LOOP-3, any spending, any other proposal or version | a reason (one line is enough) |
| **REJECT** | the proposal is declined; it stays in history | that the weakness is closed (it stays Investigating unless the owner says otherwise) | a reason |
| **REQUEST MORE EVIDENCE** | the proposal goes back to investigation | — | a reason and **what evidence is needed** |

**The decision history is append-only.** Each entry: proposal id, version and sha256 (exactly what the owner saw), decision, timestamp,
reason, the evidence it named or relied on, and who decided (always a human). A later decision is a new entry; nothing is edited or
deleted. Only the latest entry counts for status.

**Nobody authorises their own proposal.** The Brain and Claude can never make a decision entry (revision 8, D-1):
- **A (from stage 4):** you decide in the session; Claude records it, quoting your message, labelled "recorded by Claude from the
  owner's message". Protection rests on your review.
- **A2 (recommended as soon as you choose a signing method):** each decision is a statement signed with your Ed25519 key, reusing the
  existing signed-approval mechanism (`apps/api/src/approvals/signed.ts`). The Forge refuses any decision without a valid signature,
  so Claude cannot make one.
- **B (only if chosen, with a migration):** the page's buttons write to an append-only table, human only by constraint, behind the
  owner's bearer token, which is never given to an agent session (ROADMAP §G).

**No repeated resubmission of a rejected idea.** A proposal carries an **idea key**: engine, class, change kind and the set of target
items. After a REJECT, the Forge function refuses to emit a proposal with the same idea key unless its evidence list contains at least
one item that the rejected version did not have. The new version cites the rejected one and shows "resubmitted after rejection on
<date>; new evidence: …". A test checks the refusal.

**REQUEST MORE EVIDENCE** records the owner's need as an open item on the weakness. The Brain cannot decide that free text has been
satisfied: when new evidence is attached, it presents a new version that cites the request, and the owner judges.

**Promotion is a separate decision** (APPROVE PROMOTION / REJECT PROMOTION, with a reason), offered only on a candidate in "Awaiting
promotion approval". Authorising development never implies it, and passing grading never grants it.

### 5.4 The keep rule (R6-4 restated with the owner's wording)

A candidate is kept as a qualified new version only if it: catches the examples it targets (at least the request's `k`); loses **no**
existing detection in any protected class; raises **no** new finding on the safe examples; passes its specified tests; and is graded
independently against appropriate evidence (unseen groups where the epoch allows; otherwise it is labelled "development only, not
graded on unseen material" and cannot reach "Passed grading" — open decision D-5). A failure is recorded, never discarded. Routing a
class to another engine is a valid outcome: not every engine must handle every class.

### 5.5 Who does what

```
 Brain (deterministic Forge code + daily cycle, no AI)            Owner (Brain tab)
   evidence → weaknesses → diagnostics → G1/G3 hypotheses   ──►  Engine Improvements: reads proposal vN
   → proposal vN (brain-cycle/ branch, then a release)            AUTHORISE / REJECT / MORE EVIDENCE  (append-only)
                         ▲                                              │ AUTHORISE vN only
                         │ grade.json, statuses                         ▼
 Grading session (separate, fixed instructions)            Claude (building session)
   holds the epoch salt and grading list                   locks the request, receives the development bundle only,
   checks out the frozen candidate + locked grader         designs and builds, freezes the candidate commit
   writes grade.json once; then reveals salt               cannot decide, grade, re-grade or promote
   "auditable restriction, not isolated"
                                                             Promotion: owner's separate approval + promotionValid
                                                             + a normal owner-approved release. Nothing automatic.
```

- **The Brain** proposes and reports. It never builds, merges, deploys or promotes, and it never writes a decision.
- **Claude** builds only proposal versions with an AUTHORISE entry. The Forge refuses to register a candidate whose request has no
  matching authorisation (proposal id, version and sha256), tested like the lock ancestry check (§5).
- **The grading session** never builds; the builder never grades (§6.1).
- **The owner** decides proposals and promotions, and nothing else changes that.

**Learning which approaches work.** The Forge keeps a track record per generator (G1, G3) and per change kind: hypotheses made,
authorised, passed, failed, refuted, withdrawn. These are counts of graded outcomes only. A hypothesis's own predictions never count as
success; only `grade.json` does. The track record may later order the queue, but only after a rule for that is approved (it is not a
learned policy, ROADMAP §N).

## 6. How the Forge grades, independently of the builder

`gradeAgainstRequest(candidate, request)` runs the registered tests and applies only the locked rule. It writes `grade.json` once and
records:
- per example: incumbent outcome, candidate outcome, and whether that is a gain, a loss, a new false alarm or an abstention;
- regression-suite results;
- pass or fail with the rule's numbers.

### 6.1 A separate grading session (owner decision 6, from the start)

- **Who:** a fresh session created for grading only, never the session that built the candidate. Its instructions are fixed text
  committed with the request.
- **What it holds that the builder does not:** the grading set. The group split (§7.1) uses a **secret salt** per split epoch, drawn
  by the grading session. Only `sha256(salt)` and `sha256(grading list)` are committed; requests cite them. The salt and the list
  are kept in `eval/forge/sealed/<epoch>/`, added to the list of folders no building session reads, as `eval/heldout*` is today.
  Without the salt, the builder cannot tell which Library groups are in the grading set.
- **What the builder gets:** a development bundle exported by the grading session, listing development entries only.
- **How it grades:**
  - It checks out the candidate at the commit the builder froze, and the grader code at the lock commit. The grader's sha256 is in
    the request, so the builder cannot change it.
  - It runs `gradeAgainstRequest`, writes `grade.json` once, and only then reveals the salt and list so anyone can re-check the split.
- **What the builder cannot do:** see the grading examples, choose when or how grading runs, edit the grader or the rule, or re-grade.
  A second attempt needs a new request with a new salt.
- **What this is, and is not (owner, revision 4).** `eval/forge/sealed/` is an **auditable restriction, not secure separation.**
  - Any session working in this repository can technically read it.
  - The restriction is a rule plus an audit trail: the grading record checks each building session's file reads against the sealed
    list, where the transcript is available.
  - The salt removes the easy path, but it does not make the data unreadable.
  - No report, record or page will call this isolation, and **no grade is ever described as securely blind** (AM-1). "Independent"
    means only: graded by a separate session, under an auditable restriction.
- **Proper isolation (proposed, needs the owner's action, no cost expected):**
  - a separate private repository that holds the sealed folder, the salt and the grading lists;
  - a separate cloud environment for grading, the only one granted that repository.
  - Building sessions run in an environment that is not granted it, so they cannot read it at all.
  - **Until that separate environment has been built and verified (AM-1),** every grade, in `grade.json`, the daily report and the
    Brain tab, carries the line **"auditable restriction, not isolated"**. A test refuses to write or render a grade without it.
  - *Verified* means: a session in a building environment tries to read the grading repository and is refused (recorded); the grading
    environment holds the salt and grading lists and no building environment can; and the owner has reviewed that record. Only after
    the owner accepts it may the line change, and the change is itself a recorded owner decision.

### 6.2 Three evidence labels, everywhere

Every grading row, every Forge stage and every hub line carries one of three labels, shown in words:

| label | data | what a pass may be called |
|---|---|---|
| **Synthetic** | practice pairs and twins written by us | "passed on synthetic examples" |
| **Labelled development** | labelled real files without a fixed version (e.g. smartbugs) | "passed on labelled development data" |
| **Real vulnerable/fixed** | real pairs with a cited fix or a reproduced test | "passed on real development pairs" |

A candidate's stage names the strongest label it passed on. **No label is ever called a proven improvement on real contracts.** That
needs a preregistered development-pool loop on unseen code (as LOOP-3), with the incumbent and the candidate side by side, run only on
the owner's approval.

Promotion stays where it is: owner approval, independent review and a blind measurement (`promotionValid`, unchanged). The Forge and
the cycle can never promote.

## 7. Keeping development and evaluation apart

### 7.1 Groups, and how the split is made (owner change 1)

**Group first, then split.** A group is the unit that goes wholly to one side:

| source | group key |
|---|---|
| a real pair or a DeFiHackLabs incident | the protocol or project (the repository of the vulnerable code), with **its vulnerable and fixed versions always together** |
| smartbugs-curated | the original project the file came from, where its record names one; otherwise the file, merged with any file whose normalised contract text (comments and whitespace removed) is identical |
| a development-pool repository | the repository |
| synthetic | the fixture family (a mechanism, its fix and its look-alike together) |

Groups that share code are merged: the same normalised contract text, or the same `owner/repo`. That stops near-copies from landing
on opposite sides.

**Split (revision 4: one deterministic split for all classes at once).** A project can hold several vulnerability classes, so the
split is never made class by class. Revision 3's rule ("assigned by its first class") could leave other classes with no grading or no
development examples, and it is withdrawn. The rule now:

1. **Build groups.** Items are linked when they share a project key, are the vulnerable and fixed versions of one pair, share a file
   whose normalised text (comments and whitespace removed) is identical, or share an `owner/repo`. A group is a connected component of
   these links (union-find). Its key is the smallest member key. A group whose items have no recorded project and no shared code is
   its own group, but **is counted as an independent project only when its project is known or its code is distinct**.
2. **Describe each group:** for every class, the number of vulnerable items and of safe examples it holds.
3. **One split per epoch.**
   - A split epoch has one secret salt (§6.1). Every weakness rule, generator and request in that epoch uses the same development
     side. Graders alone use the grading side.
   - This prevents a group from being development for one class's work and grading for another's.
4. **Balanced, deterministic assignment.**
   - The target for every class is half of its groups on each side, with the extra one going to development.
   - Groups are taken in the order of `sha256(salt ‖ group key)`. Each goes to the side whose remaining class targets it helps most:
     the sum, over the classes it contains, of the side's shortfall against target.
   - A tie goes to the side given by the first bit of `sha256(salt ‖ group key ‖ "side")`.
   - The same salt always gives the same split. A test checks this.
5. **Repair, deterministic.** For each class that has at least 2 groups but ended with all of them on one side, take that class's
   groups in hash order. Move the first one whose move leaves every other class's usability (step 6) unchanged. If no such group
   exists, the class stays unusable and the reason is recorded.
6. **Usability check, per class, before any request.** A request on a class may be written in this epoch only if:
   - development holds at least 1 group with vulnerable items of that class;
   - grading holds at least 1 such group;
   - the class has **at least 2 independent groups** in total (owner threshold);
   - grading holds **at least 1 safe example** of that class, so the false-alarm part of the pass rule can be evaluated.

   Otherwise the agenda says "not usable this epoch", naming the condition that failed (e.g. "arithmetic: no safe example on the
   grading side"). This is never worked around.
7. **Published at the start of each epoch:** per class, the counts on each side (groups, vulnerable items, safe examples), but not
   which groups. A request cites these counts.
8. **New epoch.** A new salt is drawn only when every request of the current epoch has been graded. The grading groups are then
   revealed, and from then on they count as development (they are no longer unseen). New data entering the Library before a new epoch
   waits, unassigned, so it cannot leak into a running epoch.

**Acceptance tests for the split (AM-2, owner 2026-12-04).** Each is a fixture with a known answer, and each must pass before any
epoch is drawn:

| # | case | required result |
|---|---|---|
| T-S1 | overlapping projects: the same project reaches the Library through two sources (e.g. a DeFiHackLabs incident and a SmartBugs file of the same repository) | one group; never on both sides |
| T-S2 | shared code: two projects contain a file whose normalised text is identical | one group (merged) |
| T-S3 | transitive links: A shares code with B, B shares a repository with C | A, B and C in one group |
| T-S4 | vulnerable and fixed versions of one pair | always in the same group, on the same side |
| T-S5 | a project holding several classes | the group goes to one side for every class; no class sees it on the other side |
| T-S6 | a repair (step 5) for one class that would leave another class unusable | the repair is not made; the first class stays unusable, with its reason |
| T-S7 | a repair that would split a merged group or separate a pair | impossible: repairs move whole groups only (test) |
| T-S8 | items with no recorded project and no distinct code | not counted as an independent project |
| T-S9 | widely shared code (e.g. a common library file copied into many projects) merges many projects into one large group | the merge is kept (it fails closed); classes that lose their split become unusable, with the reason. Excluding such files from linking would be a rule change (below) |
| T-S10 | leakage check after every split | for every development item and grading item: no shared project key, no identical normalised file, no shared `owner/repo`, not two halves of one pair. Any hit fails the epoch |
| T-S11 | determinism | the same salt gives the same split; a different salt may differ |

**If safe separation cannot be achieved for a class, that class is marked unusable for the epoch, with the failing test named.** It is
never worked around. **The split rules are never weakened:** the link rules, the thresholds and these tests are pinned by an integrity
test. Any change is a new rule version that needs the owner's approval and a new epoch, and it may only add links or tests, never
remove one.

**Library partitions.** The Library's existing partitions (library, synthetic, withheld) stay as they are. Weakness rules and
generators read the development side of the current epoch only.
- **Sealed and held-out material** (heldout to heldout4, benchmark-b, adjudications, the specialist-probe answer key) is never read. The
  heldout5 split and its exclusions are unchanged. Repositories used by any loop go into `used.json` (already done for tare).
- **Unseen evaluation** is the development pool's job (S1 to S7, one repository per loop, preregistered).
- **Provenance:** each count in §2 names the record and engine version it came from. Old results, frozen baselines, negative results and
  existing preregistrations are never rewritten. No prediction is added after a result exists.

## 8. The daily cycle, orchestrating all five engines

An **engine registry** (one entry per engine: version, inputs it needs, classes it claims, the applicability test, the budget) replaces
the hard-coded two. For every Library entry and every engine, the cycle records exactly one of: ran (with outcome), `abstained:<code>`,
`not_run:<reason>` or `not_applicable`. **No engine is ever omitted silently**: a test asserts five engines times every entry.

**Visible is not running (owner change, revision 4).** Two different facts are kept apart:

- **Visible:** the engine has a row in every run report and every (entry, engine) cell has a recorded state. This is guaranteed for all
  five from stage 2.
- **Executed:** the engine actually ran on an entry and produced output or an abstention of its own. Only these cells count.

Every cell is exactly one of:

| cell state | the engine ran? | counted as executed? |
|---|---|---|
| `ran` (with outcome: detected / missed / flagged) | yes | yes |
| `abstained:<engine's own code>` | yes, and it refused | yes, and the abstention is counted |
| `not_run:<reason>` | no | **no** |
| `not_applicable` | no (class outside its stated scope) | no |

Each report states, per engine, "executed on N of M entries". The headline is "engines executed this run: K of 5", never "5 engines
in the cycle". `not_run:not_enabled_yet` is a `not_run`. No total, chart or hub line may add `not_run` cells to executed ones; a test
checks the report's totals against the cells.

| engine | executes from | what it runs on, offline | fixed `not_run` reasons |
|---|---|---|---|
| Structural | already | every entry with source | `no_source` |
| Slither | already | every entry with source; verified tools image | `tools_image_unverified`, `no_source` |
| Weirdness | stage 2 (approved) | every entry with source; reads the shared model. Production status unchanged (development only) | `no_source`, `model_build_failed` |
| Foundry | stage 6 (approved: sandbox only) | the measurement plan below | before stage 6: `not_enabled_yet`; then `no_template_for_class`, `needs_fork`, `constructor_unmodelled`, `tools_image_unverified` |
| APEX | stage 6 (approved: measurement only) | the measurement plan below | before stage 6: `not_enabled_yet`; then `no_source`, `bounded_process_failed` |

**The approved offline measurement plan for Foundry and APEX (stage 6):**
- **Foundry.**
  - It runs the existing templates only on entries whose class has one: access control (T-AC-ROLE@1), unchecked calls
    (T-UC-SEND@1) and arithmetic (T-OVF-WRAP@1, measurement only). It runs on both sides of each pair or synthetic twin.
  - It runs through the existing sandboxed runner with the verified tools image: no network (a test proves a connection attempt
    fails), no RPC configured, no fork, no deployed address, and a fixed timeout per run.
  - DeFiHackLabs proofs of concept need a fork, so they stay `not_run:needs_fork`.
  - Outputs are measurement records in the Library study (supports / weakens / abstained with code). They are never evidence or
    findings in the research pipeline.
  - The cycle test changes from "no `forge test`" to "`forge test` only through the sandboxed runner, with network denied".
- **APEX.**
  - `computeApexShadow`'s engine runs on Library entry sources in its existing bounded child process, through a separate measurement
    entry point in the cycle.
  - Its outputs go to the Library study only: coverage, abstentions, would-be candidates. They never become a hypothesis, evidence
    or audit event, and nothing is promoted.
  - The production pipeline's USX-only restriction (`apex/shadow-target.ts`) is not touched.
- **Neither is counted as executed on an entry until it has produced its own output there.**

**Each run:**
1. **Check for new approved data:** the Library manifest hash and approved sources.
2. **Run every enabled, applicable engine,** with a time cap per engine per run. Engines use no AI. Record every other cell as `not_run` or `not_applicable` (above).
3. **Update §2's tables** and the weakness list W1 to W9.
4. **Review outstanding candidates:** stage and next step, as today.
5. **Generate improvement hypotheses (§3.3)** for the top-ranked usable weaknesses; update the hypothesis ledger with any new diagnoses or grades. Each weakness either becomes a request or carries the reason it did not.
6. **Decide on a new engine:** W9 holds or not, with the failing condition.
7. **Write proposals (revision 7)** for every investigated weakness with a measured item: commit to a `brain-cycle/` branch for the
   owner. A request is locked only after the owner's AUTHORISE for that proposal version. The cycle never builds, merges, deploys or
   promotes.
8. **Never "no action" while anything is open (revision 7).** Each weakness carries its status and next diagnostic; "no action" is
   written only when no weakness is open, and then with the reason.

**Output, in English (revision 7).** Besides `state.json`, every run writes `runs/<date>.md` and `runs/<date>.json`, from fixed
templates (no AI), so it cannot say more than the records. Sections, always in this order, each kept apart:

1. **Outcome line**, e.g. "8 weaknesses under investigation. 3 improvement proposals generated. 2 awaiting owner approval. 0
   independently graded successes." It is never "No action" while a weakness is open.
2. **Investigation:** each weakness with its evidence strength (S0–S3), diagnostics completed and outstanding.
3. **Hypotheses:** generated, refuted and withdrawn this run, each with its generator (G1, G3).
4. **Proposals:** new versions, those awaiting the owner's decision, and the owner's decisions since the last run.
5. **Builds:** authorised builds in progress (one heavy build at a time).
6. **Grading:** results, each with its evidence label and "auditable restriction, not isolated".
7. **Promotion:** candidates awaiting promotion approval; promotions (none can happen automatically).
8. **Engines:** executed on N of M entries per engine, `not_run` reasons with counts (never merged).
9. **What the Brain cannot yet claim:** e.g. "no improvement can be called successful: 0 real pairs (3 needed per class)"; "no
   false-alarm rate (30 safe real examples across 10 projects needed)"; "nothing here changes a production engine".

## 9. The Brain tab and the hub

**Visibility of the Library.** The Library panel exists (`apps/web/src/view-library.ts`, from `GET /v1/brain/library`, deployed with
`7b0f391`). However, it is buried in the third section under "What it doesn't understand yet", with no "Library" heading. If its data
fails to load, it is dropped without any message ("not available from this release" appears only in a small line further down). Which
of the two the owner is seeing cannot be checked from here (no live access). Stage 1 fixes both causes and proves the fix with UI tests on fixtures.

**Proposed layout, in plain English:**
1. **Today's run** (new, top of the tab): date, outcome sentence, engines ran / not run with reasons, decisions, and a link to the full
   report.
2. **The five engines** (new): one row each, with what it covers, whether it ran, its measured numbers with their source, and its open
   weaknesses (measured and suspected shown apart).
3. **Security Knowledge Library** (moved up, with its own heading): entries, real pairs (0) and practice pairs, the class map, and a
   visible error if it fails to load.
4. **Engine Improvements** (revision 7, §9.1; replaces items 4 and 5 of revision 5). Previously: **Improvement agenda**: the ranked weaknesses, each with its proposed improvement (marked hypothesis), test plan, and the build-first decision with its reason.
5. **Requests and who decided** (new): open and locked requests, their grades, and per candidate the decision record, with a total
   "Brain decided: 0 of 3".
6. The existing sections stay.

**Getting the daily run into the hub (owner decision 5: option A).** Run reports reach the hub only with normal releases. The release
build copies the latest reports from `brain-cycle/state` into a generated file, as the Library records are today. The "Today's run"
card therefore shows the **latest report in this release, with its date**, and says so ("as of the release of …"). No new endpoint,
table or credential.

**What is checked, and how it is reported.** Live hub access is not available to Claude, so the display is checked only by automated
UI tests on fixtures. Those tests cover:
- the Library heading is present;
- a failed or malformed Library response shows an explicit error;
- the run card renders a fixed report;
- the three evidence labels appear in words.

Reports will say "UI tests pass on fixtures", never that the live display was checked.

**Live-page verification is a separate fact (AM-5, owner 2026-12-04).** Three things are kept apart in every report and record:
- *UI tests on fixtures:* automated tests on sample data (pass or fail).
- *Fixture rendering:* screenshots or HTML made by running the deployed code on sample data. They show what the code draws; they are
  not the live page.
- *Deployed assets:* the live server's script files compared by hash with the tested build. This shows the code is live, not what
  the owner sees.
- *Live page inspected:* only when the **owner** has looked at the live page and said so; recorded with the date and the owner's words.
  Until then every report says "live page: not yet inspected by the owner".

### 9.1 Engine Improvements (revision 7): the owner's place to see, review and control engine changes

A new section of the existing Brain tab (`#/brain`), heading **"Engine Improvements"**, placed after "Security Knowledge Library". It
replaces the planned "Improvement agenda" and "Requests and who decided" sections (above, items 4 and 5): one place, not three. The
existing Forge section stays as the technical record and each card links to it. It reads the same records (`GET /v1/brain/forge`,
extended with weaknesses, proposals, decisions and grades), so there is no second registry.

**Top line (counts, in words):** "8 weaknesses under investigation · 3 proposals awaiting your decision · 0 authorised · 0 being built ·
0 awaiting grading · 0 passed · 0 failed · 0 awaiting promotion approval · 0 promoted." Under it, always: "A proposal is not an
improvement. Nothing listed here has changed any engine unless it says Promoted."

**Groups, in this order** (each a collapsible list; empty groups say "none"):
1. Weaknesses under investigation
2. Proposals awaiting your decision
3. Authorised for development
4. Being built
5. Awaiting independent grading
6. Graded: passed / failed
7. Awaiting promotion approval
8. Rejected, withdrawn or returned for more evidence
9. Promoted engine versions

**One card per proposal version**, in plain English, with the fields of §5.1 as headings:

```
┌ P-SLI-AC v1 · Slither · access control                 [S2 pattern] [labelled development] [Awaiting your decision]
│ What goes wrong   Slither missed 12 of 20 access-control examples.
│ Evidence          12 missed (list) · 8 detected (list) · Structural caught 10 of the 12 · contradicting: listed if any
│ Why (explanation, not proven)  Our Slither map has no rule for an ordinary unprotected setter …
│ Proposed change   No change to Slither. Send access-control questions to Structural; map any raw detector that fired.
│ Expected benefit  (prediction, not a result) 10 of the 12 become covered …
│ Risks             Structural also misses 2 of the 12; routing must lose none of the 8 Slither catches today
│ Protected         all 94 current Slither detections in the Library study, and its qualification suites
│ Tests             vulnerable 12 · safe 3 · regression 94 · pass rule … · grading on unseen groups: possible / development only
│ Who wrote what    weakness: Brain · explanation: Brain (G3) · change design: Claude · pass rule: Brain
│ History           v1 written 2026-12-… · diagnostic D-SLI-RAW done …
└ [Authorise]  [Reject]  [Request more evidence]
```

**Controls.** The three buttons appear **only** on a card awaiting a decision. Each opens a form: a required reason (10 to 2000
characters, as the lead-verdict form), and for REQUEST MORE EVIDENCE a required "what evidence is needed". The confirm step repeats
the proposal id, version and the first 12 characters of its sha256, and what the decision does and does not allow (§5.3). After a
decision the buttons go and the card shows the decision. A promotion card has its own two buttons (§5.3). Until the write route exists
(D-1 B), the buttons are not shown: the card shows the exact text to decide on ("AUTHORISE P-… v1, sha256 …") and says "Decide in the
session; the decision is recorded (and, under A2, signed by you) and shown here after the next release" (D-1, D-2).

**Rules that keep a proposal from looking like an improvement:**
- statuses are words, never ticks; a green colour is used only for Promoted;
- "Expected benefit" is always labelled "prediction, not a result"; graded numbers appear only from `grade.json`, with its evidence
  label and "auditable restriction, not isolated" (AM-1: kept until a separate grading environment is built and verified; never
  "blind");
- "Passed grading" says "qualified new version: not in production";
- "Promoted" says which engine version is in production only when the release check confirms it is running.

**Freshness.** Proposals and grades reach the hub with releases (decision 5, option A), so the section shows "records as of the
release of <date>". Owner decisions, once the write route exists, appear at once. The decision binds to the version and sha256 shown, so
a later version can never inherit it.

**Checked by:** UI tests on fixtures (every group, every status, the three forms, the confirm text, buttons absent on any status but
"Awaiting owner decision", the prediction label, no green for anything but Promoted). The live display is not claimed as checked until the owner has inspected it (AM-5).

## 10. What exists, what is partial, what must be built

| piece | status |
|---|---|
| Forge: lessons, W1 to W4, proposals, candidates, qualification, promotion gate | **exists** (2 producers, H2 only) |
| Library: entries, study by 2 engines, map, proposals, hub panel | **exists**; 0 real pairs; panel visibility unclear |
| Daily cycle, state branch, push | **exists**; 2 of 5 engines; no English report |
| Engine evaluation registry (measured numbers) | **exists**; not connected to the Forge |
| Request format, lock, decision record | **proposal** (`brain-engine-request-1.md`) |
| Engine registry, 5×entry outcome table, causes R1 to R5, W5 to W9, improvement catalogue I1 to I5 | **to build** |
| Weirdness in the cycle | **to build** (approved) |
| Foundry (sandbox) and APEX (measurement) in the cycle | **to build** (approved, under the restrictions in §8) |
| Group split per epoch with a secret salt, usability check, separate grading session | **to build** |
| Hypothesis generators G1 (contrast) and G3 (engine-output diagnosis), the hypothesis ledger | **to build** |
| Generator G2 (model-assisted, separate session) | **to build only if the owner approves** |
| Separate grading repository and environment (proper isolation) | **needs the owner's action**; until then, an auditable restriction |
| `gradeAgainstRequest`, the Brain tab sections, the English run report | **to build** (the English report exists from stage 1; its revision 7 content is to build) |
| Proposal record, statuses, idea-key check, approach track record (revision 7) | **to build** |
| Owner decision record: git file (D-1 option A) | **to build** |
| Owner decision write route and table (D-1 option B) | **needs a production migration: the owner's explicit approval, separate release** |
| Engine Improvements section in the Brain tab | **to build** (read-only first; buttons only with D-1 option B) |

### 10.1 Exists, designed, to build (revision 8)

| piece | state | where |
|---|---|---|
| Brain tab, Security Knowledge Library section with an explicit load error | **exists, deployed** (`76c34cf`) | `apps/web/src/view-brain.ts`, `view-library.ts` |
| Plain-English daily run report (revision 5 form, still says "No action") | **exists**; the scheduled cycle commits it from the next run | `scripts/brain-cycle/report.ts` |
| Forge: lessons, W1–W4, proposals PR1–PR4, candidates, qualification, stage derivation, `promotionValid` | **exists** | `apps/api/src/brain/forge/` |
| Knowledge Library: 1072 entries, study by Structural and Slither, understanding map | **exists**; 0 real pairs | `library/records/` |
| Owner verdicts on leads | **exists** in reduced form (`hypothesis_reviews`, 0007); full vocabulary `lead_verdicts` is a **draft** | `brain.ts`, `db/drafts/b1-brain-verdicts` |
| Owner-signed approvals (Ed25519) | **exists** (code and offline signer); signing method for the owner not yet chosen | `apps/api/src/approvals/signed.ts` |
| Decision ledger (predictions before outcomes) | **draft** (0009/0010), not applied, not used here | `engine/decisions.ts` |
| Revision 6: S0–S3, gates on claims, agenda | **designed** | §0.1 |
| Revision 7: proposal record, statuses, owner decisions, Engine Improvements, report | **designed** | §0.2, §0.3, §5.1–5.5, §8, §9.1 |
| Revision 8: D-1 to D-9, Stage 2 sequence | **designed** | §0.4, §11.1 |
| Engine registry, five-by-entry cells, Weirdness in the cycle, raw engine output | **to build: Stage 2** | §11.1 |
| Causes, W5–W9, groups and split, G1/G3, hypothesis ledger, diagnostics | **to build: stage 3** | §3, §7 |
| Proposal writer, decision record (D-1), AUTHORISE check before any request or candidate | **to build: stage 4** | §5 |
| Grading session, `gradeAgainstRequest`, Engine Improvements section (read-only) | **to build: stage 5** | §6, §9.1 |
| Page buttons writing decisions (D-1 B) | **to build only if chosen: stage 5c, with a migration** | §14 |
| Foundry and APEX executed (sandbox, measurement only) | **to build: stage 6** | §8 |
| Real vulnerable/fixed pairs | **to build: stage 7** | §11 |

## 11. Staged plan (each stage tested and reviewed before the next)

The owner's order. Each stage is tested and reported (BUILT, CONNECTED, VALIDATED, DEMONSTRATED kept apart) before the next starts:

| stage | work | tests and acceptance |
|---|---|---|
| 1 | **Library visibility and readable daily reports:**<ul><li>the Library gets its own heading and an explicit loading error;</li><li>the cycle writes `runs/<date>.md` and `.json` in English;</li><li>releases carry the latest report (option A)</li></ul> | UI tests on fixtures (§9) pass, including a failing Library response. The report is generated byte-for-byte from a fixed JSON fixture. The next scheduled run commits a report to `brain-cycle/state`. **The live display is not claimed as checked** |
| 2 | **Sequence in §11.1 (revision 8, amended: provenance AM-3, evidence collection only AM-4).** **(revision 7, D-3) first: the revised daily report (§8).** Then **all five engines in the cycle:**<ul><li>engine registry and the five-by-entry outcome table;</li><li>Weirdness executes;</li><li>Foundry and APEX **visible only**: every cell `not_run:not_enabled_yet`, reported as not executed</li></ul> | a test proves no (entry, engine) cell is missing, and that the report's "executed" totals equal the count of `ran` plus `abstained` cells (so `not_run` can never be counted as running). Weirdness counts are identical across two runs. Existing Structural and Slither Library records stay byte-identical |
| 3 | **Evidence, weakness records and the improvement agenda (§3.2); the split's acceptance tests T-S1 to T-S11 (§7.1, AM-2) must pass before the first epoch:**<ul><li>causes R1 to R5 from stored output;</li><li>false-alarm counts (§2.1);</li><li>groups (§7.1);</li><li>W5 to W9;</li><li>the decision ladder (§3.1);</li><li>the epoch split and usability check (§7.1);</li><li>generators G1 (contrast) and G3 (engine-output diagnosis) and the hypothesis ledger (§3.3)</li><li>"no action because…" lines</li></ul> | synthetic records with a known cause give that cause; one with no proof gives `unexplained`. No rate is shown below the §2.1 minimum. Groups keep vulnerable and fixed versions together and merge identical code. Thresholds are pinned by a test before first computation. A new-engine request is impossible while any engine stops at Q1 or Q3. The agenda is ranked, one proposal and test plan per weakness, with a build-first decision or "gather data" naming the data, and each explanation marked PROVEN or SUSPECTED; it is generated identically from fixed records and appears in the English run report. On synthetic studies with a planted cause (a feature present only in the misses), G1 produces that mechanism, and on a study without one it produces none. A G1 hypothesis records how many features were compared. The split is identical for the same salt; every class reported usable has development and grading groups and a grading safe example; a two-class group never sits on both sides; and a fixture where one project holds two classes (which revision 3's first-class rule would have left without a grading side for the second class) ends with both classes usable |
| 4 | **Brain-generated proposals and locked requests:**<ul><li>revision 7: the proposal record (§5.1), statuses (§5.2), the owner decision record (D-1: A, then A2), the idea-key resubmission check, and the rule that no request is locked or candidate registered without AUTHORISE for that version;</li><li>the request writer, both catalogues, the salted commitment, the lock and ancestry check;</li><li>the decision record (all existing candidates 0 of 3)</li></ul> | the writer is deterministic. A request edited after its lock is refused. A candidate built before its lock cannot be graded. The request contains no grading entry and no salt |
| 5 | **Separate grading and the hub display:**<ul><li>the grading session, its fixed instructions and `gradeAgainstRequest`;</li><li>hub sections "Today's run", "The five engines" and **Engine Improvements** (§9.1, read-only; it replaces "Requests and who decided")</li></ul> | grading on synthetic fixtures with a known answer, including a fail case. The grader refuses a candidate commit not frozen by the builder. The salt is revealed only after `grade.json`. Every row shows one of the three labels in words. UI tests on fixtures |
| 5c (owner decision, production migration) | **Engine Improvements controls (D-1 option B):** the append-only decision table, the bearer-token write route, the three buttons and the promotion buttons | the table refuses update and delete; a non-human `decided_by_kind` is refused; a decision on a sha256 that is not the shown version is refused; the cycle mirrors decisions into git identically twice. Applied in production only with the owner's explicit approval, in its own release |
| 5b (owner decision) | **Proper isolation and G2:**<ul><li>if the owner creates them, the separate grading repository and environment (§6.1);</li><li>if the owner approves it, generator G2 (§3.3) in its own session</li></ul> | a building-environment session is refused access to the grading repository (tested). G2 records with an uncited claim are rejected by the checker. G2 never receives a grading item (its bundle is built only from the development side, tested) |
| 6 | **Foundry and APEX executed** under the measurement plan in §8 | the sandbox denies network (a test attempts a connection and must fail). No RPC configuration is present. Both stay within the cycle's time cap. Abstention codes are recorded. APEX output never becomes a hypothesis or evidence, and its production restriction is unchanged. Each engine's "executed on N of M" changes from 0 only for entries where it produced its own output |
| 7 | **Real vulnerable/fixed collection:** the DeFiHackLabs names-only census, then pairs with a cited fix commit, from approved sources | 0 real pairs becomes N, each with provenance and a group. Only then can a request rest on real pairs |

Real-world improvement is shown only by a preregistered development-pool loop, run on the owner's approval, after a candidate passes
its request. Nothing in these stages deploys to production, runs a production migration, promotes an engine or runs LOOP-3.

### 11.1 Stage 2 implementation sequence (revision 8; starts only on the owner's approval)

Each step is tested before the next. No production change, no migration, no release, no engine policy change. Existing Structural and
Slither study records must stay byte-identical throughout.

| step | work | done when |
|---|---|---|
| 2.1 | **Daily report, revision 7 form (D-3).** Outcome line built from the queue, never "No action" while anything is open. Until stage 3, it says "Investigation is not built yet (stage 3)". Sections 1–9 of §8, each saying "not built yet (stage N)" where its source does not exist. | golden files regenerated and reviewed; the old "No action" sentence is impossible while any section has an open item (test); no clock or environment in the report (existing test) |
| 2.2 | **Engine registry.** One entry per engine: id, version, classes claimed (from `capabilities.ts`, unchanged), applicability test, inputs, time cap, and whether it executes yet | a test lists exactly five engines; claimed classes equal `capabilities.ts` |
| 2.3 | **Five-by-entry cells.** For every Library entry and engine: `ran` (outcome), `abstained:<code>`, `not_run:<reason>` or `not_applicable` | a test proves no cell is missing; "executed" totals equal `ran` + `abstained` cells only |
| 2.4 | **Weirdness executes** in the cycle, offline, on the shared model; its outputs go to the study records only (development, never research evidence) | identical Weirdness records across two runs; its 2 documented H2 questions (`Wallet.refund`, `Overflow.add`) are raised again where the Library holds those files, or recorded as not testable with the reason (a Weirdness question is never called a reproduced vulnerability; reproduction is Foundry's separate standard) |
| 2.5 | **Foundry and APEX visible, not executed:** every cell `not_run:not_enabled_yet` | the report says "executed on 0 of N" for both; no Foundry or APEX process is started (test) |
| 2.6 | **Raw engine output kept (E-1, decided yes 2026-12-04).** Each engine's raw output is stored next to its cell: for Slither, every detector that fired, including those not mapped to a class (`timestamp`, `calls-loop`, …). Stored in separate files beside the cycle's state, on the `brain-cycle/state` branch, never in the source tree (owner decision 2026-12-04), so the existing records stay byte-identical. Mapping unchanged. **Every raw result carries its provenance (AM-3, below).** | the raw file is identical across two runs; `capabilities.ts` unchanged (test); the provenance tests below pass; the report counts unmapped detectors per class without interpreting them |
| 2.7 | **Report shows the engines:** "engines executed this run: K of 5"; per engine "executed on N of M entries"; `not_run` reasons with counts | report totals checked against the cells (test) |
| 2.8 | **Verify and stop:** typecheck, full suite, the cycle run locally on a copy of the live state, a second run byte-identical | a Stage 2 report to the owner with BUILT / CONNECTED / VALIDATED / DEMONSTRATED kept apart; nothing merged or deployed without the owner's word |

Not in Stage 2: diagnostics and hypotheses (stage 3), proposals and decisions (stage 4), the Engine Improvements section (stage 5),
Foundry and APEX execution (stage 6). Step 2.6 records raw output but draws no conclusion from it; reading it is the first stage 3
diagnostic.

**Provenance of raw engine results (AM-3, owner 2026-12-04).** Every raw result record holds:

| field | content |
|---|---|
| engine | engine id and engine version (from the registry, step 2.2) |
| tool versions | every external tool and compiler used, with version and, where pinned, its sha256 from `deploy/tools/tools.lock.json` (e.g. Slither 0.11.3, solc 0.8.33) |
| input | the Library entry id and version (vulnerable or fixed), and the sha256 of the exact input files (a manifest hash) |
| run configuration | the settings that affect the result (detectors enabled, compiler settings, remappings, time cap, offline flag), stored in full with their sha256 |
| outcome | `ran`, `abstained:<code>`, `not_run:<reason>` or `not_applicable` |
| output | the sha256 of the raw output file (none when the engine did not run, stated as such) |

No clock time is part of the hashed record, so a rerun on the same inputs gives the same bytes. Tests, each must be refused or
reported: a record with any field missing (the writer refuses it, and the cell is reported as failed, never silently dropped); an input
hash that does not match the Library entry's files; an output hash that does not match the stored raw file; an engine or tool version
that does not match the registry or the tools lock; a configuration whose hash does not match its stored text; an outcome that
contradicts the presence or absence of an output file. A reader (stage 3) refuses any raw result that fails these checks.

**Stage 2 is evidence collection only (AM-4, owner 2026-12-04).** Stage 2 runs engines and records what they produced, with counts.
It generates **no** weakness diagnosis beyond the counts the cycle already produces, **no** improvement hypothesis and **no**
proposal. Tests: Stage 2 code writes nothing to the hypothesis ledger or to `eval/forge/proposals/` or `eval/forge/requests/`; the
daily report's hypothesis and proposal sections say "not built yet (stage 3)" / "(stage 4)". The Library's existing proposal list and
its "ready" rule (from phase 1, before this proposal) are left exactly as they are and are reported as before; Stage 2 adds none.
Investigation starts only at stage 3, on the owner's approval.

## 12. Outstanding work, unchanged by this proposal

- **C-H2-STATE-2 and C-X-STATE-SEQUENCE-2:** awaiting their development-pool measurement (LOOP-3/2, drafted, not run).
- **C-FUNCTION-ID-1 and C-SELECTION-1:** awaiting qualification suites.
- **LOOP-3:** not run.
- **Tare:** the synthetic compile fixes and the fourth examination are done (all checks pass). The draft rules await the owner's review,
  with open questions O-1 to O-4.
- **Knowledge Library:** 0 real pairs.

## 13. Where this sits in the architecture and the roadmap (revision 7)

Engine Improvements adds **no phase and no separate approval system**. It is the Brain's improvement path (ROADMAP §N) over the
existing engines, using the existing records:

| piece of Engine Improvements | existing home | phase |
|---|---|---|
| the engines being improved | Structural (5.4), Slither and Foundry (5.4B toolchain; Foundry's templates also serve reproduction, 5.6), the specialists (5.5), Weirdness (5.5A), APEX (5.5-APEX) | 5.4 to 5.6 |
| evidence: Library study, engine runs, false-alarm counts | Knowledge Library and the daily cycle (Brain build order: "Knowledge Library") | 5.8 |
| weaknesses, hypotheses, proposals, requests, candidates, grading, keep rule | the Forge (`apps/api/src/brain/forge`) | 5.8 "measurable learning" |
| independent grading, held-out evaluation, promotion gate | §6.1, `promotionValid`, the blind/held-out corpora | 5.8 |
| truth loop (leads challenged, reproduced, adjudicated) | 5.6 plus human adjudication: `hypothesis_reviews` (0007, applied); the full vocabulary `lead_verdicts` and experience records are the b1 **draft**, not applied | 5.6; not changed here, and its outcomes later become evidence of the S3 kind on real code |
| owner decisions on proposals | revision 8, D-1: A (session record in git) then A2 (the existing owner-signed approval mechanism, no table); B (a table modelled on `research_target_decisions`, 0034) only if chosen, with a migration | 5.1 research state |
| decision ledger (`research_decisions`, drafts 0009/0010) | records the Brain's predictions **before** outcomes on research actions | **not used and not activated here** (owner gate unchanged); proposal predictions live in the hypothesis ledger in git |
| experiment ledger and preregistration | requests are locked before building (§5) | 5.8 |
| hub | the Brain tab | ROADMAP §F / §N |

**Genuinely new components:** the proposal record and its renderer; the status derivation in front of and after the Forge stages; the
owner decision record and, later, its write route; the idea-key resubmission check; the approach track record; the Engine
Improvements section; the revised report. **New decisions needed:** listed below.

## Open decisions for revision 7

Resolved or presented for decision in revision 8, §0.4 (D-1 to D-9).

## 14. What needs a migration or a production release (revision 8)

| work | migration? | production release? | approval |
|---|---|---|---|
| Stage 2 (all steps) | no | no (cycle and records on `brain-cycle/` branches) | approval of revision 8 |
| Stage 3 (diagnostics, hypotheses) | no | no | stage approval |
| Stage 4 with D-1 A or A2 (proposals, decisions in git) | no | no | stage approval; A2 also needs your signing method |
| Showing proposals, grades and decisions on the page (stage 5 onward, and each later batch, D-2) | no | **yes**, a normal release (code and records) | your deployment approval each time |
| Stage 5c, page buttons writing decisions (D-1 B) | **yes**, one new table | **yes** | separate explicit approval for the migration and the release |
| Full lead-verdict vocabulary (`lead_verdicts`, b1 draft) | yes | yes | its existing owner gate; not part of this proposal |
| Decision ledger (0009/0010) | yes | yes | not used by this proposal; its gate unchanged |
| Stage 6 (Foundry, APEX in the cycle) | no | no | stage approval |
| A blind measurement before promotion (D-6) | no | no | your approval per candidate |
| LOOP-3 on the development pool | no | no | separate approval |
| **Promotion** of a candidate into a production engine | no (unless the candidate itself needs one) | **yes** | your separate promotion approval, `promotionValid`, then a normal release approval |

## Open items (not blocking development)

1. **Generator G2 (§3.3).** It belongs to level 3 (§3.4), a future capability. It is **not built** in this programme until the owner
   decides it should start, and whether its hypotheses count towards the Brain's share.
2. **Proper isolation (§6.1).** A separate grading repository and grading-only environment would need the owner's action. Until then,
   every grade says "auditable restriction, not isolated".
