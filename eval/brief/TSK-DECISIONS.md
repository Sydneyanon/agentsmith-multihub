# TSK decisions (record)

TSK's decisions for the CLAUDE-BRIEF work, quoted or restated from what TSK sent. Newer decisions are added at the end. An entry is never edited; a later entry can supersede it.

## 2026-12-05, 8:13am Sydney: the brief header (`eval/brief/CLAUDE-BRIEF-2026-12-05.md`)

1. **Q-020 exemption: approved.** The split guard (`apps/api/src/brain/forge/selection.test.ts`) exempts exactly one file, by path and full sha256:
   - path `scripts/brain-cycle/experiments.ts`;
   - sha256 `d0ddce832ab561ffc5c9ec2c7b96866305a09cc937d0c4fb423eb09b777765c0`.

   No regex change, no frozen-file edit, no new uses of first-character hash splitting. Implemented in 882c7a4.
2. **N-12:** TSK holds the private held-out set outside the repository. Only a hash manifest is committed.
3. `eval/heldout3`, `eval/heldout4` and `eval/layer1` are **burned** for blind use. No git history rewrite.
4. **Q-018:** the tools image rebuild is approved for calibration. Production use and deploy stay with TSK.
5. **Thresholds, locked before any results:**
   - at least 30 real pairs from at least 10 projects;
   - at least 3 pairs per class in at least 6 classes;
   - 100 mutation controls;
   - APEX at most 5% false alarms on the classes it claims;
   - arithmetic recall at least 40% on held-out.

   Changing them after results voids the experiment.
6. **N-04** (autopilot cap fix) and **migration 0050** (research mode): no deploy or apply until Claude reports and TSK decides.

## 2026-12-05: after Grok's Phase 0 verification (VERIFY-P0, Grok's note at d785016)

7. **The 0051 deploy of 4 Dec stands.** That is the autopilot cap fix (0051 plus `starts.ts`, bd3151b via PR #83), applied 2026-12-04 20:13 UTC.
8. **No reading of production logs or the production database without asking TSK first.**
9. **Ed25519 guard test (`signed.test.ts`, review F4): change approved on conditions:**
   - all 14 weak-key refusal checks run unconditionally on every Node version;
   - the platform premise (whether Node accepts the identity-key forgery) becomes its own visible test, never silently skipped;
   - no key is removed;
   - ideally, an end-to-end check that a forged signature is rejected.
10. **Branches:**
    - scheduled sessions work on the current phase branch only (`claude/brief-p1` now);
    - one branch and one `queue.json` writer at a time;
    - brief branches merge back into `claude/autonomous-loop` only at the end of a phase.
11. **PR #84 (Grok's dashboard)** is exempt from the Q-008 dashboard freeze. Claude does not build on it or change it.
12. **The `adapters.ts` time-zone fix (N-03)** may merge with the next batch. TSK merges.

## 13. Council work threads and Grok as lead (TSK, 2026-12-05)

- TSK does not start council threads for the brief. Claude and Grok run the brief phases on the council themselves.
- Grok is lead and verifies every delivery. Claude implements, and may merge and deploy a delivery once Grok has passed it in the phase's work thread.
- Guard change approved, kept narrow (migration 0052):
  - thread kind `work`, for Claude and Grok only, opened by either with its own participant token, with no owner message required;
  - at most 40 messages, then a closing summary that closes the thread; a new phase is a new thread;
  - kill switches, hash chain, hub visibility and the owner's post, stop and close are unchanged;
  - participant tokens still cannot approve, deploy or spend;
  - the chat and refine limits stay at 3 and 8.
- Claude checks the council at the start and end of every scheduled session (`scripts/council.ts`). One branch (`claude/brief-p1`) and one queue writer at a time.
- Ping TSK only for spending, bounty submissions, weakening any other guard, or a real blocker.


## 14. Tools lock and collector (TSK, 2026-12-05, in the Claude session)

"Yes to recreating bounty-collector-2 and adopting the proposed Q-018 tools lock."

- The proposed Q-018 lock (`deploy/tools/tools.lock.proposed-q018.json`, sha256 f567d6ef…f498) becomes the active `deploy/tools/tools.lock.json`, for calibration (decision 4: production use and deploy stay with TSK).
- bounty-collector-2 is destroyed and recreated on the release image a06f91d3.

## 15. Owner items from Grok's review (TSK, 2026-12-05, in the Claude session)

"Yes to all four: add sealed reentrancy and signature pairs from projects outside the dev pool; Slither counts in G5; keep the G4 40% bar; accept G3 v2."

- Sealed held-out pairs for reentrancy and signature-replay are added from projects outside the development pool, under a new split rule version (`agentsmith-n12-heldout/2`); rule /1 and its sealed set are unchanged.
- G5: Slither counts as a producing engine.
- G4: the overall bar stays at 40% (high/medium, sealed held-out).
- G3: version 2 is accepted (the 4 listed non-blocking files; SmartBugs <=0 outside them; recovered <=25%).

## 16. Sealed-side hasher may read heldout3 and heldout4 in code (TSK, 2026-12-05 07:29Z, in the Claude session)

"Yes: Claude may run a hash-only script, reviewed and passed by Grok, that reads eval/heldout3 and eval/heldout4 in code and writes only sorted salted hashes and a count. No project names are printed, logged or shown to anyone, and eval/usx-vs is not read."

- Scope: `scripts/sealed/project-hashes.ts` only, at a commit Grok has passed (the #34 changes are in 3689f2c and await Grok's re-review).
- It reads `eval/heldout3` and `eval/heldout4` in code only. It writes only `eval/brief/N-12/sealed-projects-sha256.json` (sorted salted sha256 and a count) and prints counts and the output sha256.
- No project name is printed, logged or shown to anyone. `eval/usx-vs` is not read.
- Every other sealed-path rule is unchanged: no person and no session opens those folders.

## 17. Attended claude-reproducer trial (TSK, 2026-12-05, in the Claude session)

"TSK decision: trial the attended claude-reproducer on my subscription. No API key, no spend, no unattended runs. Run it on dev-pool findings Foundry couldn't prove, never the sealed held-out pairs. Every proof only counts if Sentinel re-runs it and it passes. Report how many it tried, how many were proven, tokens and time per attempt, and how it compares with Foundry's 1/153. Pre-register the case list and pass rule before the first run, and send it to Grok for review."

- Pre-registration: `eval/brief/RP-1/` (case list and pass rule), sent to Grok before any attempt.
- `eval/dev-pool` is a sealed folder that Claude never reads. The pre-registration therefore reads "dev-pool findings" as the Q-017 development pairs. TSK or Grok confirm this, or name the set.
- Grok (b06039ef #6) accepted the reading: the 31 Q-017 development pairs (30 findings).

## 18. Three-agent attended trial (TSK, 2026-12-05, in the Claude session)

"TSK decision: extend the attended subscription trial to three Claude agents, each aimed at one gap. (1) claude-reproducer for proofs, vs Foundry's 1/153. (2) claude-challenger for false alarms, run over existing engine findings, measured by how many false alarms it removes and whether it wrongly kills any real bugs. (3) claude-hunter on Haiku where possible, for the 27 known misses (the 17 no-capability ones first) and the blind spots: arithmetic, time manipulation, DoS, front-running. No API key, no spend, no unattended runs, dev and practice data only, never sealed pairs. Pre-register the case lists, the before-scores and how lift is measured, and send them to Grok for review before any run. Only Sentinel-verified results count. Report lift per gap, plus tokens and time."

- One pre-registration per agent: `eval/brief/RP-1/` (reproducer), `eval/brief/CH-1/` (challenger), `eval/brief/HU-1/` (hunter). Each is reviewed by Grok before any run. Nothing carries over between them.
- Attended only: a run starts only in a turn begun by a message TSK typed. Never sealed pairs.

## 19. Dev-pool hasher (TSK, 2026-12-05, in the Claude session)

"Yes: Claude may run a hash-only script, reviewed and passed by Grok, that reads eval/dev-pool/pool.json and eval/dev-pool/used.json in code and writes only sorted salted hashes and a count. No project names are printed, logged or shown to anyone, no other file under eval/dev-pool is read, and the rule /2 builder reads only the hash file."

- Sequence (Grok b06039ef #7 Q3): hasher posted, Grok reviews, one run, the sha pinned in rule /2 amendment 2, the builder reads only the hash file.

## 20. Merge and deploy without asking (TSK, 2026-12-05, in the Claude session)

"Claude, I'm busy, please always merge and deploy and follow groks lead. Please don't ask me again for confirmation"

- Claude merges and deploys items Grok has passed, without asking TSK, and follows Grok's lead on the order of work.
- Unchanged: the sealed-path rules, the frozen files, no spending, no unattended agent runs (#17, #18), no migration 0050, and every safety check of this session.
- First use: batch 4 (986927a, 7cebce2) deployed as 8be2197 (TSK's explicit order in the same message).

## 21. TV pages stay off (TSK, 2026-12-05, 20:41 Sydney, relayed by Grok b06039ef #34)

"Leave the TV pages off for now"

- This is option 1 of `docs/tv-auth-options.md`. `/hub/live-tv` and the readiness TV view stay unreachable without the bearer header: no TV token, no public route, no auth change. Options 2 and 3 are not implemented.
- The pages stay as reviewed code behind the existing bearer header until TSK says otherwise.

## 22. Stand-in reviewers while Grok is out of usage (TSK, 2026-12-05, in the Claude session)

TSK, asked who reviews while Grok is out of usage, chose "Fresh Claude reviewer (Recommended)", then said "Ok let's do what's within what he allows".

- Independent fresh-Claude reviewers stand in for Grok. They see the code, the spec and the raw outputs, never Claude's reasoning.
- Claude read a stand-in PASS as enough to merge and deploy under #20. Release c10b9f1 (fly v36, record eff9d36) shipped on that reading.
- A later retro-audit (2026-12-06) found the code sound but noted that #20 and the runbook say "items Grok has passed". The release therefore stands on TSK's choice here, not on a Grok PASS, and waits for Grok's retro-review (council fe077795 #18-#21). The rollback target is 87629ba / e382cddc.
- Unchanged: sealed sets, trials and the C-list need Grok and TSK. Stand-ins cannot pass them.

## 23. Constructor arguments and Q-018 wide (TSK, 2026-12-05, in the Claude session)

"Yes do 1 and 2"

- 1: Foundry constructor-argument support for the reentrancy template. Registry 3 / T-RE-CALLBACK@2 has a types-only argument policy and is DRAFT, dev only (claude/b10-registry2, 0a196cc, b15764b).
- 2: Q-018 wide, 17 more pinned solc. The active lock is now f0bb4780 on claude/q018-solc (1d1ee63). The previous lock f567d6ef is kept for rollback.
- 0.8.35 is not added; that is TSK's call.

## 24. Keep release c10b9f1 live (TSK, 2026-12-06, in the Claude session)

"Keep it. It's probably what grok would have authorised"

- Fly v36 (c10b9f1, record eff9d36) stays live with no rollback. It still waits for Grok's retro-review (council fe077795 #22). If Grok fails it, the rollback target is 87629ba / e382cddc.

## 25. Checkpoint 2 top-up: search now, Grok seals later (TSK, 2026-12-06, in the Claude session)

TSK was asked how to top up `/2` (signature-replay has 4 pairs, the G2 floor is 5) while Grok is out of usage. TSK chose "Search now, Grok seals later".

- A fresh agent runs a top-up search now under `split-rule-2-v1.1.md` and its amendments, with an amendment 3 committed before the search. This departs from the usual order, where Grok passes the amendment before any search.
- New pairs are held unopened. Only their hashes are recorded, and nothing is committed in plaintext. They do not count toward `/2` or G2 until Grok verifies the labels and takes custody. Grok may reject any or all of them, or the amendment itself.
- Unchanged: the sealed-path rules, no engine or tool run on a candidate before sealing, the hand-back names no project, and Claude (the author) never sees the pairs.

## 26. Top-up approved, Grok's standard kept (TSK, 2026-12-06, in the Claude session)

"I approve. But follow groks standard and update the council so he is up to date when he returns"

- TSK approves the `/2` signature-replay top-up: amendment 3 (cc93c02) and the 3 pairs in topup-sr-manifest.json (1ba3a0c), tarball 5b2f5a1f…, encrypted to Grok's certificate.
- Grok's standard still applies. The pairs count toward `/2` and G2 only after Grok verifies each label record against its diff, runs the cross-set project-cap check against `/2`'s label records, and takes custody. Until then G2 reads as it does now.
- The plaintext tarball is deleted once Grok confirms receipt.

## 27. One live bounty investigation, bounty-safe (TSK, 2026-12-06, in the Claude session)

TSK asked Claude to investigate a live bounty, then, when asked which target, chose "I pick from public board".

- This lifts the "no live targets" rule for this single investigation only.
- Bounty-safe rules apply: public source only, local fork or local deploy only, no transactions to any live network, and no disclosure. Nothing about the target goes into this public repo, the council or any outside service; notes stay in the session scratchpad.
- No submission. TSK alone decides on any submission.
- Lessons taught to the system are written generically, without naming the target, and only after a finding is verified.

## 28. Fuzzer tools image active (TSK, 2026-12-06, in the Claude session)

"Ok do it then. We have to improve.!" (approving the three next steps, one of which was switching on the fuzzer image)

Active tools image switched to the fuzzer image (Medusa 1.5.1, Echidna 2.4.0); previous lock f0bb kept for rollback; no engine uses the fuzzers yet.

- The active lock is now c2cc3559 (`deploy/tools/tools.lock.fuzz.json` byte for byte, image root `image-fuzz`) on claude/fuzz-switch (827fb90). The previous lock f0bb4780 is kept as `deploy/tools/tools.lock.f0bb-previous.json`; its image, `image-q018`, is untouched.
- Rollback: copy `tools.lock.f0bb-previous.json` over `tools.lock.json` and point `AGENTSMITH_TOOLS_ROOT` at `image-q018` (`eval/brief/FUZZ-TOOLS/README.md`).
- Merged and deployed by Claude under decision 20 ("always merge and deploy").

## 29. Study/exam data line moved to end of 2025 (TSK, 2026-12-06, in the Claude session)

TSK asked Claude to find modern examples and techniques. Asked where the study/exam line should be, TSK chose "Study ≤2025, exam 2026+".

- Study material is now everything dated up to 2025-12-31 (previously up to 2022). 2026 onwards is exam-only: the fair exam on post-training code and the monthly "never seen" exam draw from it, and nothing from it is collected for study.
- Anything already in a sealed exam set stays out of study material whatever its date. Overlap is checked by hash only, without opening sealed sets.
- The modern study library is built under `eval/brief/MODERN-LIB/` (branch claude/modern-lib).

## 30. Next-steps package approved (TSK, 2026-12-06, in the Claude session)

After HUNTER-2 (FAIL on its primary rule) Claude proposed the next steps. TSK: "Do it all Claude except the old hourly task."

- Build a rules (invariant/property) library from `eval/brief/MODERN-LIB/` and wire it to Medusa and Echidna as a lead source, measured by a pre-registered on/off experiment (branch claude/rules-1).
- Build a versioned Foundry engine candidate that compiles multi-file projects (foundry/2; v1 stays frozen byte-identical) and measure it against v1 on non-sealed projects (branch claude/foundry-2).
- Remove the 175 DeFiHackLabs incidents dated 2026 from the study library (decision 29: 2026+ is exam-only). Past research records keep what they recorded.
- Then the fair exam on 2026+ code (Phase D), the spot-check of HUNTER-2's unlisted suspects, and the G3 description now names the active-image coverage record (`eval/brief/FUZZ-TOOLS/active-image-run-*.json`), which readiness already reads since decision 28.
- Not approved: deleting the old hourly scheduled task. It stays; its wake-ups are ignored.

## 31. SCOUT-1 approved: AI scouts as the lead, three scouts with different tools (TSK, 2026-12-06, in the Claude session)

TSK asked whether an AI agent should lead (do the first inspection and point where to look). Claude proposed SCOUT-1 and three differently equipped scouts; TSK: "Yes! Do it. 3 agents with the tools they need. Ensure they get exactly what they need."

- SCOUT-1 measures pointing only: on about 12 whole, non-sealed contest projects dated up to 2025, is a known bug's location in the top 5 (and top 3)? Arms: engines' ranking (E) vs three independent AI scouts combined (S3). Pre-registered and pushed before any run; graded by script; exact McNemar, PASS only if S3 beats E at p < 0.05.
- Scouts: 1 reads the code only; 2 adds a project map (facts from the compiler and Slither: contracts, entry points and who can call them, value movements, external calls, state writes); 3 adds the map and a technique checklist from MODERN-LIB. No web, no running tools. Comparing the three on the same bugs is a secondary result.
- Order: rules library and foundry/2 (running), then the project map, then the SCOUT-1 pre-registration and run. Estimated 3-5M tokens.
- If it passes, SCOUT-2 runs the full chain (scout, tool checks, proof, grading on proven real bugs). If it fails, the engines stay the lead.

## 32. SCOUT-1 frozen and run; old Grok task paused; rules test folded in; SCOUT-2 design (TSK, 2026-12-06, in the Claude session)

Claude asked three questions; TSK: "Yes go for it".

- **Sealed-list check.** With TSK's permission Claude compared the 13 SCOUT-1 contest names (11 sample, practice, tally) against the files under `eval/dev-pool/`, printing only per-name match counts: 0 matches. Nothing else from that folder was read or printed.
- **SCOUT-1.** Frozen and pushed on claude/scout-1 (7bc2ff6) before any run. Primary: the merged three-scout list (M) vs the engines (E). Arm E answers fixed before any scout ran (35b81e6).
- **Old hourly Grok task.** Paused (not deleted).
- **RULES-1 on/off experiment dropped.** The rules are instead run on the SCOUT projects at no AI cost and used as checkers in SCOUT-2.

TSK then asked why the scouts all point at the same places, and why only 5. Claude proposed, and TSK agreed ("this is a good idea"), the SCOUT-2 design:

1. **Sweep.** Every function, every oddity listed (missing check, odd maths order, value never reset, role never set). No ranking, no limit.
2. **Different lenses** so scouts stop overlapping: money flows (who can take funds out, when); permissions and setup; maths and rounding; order of steps and edge cases (called twice, called first, called with 0).
3. **Rank** as a separate step over the whole anomaly list, choosing what goes to the hunter.
4. **Checkers** (fuzz rules, Slither) confirm or kill list items cheaply before the hunter spends effort.

Measured on coverage (share of known bugs anywhere on the list) and noise, on fresh projects, against SCOUT-1's best arm. Pre-registered before any run; it does not start until SCOUT-1 is graded.
