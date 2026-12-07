# SCOUT-4 PILOT: from "weird" to "proven" (pre-registration)

Status: **FROZEN (design).** TSK settled §9 on 7 Dec 2026 after Grok's review of draft 29028c3. The sha256 of this file is in
`prereg.json`. The tools are frozen in a second step (§8.1) before any gate, sweep, engine run or proof attempt. Nothing has run.

## 1. Why
SCOUT-3 failed at N = 10 (`../SCOUT-3/result.md`): the plain sweep finds almost every known bug somewhere in its list (41 of 43),
but its top 10 is barely better than random, and checker sorting did not help. A note that says "weird" carries no evidence of
harm. SCOUT-4 asks whether making the AI **prove** each top candidate with a local exploit test, and putting proven places first,
turns the sweep into a short list of real bugs.

## 2. Hypothesis
Over the pilot projects, local exploit tests written by the AI for its own top 10 places prove known High/Medium bugs. They prove
at least as many as the same procedure run on the engines' top 10, at an acceptable token cost and with few false proofs.

## 3. Universe and answer key
- **Candidates:** SCOUT-2's five reserves. They passed SCOUT-2's selection rules (§ rules 1-6 of `../SCOUT-2/sample.json`:
  ≤ 2025 public report, name check, sealed-hash check, size 450-5000 lines, ≥ 4 graded locations). They were never attempted by
  any scout, checker or engine run in SCOUT-1, 2 or 3:
  `2023-09-asymmetry`, `2023-11-panoptic`, `2024-01-napier`, `2024-02-althea-liquid-infrastructure`, `2024-03-dittoeth`.
  All are dated 2023-2024 (TSK #29: study data ≤ 2025-12-31; 2026 stays exam-only).
- **Order:** the five names sorted, shuffled with `random.Random(20261208)`. The order is written before any gate runs.
- **Build gate (no AI, outcome-blind):** in that order, a project is taken if, at the audited commit and offline:
  (a) `forge build` compiles the in-scope contracts with the dependencies the clone already pins (`project_deps.py`, as the
  SCOUT-2/3 checkers); and (b) a stub test that imports one in-scope contract and `forge-std/Test.sol` compiles and passes.
  The first **2** projects that pass are the pilot (TSK, §9 Q1). The gate log is committed before any AI step. It records the
  seed, the shuffled order, each project tried, pass or fail, and for a failure the command and the error's first line, so
  the choice can be repeated.
- **Answer key, fixed blind before any attempt:** SCOUT-2's located graded locations for the chosen projects, with SCOUT-3's
  key fix (`sample3.py` rules A and B, unchanged code) applied the same way. For asymmetry the fix already exists in
  `../SCOUT-3/sample3-log.md`. Only paths, line numbers, function names and counts are written.

## 4. Arms and lists (N = 10, fixed)
1. **SWEEP.** One plain sweep per project, byte-identical to SCOUT-3's (`task-template-PLAIN.md`, dispatch template, model,
   cap 150k). Places are grouped as in `grade3.py`.
2. **Lists of 10 places per project:**
   - `AI`: the sweep's places in their own order (SCOUT-3's SWEEP_RAW; no checker sort, which added nothing).
   - `ENG`: the engines' list (`run-engines3.sh` and `engines_list.py`, unchanged), padded with seeded pool draws as in SCOUT-3.
     A project with no engine places has no ENG arm, and the proof comparison uses the other project(s).
   - `MERGE`: AI and ENG interleaved (AI1, ENG1, AI2, ENG2, …), duplicates skipped, first 10.
   - `RND`: the random list (SCOUT-3 `draw`, seed 20261208), used for the continuity measure only (§6). Proof attempts on random
     places would cost about a third more for a baseline the continuity measure already gives.
3. **PROVE.** Every place in the union of the AI and ENG top 10 (MERGE's top 10 is inside it) gets **one proof attempt**:
   - one fresh agent per place, dispatched without knowing which list(s) the place came from;
   - the bundle is a copy of the project at the audited commit plus `PROVE.md`: the place (file, lines, function, the sweep's or
     engine's one-line note) and the rules below;
   - the agent may read the bundle and run **only** `./run-poc.sh` (offline `forge test --match-path test/scout4/*`, 120 s
     timeout, at most **6 runs**). No network, no other commands;
   - requested token cap 80k per attempt; the attempt ends with the test file and a one-paragraph claim, or "not proven".
4. **PROVEN-FIRST list:** the AI list with proven places moved to the front (AI order kept within each group).

## 5. What counts as proven
A place is **PROVEN** only if all of these hold:
1. **Runs:** the parent re-runs `forge test` on a clean copy and the test passes on the audited commit, unchanged source.
2. **Shows harm:** the test asserts that an unprivileged attacker gains, or an honest user or the protocol loses, a token
   amount > 0 against a recorded starting balance, **or** that a named invariant is broken (from the project's docs, NatSpec or
   code comments, quoted in the claim).
3. **Lint (mechanical):** no `vm.store` or `vm.etch` on in-scope contracts; no edit of any in-scope file; no `prank` or
   `startPrank` as an owner, admin or role holder after setup, unless the place is about that role being reachable; `deal`
   only to create user balances. **Price and oracle mocks** (`vm.mockCall` on, or a setter of, a price or rate source) are
   flagged, not banned. They are allowed only for a price the attacker could really cause (for example a spot price in a pool
   the attacker trades against, moved by an amount the attacker's funds in the test can move). The hand check rules on each
   one, and any other mock counts as faking.
4. **Hand check (blind to the key; fixed now):**
   - **Who:** one fresh agent per test that passed 1-3 (same model as the attempts, general-purpose, read-only, no commands).
     Its bundle holds only the place, the test, the claim, the parent's clean re-run log and `HANDCHECK.md`. No answer key, no
     report text, no list membership. The parent never reads the key files before every hand-check verdict is committed.
   - **Checklist:**
     - the setup uses the project's own deploy and initialize paths with plausible parameters;
     - the attack uses public calls by an unprivileged address;
     - every flagged mock is attacker-reachable;
     - the assertion measures the harm claimed.
   - **Outcome:** each verdict is PASS, FAKE or UNSURE and is saved verbatim. The parent cannot change a verdict. UNSURE goes to
     TSK, whose ruling is final and logged.

A test that passes 1-3 but fails 4 is a **false "proven"** and is counted as such.

**Known bug proven:** a PROVEN place that (a) matches a graded location by SCOUT-1's rule (`grade.at`, unchanged), and (b) shows
**the same root cause** as one of that location's key findings. Root cause is checked after the hand check, by a second fresh
agent per matched place. It sees the test, the claim and that location's finding titles and report text, and answers SAME,
DIFFERENT or UNSURE, saved verbatim. UNSURE goes to TSK. Only SAME counts. Matched-but-DIFFERENT places are logged with the
unmatched ones. PROVEN places that are not known bugs are logged in `unmatched-proven.md` for manual checking. They are never
wins until TSK confirms them.

## 6. Measures
**Primary (fixed):** `K_AI`, the number of graded locations proven from the AI top 10, per project and in total; and **tokens
per known bug proven** (sweep + all AI-place attempts), with TSK's dollar rate applied in the report.

**Secondary (no decision):**
- `K_ENG` and `K_MERGE` the same way (each place attempted once, so shared places count for both lists).
- Continuity, as SCOUT-3: known locations in the top 10 of PROVEN-FIRST, AI, ENG, MERGE and RND (Monte Carlo, 10,000 draws).
- Per project: tokens (sweep, attempts), attempts, tests that compiled, tests that passed, PROVEN, false "proven", unmatched proven.
- Whole-list coverage of the sweep (continuity with SCOUT-3).

## 7. Pass mark (proposed; for review)
Two projects cannot give a significant test, so this is a **go / no-go for a full SCOUT-4**, not a claim. **PILOT-PASS** iff all of:
1. `K_AI` ≥ 2 in total, with at least 1 on each pilot project;
2. `K_AI` ≥ `K_ENG` on the projects that have an ENG arm;
3. false "proven" ≤ 20% of tests that passed the lint;
4. tokens per known bug proven ≤ 1.5M.

Anything else is PILOT-FAIL. The result is kept either way. A PILOT-PASS leads to a full pre-registration with fresh projects and
a powered test. It does not count as VALIDATED.

## 8. Procedure, cost, stop rule, safety
1. **Two-step freeze.**
   - **Design:** this file, hash in `prereg.json` (done).
   - **Tools:** the gate script, the proof bundle builder, `PROVE.md`, `HANDCHECK.md`, the root-cause prompt, `run-poc.sh`, the
     lint and `grade4.py` are built to this text and unit-tested on synthetic data only. Their hashes go in `prereg-tools.json`,
     which is pushed before the gate runs.
   - Where a tool and this text disagree, the text wins and the fix is logged. No tool changes after the gate runs.
2. Gate and key (no AI). Commit.
3. Engines on the chosen projects (no AI). Commit.
4. **On TSK's word:** the sweeps. Save verbatim and push.
5. **On TSK's word:** the proof attempts, one project at a time. Save every test, claim and run log verbatim and push.
6. Hand check, then grade on TSK's word.
- **Cost (estimate):**
  - Sweeps cost about 150k each.
  - The AI and ENG top 10s overlap little, so a project needs about 15-20 attempts at about 50-80k each.
  - That is about **1.0-1.8M per project, about 2.5-3.5M for 2 projects** (§9 Q2).
  - Hard ceiling: 4M. Dispatching stops there, and the pilot is graded on the projects whose attempts are complete.
- **Retries:** none, except an infrastructure failure with no answer (logged).
- **Safety:**
  - Everything runs locally on clones.
  - No live chain, no fork RPC, no network in the attempts, no paid service, nothing deployed.
  - Tests stay in the scratch work tree; they are committed only in the ledger folder.

## 9. Settled by TSK before the freeze (7 Dec 2026, after Grok's review)
- **Q1: 2 projects.** It is a go/no-go pilot.
- **Q2: prove both top 10s (AI and ENG).** The engines won SCOUT-3, so the comparison is the point.
- **Q3: the pass mark in §7, with Grok's three changes.** A known bug counts as proven only with the same root cause (§5).
  Price and oracle mocks are allowed only when attacker-reachable, as ruled by the hand check (§5.3, §5.4). Who does the hand
  check, and that they are blind to the key, is fixed in §5.4.

## 10. Limits (stated before results)
- **Places 11-25 are not proven.** In SCOUT-3 most of the AI's real bugs sat in places 11 to 25, and this pilot tries proofs
  only on the top 10. A low `K_AI` may reflect the ranking rather than the proving. If the pilot passes, the next run proves the
  AI's top 25.
- Two projects give low power. This is a pilot.
- 2023-24 public contests: recall from training cannot be ruled out. A proof is harder to fake from memory than a pointer, but
  that is not shown.
- A test may prove a different bug in the same function as a graded location. The match rule cannot tell them apart; the hand
  check notes it.
- The blind hand check is done by the parent session, not an independent party. TSK sees every disputed case.
- Projects that fail the build gate are skipped. That biases the pilot toward projects that build cleanly, and the gate log
  shows how many were skipped.
- BUILT / CONNECTED / VALIDATED / DEMONSTRATED stay separate. A pilot pass is at most CONNECTED.
