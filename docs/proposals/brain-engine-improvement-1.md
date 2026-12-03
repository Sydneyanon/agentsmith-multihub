# Proposal: the Brain improves all five engines, and requests new ones when the evidence justifies it

**Status: REVISION 3, for the owner's final check before coding (2026-12-03). Revision 3 adds the intelligence loop (§3.2). Nothing here is built.** Revision 1 (`55f2ae7`) was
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
| proposals generated | for each weakness: **a proposed technical improvement** (ladder outcome + catalogue entry + the explanation, marked PROVEN or SUSPECTED), and **a test plan** with success and failure criteria | §3.1, catalogues, pass-rule template | the catalogues themselves |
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
- The top-ranked proposal that is testable now is chosen.
- If its explanation is SUSPECTED, the first step is the **diagnostic test**, which is cheap and confirms or rules out the cause. The
  build follows only if the diagnosis confirms it.
- If nothing is testable, the decision is "gather data", naming the data needed.

**What the decision record will credit to the Brain:**
- selecting the weakness;
- choosing the approach from the catalogue;
- the test plan's numbers.

The specific technical design inside the build is still Claude's. That is recorded honestly.

#### Illustration: what the first agenda would contain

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
- **What it holds that the builder does not:** the grading set. The group split (§7.1) uses a **secret salt** that the grading
  session draws when the request is written. Only `sha256(salt)` and `sha256(grading set list)` go into the locked request. The salt
  and the list are kept in a sealed folder (`eval/forge/sealed/<request>/`), added to the list of folders no building session ever
  reads, as `eval/heldout*` is today. Without the salt, the builder cannot tell which Library groups are in the grading set.
- **What the builder gets:** a development bundle exported by the grading session, listing development entries only.
- **How it grades:**
  - It checks out the candidate at the commit the builder froze, and the grader code at the lock commit. The grader's sha256 is in
    the request, so the builder cannot change it.
  - It runs `gradeAgainstRequest`, writes `grade.json` once, and only then reveals the salt and list so anyone can re-check the split.
- **What the builder cannot do:** see the grading examples, choose when or how grading runs, edit the grader or the rule, or re-grade.
  A second attempt needs a new request with a new salt.
- **Honest limit:**
  - Every session can technically read the repository. The sealed folder is a rule with an audit trail (each session's file reads are
    checked against the sealed list in the grading record where the transcript is available), not a technical wall.
  - The salt removes the easy path: the builder cannot know which entries matter.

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

**Split.** Within each vulnerability class, groups are ordered by `sha256(salt, group key)` and assigned alternately to development and
grading, so each class has groups on both sides where it has at least two. A group with items of several classes is assigned once, by
its first class in a fixed class order. If a class has fewer than 2 groups, a request on it cannot be written. That is recorded as
"not enough independent projects", never worked around.

**Library partitions.** The Library's existing partitions (library, synthetic, withheld) stay as they are. Weakness rules read
development groups only. The grading set is drawn per request (§6.1), and a group used for grading is not used for development by a
later request on the same engine and class.
- **Sealed and held-out material** (heldout to heldout4, benchmark-b, adjudications, the specialist-probe answer key) is never read. The
  heldout5 split and its exclusions are unchanged. Repositories used by any loop go into `used.json` (already done for tare).
- **Unseen evaluation** is the development pool's job (S1 to S7, one repository per loop, preregistered).
- **Provenance:** each count in §2 names the record and engine version it came from. Old results, frozen baselines, negative results and
  existing preregistrations are never rewritten. No prediction is added after a result exists.

## 8. The daily cycle, orchestrating all five engines

An **engine registry** (one entry per engine: version, inputs it needs, classes it claims, the applicability test, the budget) replaces
the hard-coded two. For every Library entry and every engine, the cycle records exactly one of: ran (with outcome), `abstained:<code>`,
`not_run:<reason>` or `not_applicable`. **No engine is ever omitted silently**: a test asserts five engines times every entry.

| engine | in the cycle | fixed `not_run` reasons |
|---|---|---|
| Structural | yes, on all entries with source | `no_source` |
| Slither | yes | `tools_image_unverified`, `no_source` |
| Weirdness | **yes, new (approved).** Offline; reads the model; results recorded. Its production status stays development only | `no_source`, `model_build_failed` |
| Foundry | **yes, new (approved, sandbox only).** Offline templates on pairs and synthetic entries in the tools sandbox: no network, no RPC, no production execution. The cycle's test changes from "no `forge test`" to "`forge test` only through the sandboxed runner, with network denied". DeFiHackLabs proofs of concept need a fork and stay `not_run:needs_fork` | `no_template_for_class`, `needs_fork`, `constructor_unmodelled`, `tools_image_unverified` |
| APEX | **yes, new (approved, measurement only)** on Library entries. Its output stays an audit-style record: never a hypothesis, evidence or promotion. Its USX production restriction is unchanged | `no_source`, `abstained:<code>` |

Until stage 6 (§11) enables Foundry and APEX, both appear in every run as `not_run:not_enabled_yet`, so all five are visible from
stage 2.

**Each run:**
1. **Check for new approved data:** the Library manifest hash and approved sources.
2. **Run every applicable engine;** a time cap per engine per run, and no AI.
3. **Update §2's tables** and the weakness list W1 to W9.
4. **Review outstanding candidates:** stage and next step, as today.
5. **Decide on improvements:** each weakness either becomes a request or carries the reason it did not.
6. **Decide on a new engine:** W9 holds or not, with the failing condition.
7. **Write and lock requests** when the evidence is sufficient: commit to a `brain-cycle/` branch for the owner. The cycle never
   builds, merges, deploys or promotes.
8. **Record "no action" with the reason** when evidence is insufficient (e.g. "reentrancy: Slither missed 2 items, the rule needs 3").

**Output, in English.** Besides `state.json`, every run writes `runs/<date>.md` and `runs/<date>.json`:
- what was new;
- which engines ran and on how many entries;
- which did not, and why;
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
| Group split with a secret salt, separate grading session | **to build** |
| `gradeAgainstRequest`, the Brain tab sections, the English run report | **to build** |

## 11. Staged plan (each stage tested and reviewed before the next)

The owner's order. Each stage is tested and reported (BUILT, CONNECTED, VALIDATED, DEMONSTRATED kept apart) before the next starts:

| stage | work | tests and acceptance |
|---|---|---|
| 1 | **Library visibility and readable daily reports:**<ul><li>the Library gets its own heading and an explicit loading error;</li><li>the cycle writes `runs/<date>.md` and `.json` in English;</li><li>releases carry the latest report (option A)</li></ul> | UI tests on fixtures (§9) pass, including a failing Library response. The report is generated byte-for-byte from a fixed JSON fixture. The next scheduled run commits a report to `brain-cycle/state`. **The live display is not claimed as checked** |
| 2 | **All five engines in the cycle:**<ul><li>engine registry and the five-by-entry outcome table;</li><li>Weirdness runs;</li><li>Foundry and APEX shown as `not_run:not_enabled_yet`</li></ul> | a test proves no (entry, engine) cell is missing. Weirdness counts are identical across two runs. Existing Structural and Slither Library records stay byte-identical |
| 3 | **Evidence, weakness records and the improvement agenda (§3.2):**<ul><li>causes R1 to R5 from stored output;</li><li>false-alarm counts (§2.1);</li><li>groups (§7.1);</li><li>W5 to W9;</li><li>the decision ladder (§3.1);</li><li>"no action because…" lines</li></ul> | synthetic records with a known cause give that cause; one with no proof gives `unexplained`. No rate is shown below the §2.1 minimum. Groups keep vulnerable and fixed versions together and merge identical code. Thresholds are pinned by a test before first computation. A new-engine request is impossible while any engine stops at Q1 or Q3. The agenda is ranked, one proposal and test plan per weakness, with a build-first decision or "gather data" naming the data, and each explanation marked PROVEN or SUSPECTED; it is generated identically from fixed records and appears in the English run report |
| 4 | **Brain-generated, locked requests:**<ul><li>the request writer, both catalogues, the salted commitment, the lock and ancestry check;</li><li>the decision record (all existing candidates 0 of 3)</li></ul> | the writer is deterministic. A request edited after its lock is refused. A candidate built before its lock cannot be graded. The request contains no grading entry and no salt |
| 5 | **Separate grading and the hub display:**<ul><li>the grading session, its fixed instructions and `gradeAgainstRequest`;</li><li>hub sections "Today's run", "The five engines", "Requests and who decided"</li></ul> | grading on synthetic fixtures with a known answer, including a fail case. The grader refuses a candidate commit not frozen by the builder. The salt is revealed only after `grade.json`. Every row shows one of the three labels in words. UI tests on fixtures |
| 6 | **Foundry and APEX enabled** under the approved restrictions | the sandbox denies network (a test attempts a connection and must fail). No RPC configuration is present. Both stay within the cycle's time cap. Abstention codes are recorded. APEX output never becomes a hypothesis or evidence, and its production restriction is unchanged |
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

## For the owner's final check

The six questions of revision 1 are decided (§0). Four details remain, each proposed and to be confirmed or changed before coding:

1. **False-alarm rate minimum (§2.1):** at least 30 safe real examples from at least 10 independent projects, before any rate is
   shown.
2. **Group thresholds:**
   - W5: 3 items from 2 projects;
   - W6: 2 safe examples from 2 projects, as a signal only;
   - W9: 5 items from 3 projects;
   - a request needs at least 2 groups per class.
3. **Sealed grading folder:** `eval/forge/sealed/` is added to the list of folders building sessions never read (CLAUDE.md-style
   rule plus a check in the grading record), alongside `eval/heldout*`.
4. **Cheap diagnostics alongside the build-first choice (§3.2):** may a diagnostic test (e.g. counting raw Slither detections) run in the same cycle as the top-ranked proposal, or strictly one at a time?
