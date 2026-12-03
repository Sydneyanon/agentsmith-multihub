# Proposal: the Brain improves all five engines, and requests new ones when the evidence justifies it

**Status: PROPOSAL for the owner's review (2026-12-03). Nothing here is built.** It extends `docs/proposals/brain-engine-request-1.md`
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

## 3. How the Brain finds and requests improvements to an existing engine

New fixed weakness rules (W5 to W9) sit beside W1 to W4. They are computed from §2's tables, development partition only, with
thresholds written into the code before they are first computed:

- **W5 missed class:** an engine missed at least 3 items of a class it claims, from at least 2 sources.
- **W6 false alarm:** an engine flagged the fixed side in at least 2 pairs, or exceeded a noise threshold already measured for it.
- **W7 reach:** an engine abstained or failed to run on at least half of at least 10 applicable items, grouped by cause R1, R2 or R4.
- **W8 disagreement:** for one class, one engine detects at least 3 items that another engine claiming the class misses. This is a
  pointer, not proof: the other engine may simply be noisy.
- **W9 new-engine signal:** see §4.

**What a weakness turns into.** Each weakness carries its engine, class, examples and proven causes, and maps by a fixed table to an
**improvement approach** for the existing engine:

| cause | approach (existing engine) | examples of what that could mean (to investigate, not to implement blindly) |
|---|---|---|
| R1 | I1 compile configuration | Slither and Foundry compile settings, versions, remappings |
| R2 | I2 input reach | Structural or APEX given inherited and dependency code; APEX resolving proxies and diamond facets |
| R3 | I3 filter correction | with its own exposure check |
| R4 | I4 executor reach | Foundry constructor modelling, deployment, linking; APEX initialisers |
| R5, or W6 | I5 rule refinement | a new or narrowed rule in that engine, e.g. reducing Weirdness W2 or W5a noise without losing its detections |

Whether the explanation holds is decided by the candidate's grading (§6), not by the request.

## 4. When a new specialist engine is justified

Only when all of these hold (W9), computed by rule:
1. A class has at least 5 development items, real pairs preferred, from at least 2 sources.
2. Every engine that claims the class misses at least half of them.
3. For **every** engine, the proven cause of those misses is R5 (no rule) or `not_applicable`. If a cause is R1, R2 or R4, the
   existing engine's reach is fixed first, because a new engine would hit the same wall.
4. No open request already covers that class.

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
  - examples split by a hash of the item id into a development half (the builder may read it) and a grading half (named by id and
    sha256 only);
  - negatives: the fixed side of each pair, or safe twins;
  - baselines: the incumbent and every other engine that claims the class;
  - regression suites: every committed qualification suite and frozen baseline of that engine;
  - pass rule (below).
- **pass rule template; only the numbers come from the request:**
  - on the grading half, the candidate gains at least half of the incumbent's misses;
  - it adds no false alarm on negatives;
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

Every row carries its data's label: `synthetic`, `labelled-dev` (smartbugs) or `real-pair-dev`. **A synthetic pass is reported as
"qualified on synthetic examples", never as an improvement.**

**Real-world improvement** needs a preregistered development-pool loop on unseen code (as LOOP-3), with the incumbent and the candidate
side by side. Promotion stays where it is: owner approval, independent review and a blind measurement (`promotionValid`, unchanged).
The Forge and the cycle can never promote.

"Independent" here means the builder does not write the rule, the data or the grader for its own candidate. In a single-agent setup,
"the builder does not read the grading half" is a recorded procedure, not a technical barrier. The stronger option is grading in a
separate session that never saw the build (Q4).

## 7. Keeping development and evaluation apart

- **Library partitions** are fixed by hash before use (development or reserved, as the development pool's `poolHalf`). Weakness rules
  read development entries only. A request's grading half is a further hash split of development items; reserved entries are never
  studied.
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
| Weirdness | **yes, new.** Deterministic, offline, reads the model. This does not change its production status (still development only) | `no_source`, `model_build_failed` |
| Foundry | **yes, new, but only with the owner's approval** to lift the cycle's current ban on `forge test`. It would run offline templates on pairs and synthetic entries in the sandbox. DeFiHackLabs proofs of concept need a fork and stay `not_run:needs_fork` (archive RPC was declined) | `no_template_for_class`, `needs_fork`, `tools_image_unverified` |
| APEX | **only with the owner's approval** to widen its target restriction from USX to Library entries, in measurement mode | `target_not_approved` until then |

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
of the two the owner is seeing has to be checked on the live hub before anything else (stage 0).

**Proposed layout, in plain English:**
1. **Today's run** (new, top of the tab): date, outcome sentence, engines ran / not run with reasons, decisions, and a link to the full
   report.
2. **The five engines** (new): one row each, with what it covers, whether it ran, its measured numbers with their source, and its open
   weaknesses (measured and suspected shown apart).
3. **Security Knowledge Library** (moved up, with its own heading): entries, real pairs (0) and practice pairs, the class map, and a
   visible error if it fails to load.
4. **Requests and who decided** (new): open and locked requests, their grades, and per candidate the decision record, with a total
   "Brain decided: 0 of 3".
5. The existing sections stay.

**Getting the daily run into the hub.** The hub cannot read a git branch at runtime.
- **A: no production change.** The run reports reach the hub only through a normal release, so the tab lags by one release.
- **B (recommended later):** an append-only cycle-report table and a write endpoint with its own narrowly scoped key. This is a
  production migration and a new credential, so it needs the owner's approval.

I recommend A now and B once the reports have proved useful.

## 10. What exists, what is partial, what must be built

| piece | status |
|---|---|
| Forge: lessons, W1 to W4, proposals, candidates, qualification, promotion gate | **exists** (2 producers, H2 only) |
| Library: entries, study by 2 engines, map, proposals, hub panel | **exists**; 0 real pairs; panel visibility unclear |
| Daily cycle, state branch, push | **exists**; 2 of 5 engines; no English report |
| Engine evaluation registry (measured numbers) | **exists**; not connected to the Forge |
| Request format, lock, decision record | **proposal** (`brain-engine-request-1.md`) |
| Engine registry, 5×entry outcome table, causes R1 to R5, W5 to W9, improvement catalogue I1 to I5 | **to build** |
| Weirdness in the cycle | **to build**, no approval needed |
| Foundry and APEX in the cycle | **to build after owner approval** |
| `gradeAgainstRequest`, the Brain tab sections, the English run report | **to build** |

## 11. Staged plan (each stage tested and reviewed before the next)

| stage | work | tests and acceptance |
|---|---|---|
| 0 | Check the live Brain tab's Library panel; show a load error instead of hiding it; add the English run report to the cycle | a hub test shows the Library heading or a visible error. The run report is generated from a fixed JSON fixture byte-for-byte, and the next scheduled run commits `runs/<date>.md` |
| 1 | Engine registry and the 5×entry outcome table; Weirdness runs; Foundry and APEX recorded as `not_run` with reasons | a test proves no (entry, engine) cell is missing. Weirdness counts are stable across two runs. Existing Library records for Structural and Slither stay byte-identical |
| 2 | Causes R1 to R5 from stored output; W5 to W9 with thresholds fixed first; the "no action because…" lines | synthetic records with a known cause give that cause; a record with no proof gives `unexplained`; thresholds are pinned by a test |
| 3 | Request writer, both catalogues, lock and ancestry check, decision record (all existing candidates 0 of 3) | determinism; a request edited after its lock is refused; a candidate built before its lock cannot be graded |
| 4 | `gradeAgainstRequest`; hub sections "Today's run", "The five engines", "Requests and who decided" | grading on synthetic fixtures with a known answer, including a fail case; every row labelled synthetic, labelled-dev or real-pair-dev |
| 5 (owner approval) | Foundry offline templates in the cycle; APEX in measurement mode on Library entries | sandbox: no network; the cycle stays within its time cap; abstention codes recorded |
| 6 (owner approval) | Real pairs: the DeFiHackLabs names-only census, then pairs with a cited fix commit | 0 real pairs becomes N, each pair with provenance; only then can a request rest on real pairs |

Real-world improvement is shown only by a preregistered development-pool loop after a candidate passes its request. Promotion stays
with the owner.

## 12. Outstanding work, unchanged by this proposal

- **C-H2-STATE-2 and C-X-STATE-SEQUENCE-2:** awaiting their development-pool measurement (LOOP-3/2, drafted, not run).
- **C-FUNCTION-ID-1 and C-SELECTION-1:** awaiting qualification suites.
- **LOOP-3:** not run.
- **Tare:** the synthetic compile fixes and the fourth examination are done (all checks pass). The draft rules await the owner's review,
  with open questions O-1 to O-4.
- **Knowledge Library:** 0 real pairs.

## Questions for the owner

1. Run Weirdness in the cycle now (no production change)?
2. Lift the cycle's ban on `forge test` for offline templates in the sandbox (stage 5)?
3. Widen APEX from USX to Library entries, in measurement mode only (stage 5)?
4. The thresholds in W5 to W9 and the pass-rule template: accept them as written, or set other numbers now, before anything is computed?
5. Run reports into the hub: A (with releases) now, B (endpoint, needs a migration) later?
6. Grade in a separate session from the build from the start?
