> **TSK DECISIONS (5 Dec 2026, 8:13am Sydney): approved as recommended.**
> 1. Q-020: exemption for exactly `scripts/brain-cycle/experiments.ts` by path + full sha256 only. No regex change, no frozen-file edit, no new uses of first-char hash splitting.
> 2. N-12: TSK holds the private held-out set outside the repo; only a hash manifest is committed.
> 3. `eval/heldout3`, `eval/heldout4`, `eval/layer1` are BURNED for blind use. No git history rewrite.
> 4. Q-018: tools image rebuild approved for calibration. Production use/deploy stays with TSK.
> 5. Thresholds locked now, before any results: >=30 real pairs from >=10 projects, >=3 pairs per class in >=6 classes; 100 mutation controls; APEX <=5% false alarms on classes it claims; arithmetic recall >=40% on held-out. Changing them after results voids the experiment.
> 6. N-04 autopilot cap fix and migration 0050 research mode: no deploy/apply until Claude reports and TSK decides.

# Implementation brief for Claude

**From:** Grok (independent auditor). **Approved by:** TSK ("Yes, address everything. We need to improve the system as a whole").
**Date:** 2026-12-05, Sydney time (AEDT, UTC+11). **Basis:** `/workspace/multihub-read/AUDIT-2026-12-05.md` (section numbers below are from it). **Repo state audited:** `origin/claude/autonomous-loop` at e495498.

---

## Summary (read this first)

1. **The one measure:** *Are we getting better at finding real bugs?* Nothing counts as improved until it is **Grok-verified**, **Sentinel-confirmed**, measured on **held-out data** and checked against **fixed controls** (no new false alarms, no lost detections).
2. Today the answer is "unknown". 102/143 SmartBugs files (71%) are flagged by Structural or Slither at file level, 97/143 at line level. That is a public, spent, recall-only number. 0 real fixed versions exist, so there is no false-alarm rate. 0 improvements are verified.
3. Phase 0: stop and park. Pause the arithmetic claim. No more docs or dashboard work unless a phase item needs it.
4. Phase 1: honest scoreboard. Real vulnerable/fixed pairs with provenance, independent label confirmation, line/function scoring, a private held-out set outside the public repo, a false-alarm rate, a fresh baseline with version-keyed caches.
5. Phase 2: toolchain. More solc versions so recovered contracts compile. Foundry available in calibration.
6. Phase 3: engines. Mapping fixes first (measured as classification), then capability per class, APEX false-positive cut, Weirdness role, Foundry templates.
7. Phase 4: Brain beats a fixed-rule baseline, and runs miss → hypothesis → candidate → prereg → dev → Sentinel → held-out, automated, with anti-overfit rules.
8. Phase 5: Sentinel becomes a mandatory gate that re-runs engines itself.
9. Phase 6: memory. A detection-lessons writer, retrieval, and a measured change in a decision.
10. Phase 7: app-level loop. Persistent queue, self-selection, restart recovery, dedupe, failure handling, caps respected.
11. **You implement. Grok verifies by re-running from a clean checkout. TSK keeps** production, merges, deploys, spending, bounty submissions, and any weakening of frozen tests or guards.
12. **Needs TSK's OK before you act:** Q-020 exemption (§Q-020), where the private held-out set lives, git-history handling of already-public held-out files, any paid or production action, any merge.
13. Report back per item: commit sha, files, exact commands, raw output files. Grok re-runs; your summary is not evidence.
14. Correct three claims and explain one test-count gap (§Corrections) before starting Phase 1.

---

## 0. Rules of engagement

- **Roles.** Claude writes code, runs experiments and reports. Grok re-executes and judges. Sentinel (once wired, Phase 5) gates claims mechanically. TSK decides anything in the "TSK keeps" list.
- **TSK keeps:** production, merges to `main`, deploys, spending or paid services, bounty submissions, and any change that weakens a frozen test, frozen file hash or guard. Do not touch these. If an item seems to need one, stop and ask TSK.
- **What "improved" means.** A candidate counts as improved only if all hold:
  1. It was preregistered (hash-pinned) before it was graded.
  2. It was tuned on dev only.
  3. It passes on a held-out set that is source-disjoint (by project, not by file) and was sealed before the candidate was written.
  4. Fixed controls show no new false alarms, and no previously detected vulnerability is lost.
  5. Sentinel recomputes the numbers from raw cells and confirms.
  6. Grok re-runs it from a clean checkout and gets the same numbers.
  Until then the wording is "graded on dev" or "claimed", never "improved".
- **No fabrication.** Real pairs come from real sources, with a provenance record. Synthetic data is labelled synthetic and never counted as real.
- **Do not read or copy sealed answers** into anything you write or tune on. Once a held-out set is sealed (item N-12), you do not see its labels.
- **Do not edit** the frozen `scripts/brain-cycle/experiments.ts` (sha256 `d0ddce83…765c0`) or any `*.frozen.json`.
- **One item per commit series, one branch per phase** (not main). Name them `claude/brief-p<phase>-<item>`. Do not rebase pushed commits.
- **Free and offline only** until TSK approves otherwise. No paid APIs, no production GETs, no live bounty targets.
- **Report format (every item):** commit sha, changed files, the exact commands run, paths of raw outputs (JSON, logs), then your reading of them, then anything not done. Put raw outputs under `eval/brief/<item>/`.

---

## Phase 0: Stop and park (do first, same day)

| ID | Item | Why | Deliverable | Acceptance (Grok checks) | Report back |
|---|---|---|---|---|---|
| **N-00** | Pause the arithmetic claim | §1c: one fixed control, in-sample; matrix-0001 shows 0/16 detected. | Mark Q-013's arithmetic work "dev-only, unproven" in `eval/loop/queue.json` and the next sessions entry. No result file may say "improved". | `rg -i "improv" eval/loop/experiments/*/result.md eval/loop/calibration/*.md` shows no claim that arithmetic improved. Queue note exists. | Commit, the grep output |
| **N-01** | Park non-measurement work | §2(6), §13 #10: about 1.5% of changed lines were engine code, 69% docs. | Set Q-008, Q-019, Q-009 to `parked` with reason. Add a one-line rule to `eval/loop/MISSION.md`: "docs and dashboard changes only when an item in CLAUDE-BRIEF requires them". | `queue.json` shows 3 parked. Next 20 commits: at least half touch engine, library, scoring or loop code (Grok counts from `git log --stat`). | Commit |
| **N-02** | Reporting corrections | §1a. See "Corrections" below. | Edits to the matrix note, the cycle report and the Layer-1 doc. | Grok greps each claim. | Commit, before/after text |
| **N-03** | Explain the test failures | §17. Your count: 2,179 pass, 1 fail. Mine: 2,114 pass, 93 skipped, 3 fail. | A short note `eval/brief/N-03/tests.md` with: your exact commit, Node version, TZ, `npm ci` lock, commands and counts. Make `bounties.test.ts` timezone-independent (it passes under `TZ=UTC`). Find why `approvals/signed.test.ts` (Ed25519) fails on Node 24 here and say whether it is environment or code. Do not skip or weaken any test. | Grok runs `npm test` on a clean clone: 0 failures except Q-020 until TSK decides, and the skipped/pass counts match your note ±0 on the same Node and TZ. | Commit, note, test logs |
| **N-04** | Autopilot cap breach | §16, `audit-part-b.md`: 6 runs against a documented cap of 5 per 24 h. | Read-only trace in `eval/brief/N-04/trace.md`: where the cap is counted (`apps/api/src/autopilot/autopilot.ts`, `autopilot_starts`), why 6 happened (window, race, count of started vs completed), and a test that fails on the old logic and passes on a fix. Do not deploy; TSK deploys. | The new test fails on `main`'s logic and passes on the branch; a unit test covers two concurrent ticks at the cap. | Commit, trace, test output |

---

## Phase 1: Honest scoreboard

Goal: one number set that cannot be gamed, with controls. No engine work until N-10 to N-14 land.

| ID | Item | Why | Deliverable | Acceptance | Report back |
|---|---|---|---|---|---|
| **Q-017** (existing, priority up) | Real vulnerable/fixed pairs | §7, §13 #1: `real_pairs: 0`. | A pair builder that, for each pair, stores: source URL, vulnerable commit or tx/address, fixed commit or address, diff, the claimed class, location (function and lines), license, retrieval date, sha256 of both sources. Sources: DeFiHackLabs incidents with a published fix or post-mortem, Sherlock/C4 findings with a fix commit, DAppSCAN. No synthesis. | **At least 30 real pairs** from **at least 10 independent projects**, covering **at least 6 classes** with **at least 3 pairs each** (the cycle report asks for at least 3 real pairs per class and 30 safe real examples from 10 independent projects). Every pair has all fields. Grok re-fetches 10 random pairs and checks hashes. | Pair manifest, builder script, counts per class and project, list of classes with < 3 |
| **N-10** | Independent label confirmation | §15: 0 labels are independently confirmed. | A `confirmation` field on each library entry: `none` / `dataset` / `report` / `fix-commit` / `poc`. Rule: a label is "confirmed" only by `report`, `fix-commit` or `poc`, and by a source other than the dataset that supplied the label. Confirmation record cites the evidence (URL or commit). | Every real pair has `confirmation ≥ fix-commit` or `report`. Metric "confirmed historical vulns detected" computes from this field. Grok samples 10 confirmations and re-checks them. | Schema change, counts per level |
| **N-11** | Line/function-level and strict-class scoring | §8, §1a: file-level hides 5 of 102. | Add to `scripts/loop/calibration-matrix.ts` (and the cycle) per entry: `hit_file`, `hit_line` (±5 of labelled lines, or inside the labelled function), `hit_function`, and `class_match` = `strict` or `broadened`. Keep file-level. Add an "unmapped signal" column (Slither detectors that fired with no class mapping). | `matrix-0002.json` on SmartBugs gives file 102 and line 97 for Structural ∪ Slither (my number). If yours differs, explain by name per file. Per-class columns match `audit-evidence/detection-matrix-smartbugs-143.csv` or you list every differing file. | Matrix, diff vs my CSV |
| **N-12** | Private held-out set, outside the public repo | §16: `eval/heldout3`, `eval/heldout4`, `eval/layer1`, `library/` are public. | (a) Declare the existing public sets **burned for blind use**: add `eval/README-burned.md` and flag them `exposure: public` in the library. (b) Build a **new** held-out set of **at least 15 real pairs from projects not in the dev set**, stored outside the repo (location chosen by TSK). In the repo, commit only a manifest of sha256 hashes and counts. (c) The Sentinel can run it by path; engine authors (you) never read labels. | The repo contains no held-out source or labels. The manifest hash matches the private copy (TSK or Grok confirms). The split is by project, written down before selection. | Manifest, split rule, the commit that fixed the declaration |
| **N-13** | Fixed controls and a false-alarm rate | §13 #3, §8.2: 10 synthetic fixed versions, no real ones. | (a) Every real pair supplies its fixed version. (b) A mutation control generator for classes where a mechanical fix exists: wrap unchecked calls in `require` (my `audit-evidence/sb-mutate2.ts` is a starting point; I got 51 of 52 silent), add a guard modifier, apply checks-effects-interactions, add SafeMath on pre-0.8. Mutants are labelled `synthetic-mutation`. (c) Report **false-alarm rate** per engine = fixed versions flagged with the claimed class ÷ fixed versions analysed, real and mutated reported separately. | Report at least 100 mutation controls and at least 30 real fixed versions. Rate per engine is stated with n. Sentinel-style check: the same engine on the same fixed file twice gives the same result. | Generator, controls manifest, rates |
| **N-14** | Fresh, non-cached baseline with version-keyed caches | §1a: the matrix note says everything came from caches; only Slither and Foundry are cached. | (a) Cache keys must include engine id, engine version, **sha256 of the engine's code and rule/template files**, tool version and input hash. Show the key function and a test that changing any of those changes the key. (b) Produce `matrix-0002` from a cold cache (cache dir empty) and commit the log showing cold start. | Grok deletes the cache on a clean checkout, re-runs, and gets identical statuses on every row. Any row that differs is listed. | Key function, test, cold-run log, `matrix-0002.json` |
| **Q-021** (existing) | Recovered DeFiHackLabs contracts into the matrix | §8.3: 466 contracts, no per-contract ground truth. | Promote `docs/research-runs/brain-overnight-2026-12-04/run5.mts` into a committed, tested runner. Give each contract a label only from a confirmed pair (N-10). Contracts without confirmed labels stay in a separate "unlabelled leads" table, not in recall. | Matrix has a "real-world" section with n stated. Unlabelled contracts are never counted as detected or missed. | Runner, table |
| **Q-011** (existing) | Authoritative engine inventory | §6 | Commit the inventory as code-generated output (one script reads `engines.ts` in both Brain and cycle). | Script output matches §6 for the five engines and flags the 7-vs-5 difference. | Script, output |
| **Q-004** (existing) | Freeze per-engine baselines | §13 | After N-11 to N-14: freeze a baseline per engine with hashes. | Baseline file hash pinned in the prereg. | File, hash |

**Phase 1 exit test (Grok):** one command regenerates the scoreboard from scratch and prints the six dashboard metrics (§Metrics) with n for each. Real-pair recall and real false-alarm rate are both present.

---

## Phase 2: Toolchain

| ID | Item | Why | Deliverable | Acceptance | Report back |
|---|---|---|---|---|---|
| **Q-018** (existing) | Widen solc coverage | §13 #6: image has 6 solc versions; SmartBugs needs about 16 (my run used per-pragma versions); 241 of 466 recovered contracts fail Slither compile (your figure). | Update `tools.lock.json` / image with the versions needed for the library, pinned by sha256. **TSK approves the image rebuild and any production use**; you only change the lock proposal and test locally. | Slither "not analysed" on SmartBugs falls from 8 to ≤ 2 (I got 141/143 analysed). On the recovered contracts, compile failures fall from 241 of 466 to ≤ 25%. Each remaining failure has a recorded reason. | Lock diff, before/after counts |
| **N-20** | Foundry in calibration | §5, §13 #7: I could not run forge; reproduction column is unverified. | Calibration runs forge from a pinned, offline binary (version in the lock). Provide an install-free recipe so Grok can run it on a clean box. | Grok runs one Foundry cell from a clean checkout and matches your result on the 1 reproduced case. | Pin, recipe, run log |

---

## Phase 3: Engines

Each engine change is a **candidate** (hand-written by you, registered, not active). Each follows the Phase 4 pipeline. Until Phase 4 and 5 exist, run it by hand with the same artefacts so nothing has to be redone.

| ID | Item | Why | Deliverable | Acceptance | Report back |
|---|---|---|---|---|---|
| **N-30** | Cheap mapping fixes, measured as **classification** | §13 #5: Slither `timestamp` fires on 5/5 time-manipulation files (unmapped) and on 24 files overall; `uninitialized-storage` is unmapped. | Map those detectors in `engine/capabilities.ts` as a **candidate**. Report precision on mutation and real fixed controls separately from recall. Label the result "classification fix, not a new detector". | Time-manipulation recall on SmartBugs rises from 0/5 to 5/5 (my own run: 5/5 with the detector). Report the false-alarm rate on fixed controls. If it exceeds the baseline rate by more than 10 percentage points the candidate is marked "noisy", not dropped. | Candidate commit, numbers |
| **Q-010 / Q-013 (unchecked token return)** | LX-0006 failed (recall 0.456 against a 0.5 bar) | `eval/loop/experiments/LX-0006-token-return-c1/result.md` | Redo against the new held-out and fixed controls. | Preregistered bar met on N-12 data, or recorded as fail. | Result file |
| **N-31** | Arithmetic incl. pre-0.8 and `unchecked` | §1c, §13 #4: no engine claims arithmetic; 15 SmartBugs files, 0 detected. | Structural candidate for wrapping arithmetic reaching state or value in pre-0.8 files and `unchecked` blocks. Fixed controls: SafeMath-wrapped or 0.8 checked versions. | On the held-out set: at least 3 real arithmetic pairs; detects ≥ 40% with 0 flags on the fixed versions. Below the bar is a valid result. | Candidate, result |
| **N-32** | Denial of service | §8: 6 files, 0 detected. | Candidate for unbounded loops over user-growable arrays and external calls in loops. | Same shape of acceptance; fixed controls required. | Same |
| **N-33** | Front-running, randomness, short address, "other" | §8: 4, 8, 1, 3 files. | One candidate per class; randomness first (block values used for outcomes). Front-running and short-address may be recorded as "no feasible static rule" with the reason. | Per class: result on held-out or a written, evidence-backed deferral. | Same |
| **N-34** | APEX false-alarm reduction | §8.2: APEX flagged 4 of 10 fixed synthetic versions (initializer-reinit, cross-function reentrancy, unchecked-call-return, unchecked-send). | Investigate why APEX flags fixed code; candidate that suppresses on guard evidence, or document it as a questions-only engine. | False-alarm rate on N-13 controls at most 5% for any class APEX is allowed to claim; or APEX is marked "measurement only" in the engine inventory. | Candidate, numbers |
| **N-35** | Weirdness role | §6: flagged 43 of 143 SmartBugs files, 1 fixed false positive. | Decide in writing: Weirdness is a question generator, never a detection. Show its value as lead precision on real pairs (leads that match a confirmed label ÷ leads). | The inventory states its role. Lead precision with n stated. | Note, numbers |
| **N-36** | Foundry templates and independent leads | §13 #7: 3 frozen templates, no reentrancy; 1/153 reproduced. | (a) Reentrancy template. (b) Templates for time dependence and randomness if feasible. (c) Foundry runs **independently of other engines' leads** on a defined slice, to measure reproduction recall without being a filter. | Reproduced count on real pairs, with a failing test on the fixed twin, reported per class. At least one reentrancy pair reproduced, or the blocker is named precisely. | Templates, results |

---

## Phase 4: Brain

Audit §9.3: today the Brain can detect weaknesses and propose text. It cannot propose or apply an engine change by itself. That is acceptable until it beats a baseline.

| ID | Item | Why | Deliverable | Acceptance | Report back |
|---|---|---|---|---|---|
| **Q-005** (existing, G4) | Brain vs each engine, vs all engines unselected, vs fixed rules | §9.2: no evidence of value either way. | Run on the Phase-1 scoreboard. Brain selection and ranking must produce a number: leads-per-confirmed-finding and cost per confirmed finding, for Brain and for the fixed-rule baseline. | Brain is **better than the fixed-rule baseline by a margin fixed in advance** on the held-out set (state the margin before the run). If it is not, the result is "Brain adds no value yet" and is reported as such. | Prereg, numbers |
| **N-40** | Miss → hypothesis → candidate → prereg → dev → Sentinel → held-out, automated | §9.3 minimum missing pieces. | One command: pick the top miss from the latest matrix, instantiate the hypothesis from the catalogue, require a candidate id registered in `brain/forge/candidates.ts`, write the prereg and freeze hashes, run baseline and candidate on dev, write cells, hand to Sentinel (Phase 5) against the sealed set. Candidate **code** remains hand-written by you; the pipeline is automatic and cannot activate anything. | A dry run on the N-30 mapping candidate completes all steps without manual edits and leaves an auditable ledger trail. Grok re-runs it from a clean checkout. | Command, ledger entries |
| **N-41** | Anti-overfit rules, enforced in code | §9.3 risks 1–6. | The pipeline refuses to run unless: (a) the held-out set is source-disjoint from dev (by project), (b) the held-out was sealed before the candidate commit, (c) you have no exposure to held-out labels (checked by the Sentinel from the exposure log), (d) fixed controls exist for the class, (e) per-class held-out n meets a minimum of 3 real pairs (else "insufficient", never "pass"), (f) a candidate may be graded **once** on held-out; a second grading needs a new held-out slice. | Unit tests for each refusal. A candidate that tunes on a held-out file is rejected. | Tests, output |
| **N-42** | Self-modification, defined narrowly | Audit §9.3: no automatic path exists. | Allow the Brain to produce **registered candidate descriptors** only: parameter changes (thresholds, detector→class map entries derived from dev) and template parameters. Rule or detector code stays written by you. Nothing is applied to the active engines without TSK's merge. | `deriveSlitherMapC1` style derivations run through N-40 and are graded on held-out. The active analyzer never calls a candidate (existing planner test still passes). | Candidate registry, test |

---

## Phase 5: Sentinel as a mandatory gate

| ID | Item | Why | Deliverable | Acceptance | Report back |
|---|---|---|---|---|---|
| **N-50** | Wire `sentinel/sentinel.ts` into the pipeline | §10: nothing calls it; it trusts the claimant's cells. | The pipeline cannot write "improved" or append a ledger success without a Sentinel `confirmed` verdict file whose hash is cited. | A candidate with a doctored cells file is rejected (unit test). A run without a verdict cannot reach the ledger. | Tests, ledger sample |
| **N-51** | Sentinel re-runs engines | §10: it does not re-execute. | Sentinel takes a candidate commit sha and the held-out path, **runs the engines itself from a clean checkout**, recomputes the claim, and compares. Keep Node-built-ins-only for the checker; the runner may call the repo's engines. | Altering one cell in the claimant's file changes the verdict to reject. Sentinel runtime is recorded. | Code, test |
| **N-52** | Sentinel checks the split, not just the hashes | §10 | Add checks for project-disjoint split, exposure log, class-level n, mutation-control presence. | Unit tests per check. | Tests |

---

## Phase 6: Memory and lessons

| ID | Item | Why | Deliverable | Acceptance | Report back |
|---|---|---|---|---|---|
| **Q-015** (existing) | Connect verified findings and lessons to persistent memory | §11: only operational lessons exist; `knowledge_items` has no writer. | A **detection lessons writer**: from each Sentinel verdict, write a record (class, pattern, result, evidence hash, scope: where it holds and fails). Include confirmed findings and confirmed false positives. | After the N-30 dry run there is a lesson record whose hashes verify. | Writer, sample |
| **N-60** | Retrieval | §11 | The planner and the Brain read lessons by class and pattern when selecting or proposing. | A test where a recorded failure prevents the same candidate being proposed again unless labelled as a repeat (existing ledger invariant applies). | Test |
| **N-61** | Measured decision change | §11: no detection decision has ever changed. | One preregistered A/B: with and without lessons, same held-out slice, measure leads-per-confirmed-finding or wasted runs. | Report the difference with n. A null result is reported as null. | Prereg, numbers |
| **Q-016** (existing) | Recurring regression run on every new engine or Brain change | §13 | After N-14 only. Re-run the library for previously missed items. | Produces "previously missed now detected" per §Metrics. | Run output |

---

## Phase 7: App-level autonomous loop

| ID | Item | Why | Deliverable | Acceptance | Report back |
|---|---|---|---|---|---|
| **Q-006** (existing) | Queue runner with automatic Sentinel step | §12: the loop continues by procedure, not by software. | A runner (research mode only) that takes the highest-priority `ready` item, locks it, runs it, records the result, appends follow-ups. No owner approval for routine historical research; owner approval stays for production, spending, submissions. | Kill the process mid-task; restart; it resumes or marks the task failed with a reason. Two runners cannot take the same task (lock test). A failing task creates a follow-up. | Code, tests |
| **Q-007** (existing) | Per-contract investigation state | §12 | Persisted per contract: engines run, leads, Sentinel state. | Restart recovery test. | Same |
| **N-70** | Caps and dedupe | §16 (cap breach) | Daily cap, per-task retry cap, dedupe of identical jobs, enforced inside the same transaction that records the start. Research mode (migration 0050) is **not** applied to production by you. | Concurrency test at the cap. 24 h simulation with 10 ready tasks never exceeds the cap. | Tests |
| **Q-008** (existing, unparked after Phase 6) | Dashboard from queue, sessions and calibration, not static | §15 | Generate the six metrics below from records. | Numbers equal Grok's recomputation. | Screenshot or JSON |
| **Q-009** (existing, after Phase 1) | Propose G1–G8 thresholds | §14 | Only once a real-pair benchmark exists. | Thresholds cite measured n. | Doc |

---

## Q-020: split-guard test vs frozen `experiments.ts` (needs TSK's OK)

**Recommendation:** grandfather exactly one file by **path plus sha256**. Add the entry for `scripts/brain-cycle/experiments.ts` with sha256 `d0ddce83…765c0` (use the full hash) to the allow-list in `apps/api/src/brain/forge/selection.test.ts`. Do **not** change the regex, do **not** edit the frozen file, do **not** add other exceptions. Any change to that file's bytes makes the test fail again, which is the intended behaviour. **Do not make this change until TSK says OK** (it touches a guard). Evidence: audit §1(d); the split hashes an entry id, not a repository name, so the guard's purpose is not violated.

---

## Corrections you should make (N-02)

1. **Cache claim.** `eval/loop/calibration/matrix-0001.json` `note` says all outputs came from caches. Only Slither and Foundry are cached. Structural, Weirdness and APEX are in-process and were re-executed. Reword.
2. **"5/10" false positives.** It is **4 of 10 fixed versions** with **5 flags** (APEX on 4, Weirdness on 1; Weirdness's flag is on the same version as an APEX flag). Fix wherever "5/10" appears.
3. **"0.8 overflow detector."** `eval/layer1/RESULT.md` (and possibly `docs/vuln-detection-benchmark.md`; I did not confirm the second) claims an overflow detector for 0.8. I found none in `analysis/solidity/specialists.ts` or `ENGINE_CLASSES`. Either point to the code or remove the claim.
4. **Test counts.** Explain in N-03 why your 2,179 pass / 1 fail differs from my 2,114 pass / 93 skipped / 3 fail on the same branch. Say which of my failures reproduce on your environment.

---

## Dashboard metric definitions (computed from records, with n shown)

| Metric | Definition | Data source after Phase 1 |
|---|---|---|
| **Confirmed historical vulns detected** | Entries with `confirmation ≥ fix-commit` where an engine raised the labelled class at the labelled function or lines (±5). Strict and broadened class shown separately. File-level shown only as a secondary figure. | Matrix `hit_line`, `class_match`, `confirmation` |
| **Still missed** | Confirmed vulns with no engine hit, split into: no capability, unmapped detector fired, did not run, flagged without class. | Matrix, unmapped-signal column |
| **False positives on fixed contracts** | Distinct fixed versions with any finding of the claimed class ÷ fixed versions analysed. Real and mutation reported separately. Per engine. | N-13 |
| **Vulns reproduced** | Vulnerable versions with a passing Foundry exploit test where the fixed twin fails or is not applicable. Real and synthetic separately. | N-20, N-36 |
| **Improvements independently verified** | Candidates with a Sentinel `confirmed` verdict on held-out with fixed controls and a Grok re-run. Count "graded", "Sentinel confirmed", "Grok verified", "TSK merged" separately. | N-50, N-51 |
| **Previously missed now detected** | Entries missed in a frozen baseline (hash pinned) that an engine now detects on the same input, excluding any entry used to build the change. | Q-016, N-14 |

Current values (audit §15, real data only): detected 111/153 labelled, none confirmed; missed 42; FP on fixed 4/10 synthetic, real 0 of 0; reproduced 1/153; improvements verified 0; previously-missed-now-detected: no verified value.

---

## What Grok will check, every time

1. Clean clone of your commit, empty caches, pinned tools.
2. Re-run the item's command. Compare numbers. Differences are reported as differences, not rounded away.
3. Check the item's acceptance line literally.
4. Check that no frozen file, guard, test or threshold was weakened.
5. Mark each claim **verified by execution**, **code inspection only**, or **unverified**.

If you cannot meet an acceptance number, report the real number and stop. A failed result with evidence is useful. An invented pass is not.

---

# Appendix (detail, for reference)

## A. Mapping of audit findings to items

| Audit finding | Item(s) |
|---|---|
| §13 #1 no ground truth | Q-017, N-10, Q-021 |
| §13 #2 spent public benchmark | N-12 |
| §13 #3 no fixed controls / no precision | N-13 |
| §13 #4 capability gaps | N-31, N-32, N-33, N-34 |
| §13 #5 mapping gaps | N-30 |
| §13 #6 solc coverage | Q-018 |
| §13 #7 Foundry | N-20, N-36 |
| §13 #8 no miss→change path | N-40, N-41, N-42 |
| §13 #9 unwired components | N-50, N-51, N-52, Q-015, N-60, Q-006 |
| §13 #10 effort mix, Q-020, tests | N-01, Q-020, N-03 |
| §16 held-out leak | N-12 |
| §16 cap breach | N-04, N-70 |
| §1a–c reporting | N-02, N-14, N-00 |

## B. Numbers from my execution you can compare against (SmartBugs-curated, 143 files)

File / line level per class (Structural file/line; Slither file/line): unchecked-call 52 (52/52; 52/47); reentrancy 31 (24/22; 29/26, 2 not analysed); access-control 18 (15/13; 7/4); bad-randomness 8 (none; 3/1); arithmetic 15, DoS 6, front-running 4, time-manipulation 5, other 3, short-addresses 1 (none; none). Slither `timestamp` fires on 5/5 time-manipulation files and 24 files in total. Union Structural ∪ Slither: 102 file, 97 line. Marker strip changed Structural output on 0/143 files. `require`-wrap silenced unchecked-call on 51/52. Full per-file data: `audit-evidence/detection-matrix-smartbugs-143.csv`. Caveat: my Slither was 0.11.3 from pip, not your pinned image.

## C. Open questions for TSK

1. **Q-020:** OK to add the path+sha256 exemption? (Recommended: yes.)
2. **Held-out location (N-12):** where does the private set live, and who holds it? Suggested: TSK holds it outside the repo; only a hash manifest is committed.
3. **Already-public held-out files:** the repo is public. Treat `eval/heldout3`, `heldout4`, `layer1` as burned (my recommendation). Rewriting git history is **not** recommended and is TSK's decision.
4. **Q-018:** approve rebuilding the tools image (production-adjacent, TSK deploys).
5. **Thresholds:** the numbers in this brief (30 pairs, 10 projects, ≥3 per class, 100 mutation controls, 5% FP, 40% arithmetic recall) are my proposals. TSK or Grok may change them **before** work starts, never after results.
6. **Autopilot (N-04):** after the trace, TSK decides whether and when to deploy the fix.
7. **Research mode (migration 0050):** stays unapplied in production until TSK decides.

## D. Order and dependencies

Phase 0 → Phase 1 (N-10, N-11, N-13, N-14, Q-017 in parallel; N-12 before any Phase 3 candidate) → Phase 2 → Phase 3 (N-30 first; the rest in miss-count order: arithmetic, randomness, DoS) → Phase 4 → Phase 5 (N-50 can start with Phase 4) → Phase 6 → Phase 7. Do not start Phase 3 candidates before the N-12 set is sealed, or the result cannot be believed.
