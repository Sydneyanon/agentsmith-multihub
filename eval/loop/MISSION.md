# Mission: autonomous engine, Brain and continuous learning programme (owner brief 2026-12-04)

This file is the standing brief for every scheduled session. It does not replace the owner. It records what the owner asked, so a session that starts cold can continue.

## Objective

Make AgentSmith measurably better at finding real smart-contract vulnerabilities. The five engines, Brain and Sentinel are calibrated on the historical library. Every improvement is proven on locked, untouched validation material. The loop keeps running until gates G1–G8 are met, or until a genuine blocker needs the owner.

"Passing unit tests, producing more reports or making the dashboard look active does not demonstrate improved security capability."

## Session protocol (every scheduled session)

1. Work on branch `claude/autonomous-loop`.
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
