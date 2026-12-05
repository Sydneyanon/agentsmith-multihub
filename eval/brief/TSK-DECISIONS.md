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
