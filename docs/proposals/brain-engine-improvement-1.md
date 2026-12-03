# Proposal: the Brain improves all five engines, and requests new ones when the evidence justifies it

**Status: REVISION 5 (2026-12-03), approved for development; stage 1 is built. Revision 6 (§0.1) is a DRAFT amendment for the owner's review: it moves the evidence thresholds from investigation to claims and adds evidence-strength labels. Stage 2 is not started.** Revision 1 (`55f2ae7`) was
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

## 0.1 Revision 6 (DRAFT for the owner's review): investigate freely, claim strictly

**Status of this section: a draft amendment. Nothing in it is built or approved. Revision 5 stays approved and in force until the owner
decides on this one. Stage 2 is not started.**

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
| build (one heavy build at a time, unchanged) | a written proposal; the queue is ordered by strength, then by cost | a ready request |
| keep the change as a **qualified candidate** | passes its tests, loses no existing detection, adds no false alarm on its safe set (R6-4) | unchanged |
| say "graded on unseen material" | at least 2 independent groups held back from the builder (§7.1) | unchanged |
| declare success, state a rate, or promote | strength S3, every existing gate in §6 and the owner's approval | unchanged |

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
6. **Claude builds it.**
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

**Recommended order.** Diagnostics first, all cheap and offline: the Slither raw dump (P-SLI-AC and P-SLI-MAP together), the G1
contrast for P-STR-REENT, the Weirdness counts and the Foundry grouping. First build, if its contrast finds a common property:
**P-STR-REENT**, the strongest miss in a class the engine claims. If it does not, **P-APX-CAUSE**, which is small and changes no
detection. The cycle's own ranking code decides this at stage 3; this table is an illustration under the rules.

### R6-7. What does not change

Sealed material, frozen baselines and preregistrations; the promotion gate; one heavy build at a time; G2 deferred; Foundry and APEX
measurement-only until stage 6; no production, migrations, promotion, LOOP-3, spending or budget change.

### R6 open questions for the owner

- **R6-Q1.** Approve the strength labels S0 to S3 as defined, or rename them?
- **R6-Q2.** Change the report's outcome sentence (R6-5) as the first item of stage 2, rather than as a separate stage 1b?
- **R6-Q3.** Allow "no engine change, re-route the class" as a proposal outcome (P-SLI-AC is the first case)?
- **R6-Q4.** Approve the diagnostics in the recommended order to run when stage 2 begins (all offline, development entries only)?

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
  - No report will call this isolation.
- **Proper isolation (proposed, needs the owner's action, no cost expected):**
  - a separate private repository that holds the sealed folder, the salt and the grading lists;
  - a separate cloud environment for grading, the only one granted that repository.
  - Building sessions run in an environment that is not granted it, so they cannot read it at all.
  - Until that exists, every grade carries the line "grading data held under an auditable restriction, not isolated".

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
7. **Write and lock requests** when the evidence is sufficient: commit to a `brain-cycle/` branch for the owner. The cycle never
   builds, merges, deploys or promotes.
8. **Record "no action" with the reason** when evidence is insufficient (e.g. "reentrancy: Slither missed 2 items, the rule needs 3").

**Output, in English.** Besides `state.json`, every run writes `runs/<date>.md` and `runs/<date>.json`:
- what was new;
- per engine, executed on how many entries, and the `not_run` reasons with counts (never merged);
- the improvement agenda: ranked weaknesses, hypotheses with their status, the build-first decision;
- what changed in strengths and weaknesses;
- each decision with its reason;
- the outcome in one sentence ("No action: no class has enough evidence; 0 real pairs in the Library").

The report is generated from the JSON by fixed templates, not by an AI, so it cannot say more than the records do. Today the first run
left only machine state.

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
4. **Improvement agenda** (new): the ranked weaknesses, each with its proposed improvement (marked hypothesis), test plan, and the build-first decision with its reason.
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
| `gradeAgainstRequest`, the Brain tab sections, the English run report | **to build** |

## 11. Staged plan (each stage tested and reviewed before the next)

The owner's order. Each stage is tested and reported (BUILT, CONNECTED, VALIDATED, DEMONSTRATED kept apart) before the next starts:

| stage | work | tests and acceptance |
|---|---|---|
| 1 | **Library visibility and readable daily reports:**<ul><li>the Library gets its own heading and an explicit loading error;</li><li>the cycle writes `runs/<date>.md` and `.json` in English;</li><li>releases carry the latest report (option A)</li></ul> | UI tests on fixtures (§9) pass, including a failing Library response. The report is generated byte-for-byte from a fixed JSON fixture. The next scheduled run commits a report to `brain-cycle/state`. **The live display is not claimed as checked** |
| 2 | **All five engines in the cycle:**<ul><li>engine registry and the five-by-entry outcome table;</li><li>Weirdness executes;</li><li>Foundry and APEX **visible only**: every cell `not_run:not_enabled_yet`, reported as not executed</li></ul> | a test proves no (entry, engine) cell is missing, and that the report's "executed" totals equal the count of `ran` plus `abstained` cells (so `not_run` can never be counted as running). Weirdness counts are identical across two runs. Existing Structural and Slither Library records stay byte-identical |
| 3 | **Evidence, weakness records and the improvement agenda (§3.2):**<ul><li>causes R1 to R5 from stored output;</li><li>false-alarm counts (§2.1);</li><li>groups (§7.1);</li><li>W5 to W9;</li><li>the decision ladder (§3.1);</li><li>the epoch split and usability check (§7.1);</li><li>generators G1 (contrast) and G3 (engine-output diagnosis) and the hypothesis ledger (§3.3)</li><li>"no action because…" lines</li></ul> | synthetic records with a known cause give that cause; one with no proof gives `unexplained`. No rate is shown below the §2.1 minimum. Groups keep vulnerable and fixed versions together and merge identical code. Thresholds are pinned by a test before first computation. A new-engine request is impossible while any engine stops at Q1 or Q3. The agenda is ranked, one proposal and test plan per weakness, with a build-first decision or "gather data" naming the data, and each explanation marked PROVEN or SUSPECTED; it is generated identically from fixed records and appears in the English run report. On synthetic studies with a planted cause (a feature present only in the misses), G1 produces that mechanism, and on a study without one it produces none. A G1 hypothesis records how many features were compared. The split is identical for the same salt; every class reported usable has development and grading groups and a grading safe example; a two-class group never sits on both sides; and a fixture where one project holds two classes (which revision 3's first-class rule would have left without a grading side for the second class) ends with both classes usable |
| 4 | **Brain-generated, locked requests:**<ul><li>the request writer, both catalogues, the salted commitment, the lock and ancestry check;</li><li>the decision record (all existing candidates 0 of 3)</li></ul> | the writer is deterministic. A request edited after its lock is refused. A candidate built before its lock cannot be graded. The request contains no grading entry and no salt |
| 5 | **Separate grading and the hub display:**<ul><li>the grading session, its fixed instructions and `gradeAgainstRequest`;</li><li>hub sections "Today's run", "The five engines", "Requests and who decided"</li></ul> | grading on synthetic fixtures with a known answer, including a fail case. The grader refuses a candidate commit not frozen by the builder. The salt is revealed only after `grade.json`. Every row shows one of the three labels in words. UI tests on fixtures |
| 5b (owner decision) | **Proper isolation and G2:**<ul><li>if the owner creates them, the separate grading repository and environment (§6.1);</li><li>if the owner approves it, generator G2 (§3.3) in its own session</li></ul> | a building-environment session is refused access to the grading repository (tested). G2 records with an uncited claim are rejected by the checker. G2 never receives a grading item (its bundle is built only from the development side, tested) |
| 6 | **Foundry and APEX executed** under the measurement plan in §8 | the sandbox denies network (a test attempts a connection and must fail). No RPC configuration is present. Both stay within the cycle's time cap. Abstention codes are recorded. APEX output never becomes a hypothesis or evidence, and its production restriction is unchanged. Each engine's "executed on N of M" changes from 0 only for entries where it produced its own output |
| 7 | **Real vulnerable/fixed collection:** the DeFiHackLabs names-only census, then pairs with a cited fix commit, from approved sources | 0 real pairs becomes N, each with provenance and a group. Only then can a request rest on real pairs |

Real-world improvement is shown only by a preregistered development-pool loop, run on the owner's approval, after a candidate passes
its request. Nothing in these stages deploys to production, runs a production migration, promotes an engine or runs LOOP-3.

## 12. Outstanding work, unchanged by this proposal

- **C-H2-STATE-2 and C-X-STATE-SEQUENCE-2:** awaiting their development-pool measurement (LOOP-3/2, drafted, not run).
- **C-FUNCTION-ID-1 and C-SELECTION-1:** awaiting qualification suites.
- **LOOP-3:** not run.
- **Tare:** the synthetic compile fixes and the fourth examination are done (all checks pass). The draft rules await the owner's review,
  with open questions O-1 to O-4.
- **Knowledge Library:** 0 real pairs.

## Open items (not blocking development)

1. **Generator G2 (§3.3).** It belongs to level 3 (§3.4), a future capability. It is **not built** in this programme until the owner
   decides it should start, and whether its hypotheses count towards the Brain's share.
2. **Proper isolation (§6.1).** A separate grading repository and grading-only environment would need the owner's action. Until then,
   every grade says "auditable restriction, not isolated".
