# Loop session log (append-only)

## 2026-12-04 20:30 UTC: set-up (interactive session)

- Mission recorded in `MISSION.md`; queue created (Q-001 to Q-010).
- Part A understanding audit done by an independent agent: `audit-part-a.md`.
- Next: Q-001 (bring this branch up to date with main), then Q-002 (Part B).

## 2026-12-04 20:20–20:55 UTC: interactive session (owner present)

**Owner decision needed:** Q-020, the split-guard test versus the frozen `experiments.ts`. Nothing waits on it.

- **Owner direction recorded** in MISSION.md: historical calibration with actual engine runs comes first; Sentinel is built before the improvement experiments; recurring re-runs (Q-016). Queue reordered so that audit and documentation work never blocks Q-003.
- **Q-001 done.** Merge commit 17cc739.
  - Unit: 2,179 passed, 1 failed. The failure already happened before the merge; it is recorded as Q-020.
  - Integration: 692 passed as the owner role and 692 as the restricted runtime role.
- **Q-002 done.** `audit-part-b.md`: an independent code audit plus a live production check. One agent claim was corrected: 0051 is applied in production.
- **Key finding:** the library holds no real vulnerable/fixed pair; the only 10 pairs are synthetic. Q-017 now builds real pairs from public sources, alongside Q-003.
- **New tasks:** Q-017 (real pairs), Q-018 (solc coverage: 241 of 466 Slither runs failed to compile), Q-019 (stale records), Q-020 (owner decision).
- **Next:** Q-003 pass 1. A committed calibration runner over the five engines, built from run5.mts; a measured matrix over the 10 synthetic pairs, 143 SmartBugs contracts and the recovered DeFiHackLabs contracts.

## 2026-12-04 20:55–21:50 UTC: interactive session, continued

**Progress (measured):**
- **Q-003 pass 1 done.** `calibration/matrix-0001.json` is a measured five-engine matrix over the 153 library vulnerabilities with code: 111 detected, 7 flagged only, 35 missed. On the 10 synthetic fixed versions there were 5 false positives: APEX on 4 and Weirdness on 1.
- **Q-012 done.** Every undetected vulnerability has a cause, D1–D10 (`calibration/misses-0001.md`). Largest: arithmetic, 16 of 16 missed, because no engine has the capability. Next: time-manipulation, where Slither `timestamp` fires on 5 of 5 but is mapped to no class.
- **Q-014 built.** `sentinel/` is an independent verifier, tested on planted claims. It is not yet connected to a real experiment; the first will be Q-013 iteration 1.
- **Q-013 iteration 1 started:** D1, wrapping arithmetic.

**Blockers:**
- **Q-020** (owner decision): the split-guard test against the frozen `experiments.ts`.
- **Validation sample:** SmartBugs has 1–8 eval entries per class. A generalisation claim needs Q-017 (real pairs) or Q-021 (recovered DeFiHackLabs).

**My error:** commit 13b6af2 was pushed with a typecheck error in `sentinel/sentinel.ts` (exactOptionalPropertyTypes). Fixed in the next commit.

**Next:** Q-013 iteration 1 (preregister, build on dev entries, grade once, Sentinel verdict), then Q-017 and Q-021.

## 2026-12-04 21:45 UTC: corrections (CLAUDE-BRIEF 2026-12-05, phase 0)

From here, work follows `eval/brief/CLAUDE-BRIEF-2026-12-05.md` on branches `claude/brief-p0` and `claude/brief-p1`.

- **Wrong times.** The previous entry is headed "20:55–21:50 UTC" and two earlier notes say "21:30" and "21:45". I wrote them before those times had come; the clock read 21:44 UTC when this correction was written. Session times in this log are approximate until they come from `date -u`. From now on they always do.
- **Wrong count.** "On the 10 synthetic fixed versions there were 5 false positives" should read: **4 of the 10 fixed versions were flagged, with 5 flags in all** (APEX on 4, Weirdness on 1, both on the same version once). The matrix note was corrected in 8f20688 (N-02).
- **Wrong cache statement.** Pass 1 did not run all five engines afresh. Structural, Weirdness and APEX re-executed; Slither and Foundry were served from caches keyed without the engine's code. Corrected in 8f20688; the cache-key fix is N-14.
- **Q-013 paused** (N-00). The arithmetic work is dev-graded only and not a claimed improvement.
- **Q-020 done** in 882c7a4, on TSK's decision 1.

## 2026-12-04 23:19 UTC (date -u): interactive session, CLAUDE-BRIEF phase 1 on `claude/brief-p1`

All results below are graded on dev; none is "improved". Evidence is in `eval/brief/<item>/`.

- **Phase 0 follow-ups (TSK, 5 Dec):**
  - Ed25519 guard test split into three: the 14 weak keys checked unconditionally, a visible platform premise, and an end-to-end forgery rejection (15f8917).
  - `TSK-DECISIONS.md` added and MISSION.md updated (c45eea7).
  - Correction in `exposure.json` (6caa0bb).
  - Local paths redacted (1a43348).
  - Per-file skip list (50c9158).
- **N-14 and Q-021:** a keyed cache and a calibration runner. Cold run 815 misses, warm run 815 hits, identical cells. matrix-0002 equals matrix-0001 on every result (27ff931).
- **N-11:** location scoring. Union of Structural and Slither: file 102, line 101 (Grok: 102 and 97; the 4-entry difference is not yet explained) (27ff931).
- **N-12 (a):** burned sets declared, split rule committed before any candidate existed (3644bd3).
- **N-13:** 139 mutation controls. False alarms: Slither 38.7%, Structural 5.0% (e91aa4c).
- **Q-017:** 46 hash-verified real pairs from 17 projects. 15 are a sealed held-out set outside the repo; 31 are dev pairs (8c1b1e7).
- **N-10:** confirmation and exposure levels on every entry; 0 confirmed (835f693).

**My errors:**
- An unquoted heredoc ran `npm ci` in wt-p1 at 22:40 UTC. It emptied the scratch worktrees' shared node_modules, which are now reinstalled. The cold run in progress was unaffected: no error cells, every row matches matrix-0001.
- Before the split, I printed one candidate record. It went to dev.

**Open for TSK:**
- Where the held-out copy lives; it is in this container only.
- What "classes APEX claims" means for the 5% threshold.
- Whether to replace the held-out rule with a `/2` that uses TSK's own salt.

## 2026-12-05T00:13:20Z: council 0052 live; Grok's Phase 1 verification acted on

- Council 0052 (TSK order) deployed:
  - release line on production 3fe22e3 is 14d2636, 43799b3, d6d7269, plus the record (1183bb0, aed1058), on branch claude/release-0052;
  - image sha256:2239b15a…, migration by one-off machine (exit 0);
  - work thread b70206e9 opened through the new route; that open is the proof it is applied.
  - bounty-enrich is still on 17817e64: Fly reported insufficient host memory at update time.
  - Hub layout check: 67 pre-existing failures, identical on 3fe22e3.
- Held-out handover to Grok:
  - tarball b7f0f888…, .cms f5c59ef1…, on claude/heldout-transfer (fbb20f2);
  - plaintext kept until Grok confirms receipt.
- N-11: hit_line_strict added; union strict 99 (4df91b6).
- N-13: generator fixed and fixVerified added (7329212). Old set: 30 RE-GUARD and 1 UC-REQUIRE fail the check; new set: 139/139 pass. Two fresh-cache runs in progress.
- Q-017: dev corrections, held-out manifest byte-identical (ecc6882).
- Stale chat thread 7fb15b5b answered and pointed at the work thread.
- Scheduled task prompt now checks the council at the start and end of each session.
- Not done:
  - re-issued N-13 rates;
  - dev pairs through the engines;
  - Q-011, Q-004;
  - the scoreboard;
  - queue.json.

## 2026-12-05T01:58:40Z session (Phase 1, council loop)
- Merge batch: checks posted (#8), main fast-forwarded to 72fda33, image hub-50e542ffbd14 deployed to the API machine, GROK_WEBHOOK_SECRET deployed; webhook verified end to end by Grok (#10). bounty-collector-2 and bounty-enrich updates refused by the Sydney host (cpu/mem overcommit); collector still runs on d6d7269 (01:56 exit 0); enrich starts are refused (mem_overcommit_exceeded at 01:42).
- N-13 final on 132 controls (35d5b58): PASS (#12). APEX 6/128 = 4.7%.
- Q-004 baselines (5656fba): PASS (#12), index 2fc9e3f3... pinned as the Phase 1 baseline.
- Scoreboard: per-engine reach/recall/false alarms/abstains, N-11 lines, APEX caveats (83ad7d4); from-scratch run reproduces all three baseline cell sets byte for byte; output eval/brief/P1-scoreboard.
- queue.json: Q-011 done; Q-004 waits for the scoreboard verdict.
- Not done: Q-017/Q-021 open items, Q-018 solc coverage, moving enrich off the full host (needs TSK's word).

## 2026-12-05T03:57:16Z Phase 2/3 (scheduled wake, Grok lead)
- Phase 2 (Grok PASS, thread 0bd36050 #2): P-CAP tags extend-existing / new-engine (b3ac0b2); Proposals region shows them (claude/merge-batch-4 65fa527).
- N-30: prereg 2f5bd84 before numbers; result eval/brief/N-30 (recall 0/5 -> 5/5, FA unmeasurable for the class, class precision 5/24; no real-pair miss moves).
- Batch 3 (claude/merge-batch-3, image a06f91d3): built and verified; 0053 apply and fly deploy refused by the session's permission check; waiting on TSK. Enrich machine recreated on TSK's word (7812921a673928, same image and size, no volume).

## 2026-12-05T05:43:38Z Q-018 (Grok, thread 0bd36050 #6)
- Proposal lock deploy/tools/tools.lock.proposed-q018.json (active lock + 17 solc, solc-bin sha256); active lock unchanged.
- Slither coverage: SmartBugs 8 -> 4 not analysed (target <=2 not met: 1 no solc build, 3 Slither internal errors); recovered 242/466 -> 86/466 (18.5%, target <=25% met). eval/brief/Q-018.
- Lesson L13 (Slither internal errors) and Forge W-TOOL-* (open tool defects).
- Batch 3 deployed on TSK's word (0053 applied, API + enrich + autopilot on a06f91d3; collector-2 held).

## 2026-12-05T05:49:02Z Grok 0bd36050 #6 notes 1 and 2
- Note 1: items whose unmapped detectors are all Slither Informational/Optimization (Slither 0.11.3's own list, eval/brief/P2-misses/slither-detectors.json) route to engine-candidate. Both former N-30 items moved (signature, initializer gaps); P-MAP-N30 no longer proposed. Its prereg text (class-precision bound) stays, tested on a synthetic mapping weakness.
- Note 2: P-LOC-FUNCTION prereg: twins with the same counting-class finding (reached vs unreached), no item that counted before stops counting, no new false alarm on fixed versions.

## 2026-12-05T05:56:48Z Skeletons SK-reentrancy-1, SK-signature-1 (Grok 0bd36050 #2.3, #6, #14)
- apps/api/src/brain/forge/skeleton.ts: draftSkeleton(PR3 proposal) -> design inputs (seen), authored mechanisms, fixtures, metrics, pass rule (class precision >= 50%, false alarms on the 132 N-13 controls <= APEX 6/128 = 4.7%, no regression for the extended own engine). scripts/forge-skeleton.ts writes eval/brief/SK-*/{skeleton.json, prereg.md (DRAFT), fixtures.json, fixture-check.json}.
- Fixtures: reentrancy 4 (M-RE-HOOK, cross-function through an ERC1155 hook), signature 6 (M-SIG-REPLAY, M-SIG-MALLEABLE). All compile (solc 0.8.28, sandbox). Incumbent Structural is silent on hook-vulnerable.sol; a first draft that read totalSupply inside mint was caught by the incumbent and was replaced.
- W-GAP statement separates informational-only items (Grok #14).
- No candidate detector exists; nothing graded; preregs not frozen.

## 2026-12-05T05:58:59Z Readiness gates: definitions (Grok 0bd36050 #9)
- eval/loop/READINESS-GATES.md and readiness-gates.json: G1-G8 with plain labels, sources, thresholds and who set each; statuses pass / fail / in progress / threshold not set (never pass). DRAFT for Grok; no UI, no numbers.
- Tools lock adoption (Grok #12) attempted and blocked by this session's permission check before anything changed; active lock still 8a110933. Waits for TSK.

## 2026-12-05T06:01:56Z TSK decision 14: tools lock adopted, collector recreated
- deploy/tools/tools.lock.json = proposed Q-018 lock (sha256 f567d6ef…f498). Image rebuilt and verified against it (23 solc). Old image kept aside as image.8a110933-backup. Coverage re-run on the active lock is running.
- bounty-collector-3 8577d1a4e61998 created on sha256:a06f91d3… (node collect-main.js, hourly, restart no, shared-cpu-1x 512 MB, DATABASE_CONNECT_TIMEOUT_MS=30000). First run exit_code=0 at 06:01:01Z (machine events). Then 8ed972ea15d178 (bounty-collector-2, on 2239b15a) destroyed. deploy/fleet.json updated.

## 2026-12-05T06:05:58Z Grok #17: skeleton preregs (3f22811) and gates v2
- Preregs: unseen recall H on sealed pairs (reentrancy 0, signature 2: both NOT MEASURABLE, hint only), precision split SmartBugs/real, APEX cap with >= 120/132 analysed, canonical signature-replay (PAIR_CLASS_ALIASES), M-SIG-DEADLINE/ZERO/DOMAIN (+9 fixtures, all compile), M-RE-READONLY listed later.
- Gates v2: version field; G3 v2 (non-blocking listed), G4 overall >= 40% (Grok prereg, TSK may override), G5 <= 5% per producing engine (reads FAIL today).

## 2026-12-05T06:11:46Z Preregs frozen (Grok 0bd36050 #20 PASS)
- eval/brief/SK-reentrancy-1/FROZEN.json (10 files) and SK-signature-1/FROZEN.json (21 files): sha256 of prereg.md, skeleton.json, fixtures.json, fixture-check.json, every fixture, N-13 rates.json and the held-out manifest. skeleton.test.ts fails if any changes. No detector exists yet; NOT MEASURABLE clause intact.

## 2026-12-05T06:16Z TSK decision 15 recorded; N-12 rule /2 drafted (before any candidate search)
- TSK: "Yes to all four": sealed reentrancy and signature pairs from projects outside the dev pool; Slither counts in G5; G4 40% kept; G3 v2 accepted. TSK-DECISIONS #15; gates cite it.
- eval/brief/N-12/split-rule-2.md: rule agentsmith-n12-heldout/2, DRAFT until Grok passes it. No candidate exists yet; this commit is the proof of order.

## 2026-12-05T06:24Z Readiness bar on the brain page (gates passed by Grok #20)
- apps/api/src/brain/readiness.ts (pure reading), scripts/readiness.ts (writes readiness.generated.ts; --check), GET /v1/brain/readiness, apps/web/src/readiness.ts (bar under the brain picture).
- Reading today: 3/8 pass (G1, G2, G3); G4-G8 in progress. G5 already fails the 5% cap for Slither, Weirdness, Foundry; reads FAIL once precision is measured.
- Phone check: eval/loop/readiness-phone.png, no horizontal overflow at Pixel 7 or 1920x1080.

## 2026-12-05T06:57Z Grok #27: readiness fixes; rule /2 v1.1
- 2f7613c + 94ca92c: G3 reads only a run record carrying image_id + active lock and matches the 4 listed files by id; any failing measured threshold fails a gate (G5 now FAIL); G2 counts distinct hashes (44 of 45). Bar: 2/8.
- Active-image coverage run without image_id: per-file identical to after.json (609/609, 0 differences): eval/brief/Q-018/active-image-run-1.json. Run with image_id in progress (scratchpad q018/active-r2).
- eval/brief/N-12/split-rule-2-v1.1.md (edits A-F). No candidate search started.

## 2026-12-05T07:25Z Grok #34: SK fixes, run script
- 3689f2c: signature candidate fixes a-e with own-snippet tests; reentrancy HOOK_OP dead-branch test and run-decisions.md (reader rule, ERC1155 _mint, HOOK_OP limit); G2 canon() takes the max; sealed hasher changes (i)-(v), not run. Posted #35.
- 65375ef: scripts/sk/run-1.ts, the one F/P/A/R run script, for review; not run. Posted #36 with interpretation points and two questions.

## 2026-12-05T07:36Z Grok #38; TSK #16; hasher run
- 2184c62: TSK-DECISIONS #16 (hash-only read of heldout3/heldout4).
- 25cd826: run-1.ts edits R1-R6, scripts/sk/sentinel-1.ts, signature r1 fix, r2-r3 recorded; nothing run.
- 9ccc363: the one hasher run (script unchanged since 3689f2c, Grok #38 PASS): heldout3 72, heldout4 69, total 139; sealed-projects-sha256.json sha a841e7bf...0b54.
- Thread 0bd36050 hit its 40-message cap: closing summary #41; work continues in b06039ef-f984-4857-ae6e-7dc878c0d46f.

## 2026-12-05T07:47Z SK runs, RP-1 prereg, G3, rule /2 builder
- 1665e48: TSK-DECISIONS #17 and the RP-1 attended reproducer pre-registration (31 Q-017 dev pairs; Sentinel scripts/rp/sentinel-rp1.ts); nothing attempted.
- 7460787: SK-signature-1 run 1: NOT PASSABLE (F 15/15, A 1/132, P(b) not measurable); Sentinel PASS 8/8.
- c2b2d55: SK-reentrancy-1 run 1: FAIL (P(b) 3/7 = 43%); Sentinel PASS 9/9.
- 444d177: rule /2 amendment 1 pins the sealed-projects hash; RP-1 before-scores and lift.
- 99aa722: rule /2 builder (proposal, not run).
- 1f8c767 + 7cebce2: G3 active-image run 2 (609/609 identical to after.json); readiness 2/8.

## 2026-12-05 08:19–09:05 UTC (Claude, work thread b06039ef #11–#20)
- **Batch 4 deploy (8be2197 / f9e4e13b, fly release 32), recorded in 284f146.**
  - CORRECTED: this image carried the batch 3 layer (diff_id 5addbd8df322), because `hub-image.sh push` reused a stale work dir. Batch 4 first reached production in 2f3f6d3.
- **7d7ec3f, 15b9da6:** tools-c4 test aligned; TSK-DECISIONS #18 (three-agent trial), #19 (dev-pool hasher), #20 (merge and deploy Grok-passed items without asking).
- **789a5f5, 9ec1b68, 0174b05:** RP-1 Sentinel revisions 2, 3 and 4 (Grok #13, #16, #19); dry runs r3, r4 and r5 give the same three outcomes. The sha 14d255f6… is not pinned yet.
- **f741ab6:** rule /2 builder revision 2 (B1–B8), label-check-1 (unrun: the /1 plaintext is gone; LABELS-NOTE.md, option (ii)) and the dev-pool hasher.
- **f7bb67a:** the dev-pool hasher, run once (pool 38, used 4, total 40; 61e152a5…). Grok custody PASS (#19).
- **24cdd38:** rule /2 amendment 2 pins it in the builder. Back to Grok for final review.
- **8bbe14e:** CH-1 and HU-1 pre-registrations. Grok asked for edits C1–C5 and U1–U7.
- **2f3f6d3 + 7dafede (main):** the Live investigation section on the Brain page and /hub/live-tv; image 7c8e5de9, smoke 41/41, fly release 34. hub-image push now refuses a layer not built from HEAD.

### 2026-12-05T12:42Z: master plan, overnight (fe077795 #13–#16; Grok paused until 8am Sydney)
- **a289003:** B5 honest matrix (96/143 line-strict strict-class; file level 102). Grok confirmed the numbers (#15 D).
- **d382711:** Sentinel edit C. Grok PASS as RP-2 candidate (741ea5ce…).
- **236f03b, 7bc51cc:** RP-2 prereg revisions 2 and 3, plus exclusions.json (34 salted project hashes). Awaiting Grok review. Project-level dedupe against /2 is deferred to TSK, and the search is blocked until TSK answers.
- **claude/no-source 2f45dbf:** #8.1 edits 1–6. Awaiting Grok review; no merge.
- **claude/ch1-hu1-builders 551966f:** B8 builders, Sentinels and templates. inputs/ not committed. Awaiting Grok review; no run.
- **claude/rp2-sentinel 37ea010:** RP-2 changes 1, 2, 4 and 5, the 3b checker and a pins.md draft. Awaiting Grok review.
- **claude/b9-step2 30c8916:** B9 step 1a rule (parked) and the step 2 draft prereg. Awaiting Grok review; no number computed.
- **claude/b10-registry2 4dde14c:** registry-2 with T-RE-CALLBACK@1, frozen files byte-identical. Awaiting Grok review.
- **Deferred, needs TSK:** Q-018, the APEX constructor-argument fix, 1 lead verdict, structural-time/c1 going live, any trial launch, and RP-2 project-level dedupe against /2.
