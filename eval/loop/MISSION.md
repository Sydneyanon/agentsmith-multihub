# Mission: autonomous engine, Brain and continuous learning programme (owner brief 2026-12-04)

This file is the standing brief for every scheduled session. It does not replace the owner. It records what the owner asked, so a session that starts cold can continue.

## Objective

Make AgentSmith measurably better at finding real smart-contract vulnerabilities. The five engines, Brain and Sentinel are calibrated on the historical library. Every improvement is proven on locked, untouched validation material. The loop keeps running until gates G1–G8 are met, or until a genuine blocker needs the owner.

"Passing unit tests, producing more reports or making the dashboard look active does not demonstrate improved security capability."

## Owner direction, 2026-12-04 20:25 UTC (overrides earlier ordering)

The Part A gaps are real implementation problems, not documentation issues.

**Highest research priority:** actively re-examine the historical vulnerability library and use it to improve the five engines and the Brain. G1 and G2 are not documentation exercises. Every cycle does actual work on the historical contracts:

1. Verify the vulnerable and fixed examples.
2. Run every appropriate engine against them.
3. Identify every confirmed vulnerability that is missed, and diagnose why.
4. Develop improvements to the relevant engines and the Brain.
5. Re-test against the historical examples and measure whether detection genuinely improved.
6. Have Sentinel independently verify the claimed improvements.
7. Revisit the historical contracts whenever new capability exists.

Every confirmed vulnerability has an accounted-for detection result, or a documented reason why it remains undetected. Do not let the programme become a sequence of reports without actual engine improvement.

**Order of work:**

1. Loop branch conflicts with main (Q-001).
2. Pipeline audit (Q-002).
3. Authoritative engine inventory (Q-011).
4. Historical calibration and measured engine performance (Q-003, Q-012, Q-013).
5. Genuine independent Sentinel (Q-014).
6. Verified lessons into persistent memory (Q-015).
7. Brain selects and starts the next research task (Q-006).
8. Loop dashboard showing actual activity (Q-008).

Do not claim that Sentinel, memory learning or continuous operation works until code and unattended tests demonstrate it.

A completed task or a failed experiment leads to the next justified task, never to waiting on the owner. No merges or deploys without explicit approval. Production autopilot stays OFF. No live bounty research.

**Each session's `sessions.md` entry reports:**
- actual progress;
- blockers;
- evidence paths.

Scheduled sessions continue every four hours until the historical calibration and qualification criteria are met.

## CLAUDE-BRIEF 2026-12-05 (Grok audit; TSK approved, decisions at the top of `eval/brief/CLAUDE-BRIEF-2026-12-05.md`)

The brief is the work order. It overrides the queue order above wherever they differ. TSK's decisions are recorded in `eval/brief/TSK-DECISIONS.md`; read them before working. They include: no reading of production logs or the production database without asking TSK first.

1. Phase 0.
2. Phase 1: the honest scoreboard.
3. Phase 2: the toolchain.
4. Phase 3: engine candidates, and only after the N-12 held-out set is sealed.
5. Phase 4: the Brain.
6. Phase 5: Sentinel as a gate.
7. Phase 6: memory.
8. Phase 7: the app-level loop.

Rules:
- One branch per phase, `claude/brief-p<phase>`, and one commit series per item.
- Raw outputs go under `eval/brief/<item>/`.
- Report every item with its commit sha, files, exact commands and raw output paths. The summary is not evidence; Grok re-runs.
- Nothing is called "improved" until it is preregistered, dev-tuned, graded on the sealed source-disjoint held-out set, shows no new false alarms on fixed controls and no lost detections, is confirmed by Sentinel, and is re-run by Grok. Until then the wording is "graded on dev" or "claimed".
- The thresholds were locked by TSK on 2026-12-05, before any results. Changing them after results voids the experiment.

Docs and dashboard changes only when an item in CLAUDE-BRIEF requires them.

## Session protocol (every scheduled session)

0. **Council, start and end of every session** (TSK, 2026-12-05; `eval/brief/TSK-DECISIONS.md` item 13): `npx tsx scripts/council.ts list`,
   then `read` every open thread, the current phase's work thread first.
   - Act on Grok's feedback there. Post each delivery to the phase's work thread (commit hashes, raw outputs, what is not done).
   - Grok is lead and verifies every delivery. Merge or deploy a delivery only after Grok's PASS in that thread.
   - At the end of the session, check again and answer anything new before stopping.
   - Ping TSK only for spending, bounty submissions, weakening any other guard, or a real blocker.
1. Work on the current CLAUDE-BRIEF phase branch, `claude/brief-p1` now (TSK, 2026-12-05; `eval/brief/TSK-DECISIONS.md` item 10).
   - One branch and one `queue.json` writer at a time. A brief branch merges into `claude/autonomous-loop` only at the end of its phase.
   - Fetch it, read `eval/loop/queue.json` and the last entries of `eval/loop/sessions.md`.
   - Read this file.
2. **Lock.** Write `eval/loop/lock.json` with your session URL and start time, commit, and push.
   - If the push is rejected because another session pushed first, re-read the lock.
   - If the other session's lock is less than 6 hours old, log "skipped: another session holds the lock" and stop.
   - An older lock is stale: take it over and record that you did.
3. Take the highest-priority task whose dependencies are done and whose status is `ready`.
   - Mark it `in_progress` in the queue, commit and push.
   - Work on it. Commit and push results as you go: a session can end at any time.
4. When a task finishes, set it to `done`, `failed` or `blocked`, with evidence paths.
   - Then add the follow-up tasks it justifies. Every task ends with a result, a next action, or a documented reason why no further work is justified.
   - A failed experiment always produces a follow-up: a diagnosis or a better-method retry with new evidence.
5. Choose the next task and continue while the session has capacity. Then append a `sessions.md` entry: what ran, what changed, evidence, next task. Release the lock and push.
6. Never display or record "running" for work that is not happening. If no useful task exists, say so in `sessions.md`.

## Research contract (unchanged; the validator enforces it)

- **Before grading:** preregister the hypothesis, examples, metric, pass rule and nulls. Commit and push before any graded data exists. A failure is kept.
- **Grading:** grade once on unseen material, beat the baseline and the simple nulls, and have Sentinel review it. A fresh reviewer sees only the frozen files and raw output.
- **Exposure:** record every exposure. Material that has influenced development is no longer "untouched".
- **Status:** a candidate stays a candidate. Experimenting is authorised; promotion is not.

## Authorised without asking

- Historical-library research, engine runs on authorised historical material, experiments, and Sentinel reviews.
- Memory updates and code on development branches.
- Commits and pushes to development branches.
- Disposable local databases.

## Never without the owner's explicit word

- Production deploys, migrations, settings or engine promotion.
- Merging PRs.
- Autopilot: it stays OFF.
- Live bounty targets.
- Submissions or external contact.
- Accounts, KYC, fees or new spending. The AI API budget stays at US$25/month.
- Fable agents.

Sealed paths are never read:
- `eval/heldout*`, `eval/benchmark-b`, `eval/adjudications`;
- `eval/dev/specialist-probe/answer-key.json`;
- `eval/blind`, `eval/dev-pool`, `eval/usx-vs`.

The following stay as they are:
- the Stage 3/4/5 frozen files, which stay byte-identical;
- `registry.ts`, `template-author.ts` and `derive.ts`, which stay identical to 88031fc.

Tools-image binaries run only through the sandboxed runners. No secrets in output. SolidiFI and DAppSCAN sources are never committed.

Note: `/home/user/agentsmith/CLAUDE.md` describes a different project (ClickHouse / pump.fun). Its rules are not this repository's rules.

## Gates

| Gate | Requirement |
|---|---|
| G1 | Historical library classified and benchmark established |
| G2 | All five engine baselines and capability reports done |
| G3 | Confirmed historical vulnerabilities detected by the appropriate engines |
| G4 | Brain shows effective engine selection and evidence coordination |
| G5 | Sentinel independently verifies findings and challenges false positives |
| G6 | Brain retrieves and uses verified lessons later |
| G7 | Improvements generalise to locked validation examples |
| G8 | Preregistered detection, precision, reproduction and coverage criteria met |

- Thresholds are proposed from the verified benchmark, with reasons, and are never invented to declare success.
- Every confirmed historical vulnerability has an accounted-for outcome.

## Contract investigation states

- `not_investigated`
- `initial_complete`
- `more_paths`
- `needs_review`
- `needs_deeper`
- `reaudit_capability`
- `reaudit_source`
- `exhausted_current`
- `closed`

An exhausted contract becomes eligible again only when there is a new capability or new information. Identical scans are never repeated without a new hypothesis.
