# Hunt autopilot: what the scheduled session does

TSK, 8 Dec 2026: "The idea is for the system to be autonomous." A scheduled Claude session reads this file and works
through it top to bottom. It needs nobody at the keyboard. It never submits, never spends money, never opens an
account, never merges to main and never deploys. Work goes on a `claude/` branch and is pushed.
Budget: 5M tokens per session; stop and write down where you stopped. End with at most 10 plain-English lines.

## 0. Setup (a fresh session starts with nothing)
Check out branch `claude/hunt-engine-blind3` of Sydneyanon/agentsmith-multihub. Steps 1 and 2 need only python and curl.
Steps 3 and 5 need the tools: `hunt-engine/install/install-all.sh` (no Certora), then `export PATH=$PATH:~/.foundry/bin`.

## 1. Library (every run, no AI needed)
    python3 hunt-library/scripts/auto_learn.py
Loads newly judged contests on or before the study line, rebuilds the library, and lists later contests in
`hunt-library/auto/exam-queue.json`. Commit and push what changed. A contest in the exam queue is NOT read.

    python3 hunt-library/scripts/hack_notes.py fold
First `python3 hunt-engine/tools/hub_pull.py`: it copies Grok's new hack notes from the hub into
`hunt-library/inbox/x-hacks.jsonl` and writes TSK's hunt ticks to `bounties/selected.json` (it needs the hub's two read
routes, branch `claude/hub-small-fixes`; until they are deployed it prints "not pulled" and changes nothing: carry on).
Then the fold takes Grok's hack notes (`hunt-library/inbox/x-hacks.jsonl`) into `hunt-library/hacks/notes.jsonl`: duplicates out, each matched to a bug-type card or
written up as a "new shape" proposal. Reviewers get `ai-tasks/review/recent-hacks.md` (last 60 days) from
`tools/practice_prep.sh`; for a sealed blind run set `HACKS_BEFORE=<day the contest ended>` so no hindsight leaks in.

## 2. Exams waiting for their answers
For each sealed folder in `hunt-engine/holdout-runs/` without a `GRADE.json`: check whether the judged results are
public (Sherlock: the contest's judging repository; Code4rena: `code4rena.com/reports/<repo name>`). If they are:
grade the sealed predictions by root cause, write `GRADE.json` beside the seal (never edit the sealed files), add a
row to `practice/trend.jsonl` marked `"blind": true`, add the contest to `hunt-library/holdout/graded.json`
(`{"match": "<name fragment>", "graded_on": "..."}`) so the next library run may load it, and run the autopsy (4).

## 3. Exam queue (Mondays only, at most one; about 1M tokens)
Take the Solidity contest from the exam queue with public code and the largest pool that has no sealed folder. Run it
blind (`tools/practice_prep.sh`, Opus first pass, chain step by an independent Opus + Fable pair, short fuzz confirm),
seal with `tools/seal_predictions.py`, commit and push the seal at once. Its answers stay unopened until step 2.

## 4. Autopsy and proposals (after every grade)
For each judged bug we missed, write one proposal in `hunt-library/proposals/` : what the bug was, which fact we had or
lacked, and the smallest rule or check that would have caught it. Weekly fold: a proposal is merged into the library
only if a recheck on 2 or more OLDER contests shows it catches something there too; one-off fits are rejected and the
reason logged. Rechecks never count as scores. Log one plain-English trend line per week in `practice/WEEKLY.md`.

## 5. Selected bounties (the money step)
    python3 hunt-engine/tools/rank_contests.py
ranks open contests by expected profit into `bounties/ranked.json`. The system ranks; **TSK picks**. Hunt only what is
in `bounties/selected.json`, one at a time, highest expected profit first. That file is written only by `hub_pull.py` from
TSK's ticks in the hub; if its `pulled_at` is older than a day, or the pull failed, hunt nothing live. An entry with
`bond_required` true is hunted only when `bond_acknowledged` is also true. Then:
clone at the contest commit -> setup -> Opus first pass (keeps small things) -> chain step by Opus + Fable ->
every claim needs a proof that replays -> short fuzz confirm -> write the report.
On trial (`DROP-RULE.md`): every reviewer keeps a seen list, and a seen item is dropped only by a test that fails to replay it or by one of four
evidence-backed reason codes; a behaviour that replays but whose impact we doubt is reported in a separate "judge's call" tier.
Between the two chain reviewers, move the first one's files aside and delete `workspace/out*` and `workspace/cache*`: on Basin
the second reviewer could see the first one's build file names. A live bounty also follows `LIVE-READINESS.md`, every step,
before a claim is shown to TSK.
The report is plain English, one per bounty, in `bounties/reports/<slug>.json` (the body `tools/post_report.py` posts to the hub's Report tab;
until that tab is deployed the file is the report): what we found, how sure we are, the proof command, estimated payout and how crowded the finding is likely to
be. Then stop. TSK reads it and submits himself.

## Guards that never bend
- Hold-out contests feed nothing until graded. Answers are not opened before every tool and reviewer has stopped.
- "Proven" means the proof replays. Admin-only or documented behaviour is not a finding.
- No secrets in output. No live targets outside `selected.json`.
