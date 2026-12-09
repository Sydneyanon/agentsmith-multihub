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

## 6. Every run keeps its work (v3, 9 Dec 2026)
The validity-gate study could use only one run's claims because the others kept no claim text. From now on, every run
(practice, exam, shadow or live) commits, with its seal and in the same push:
- every reviewer's claims file (full text), seen list, drops, leads, `deps.json`, and the test files themselves;
- the replay log, the gate verdicts, `strengthening.json` and the three lists (CERTAIN / PROBABLE / LEADS);
- the run folder's small files (`run.json`, scope, README copy, prompts as sent). Build output, `lib/`, `node_modules/`
  and other large vendored code are left out (an archive of the run's own files is enough, as on Monetrix).
A run whose claims and tests are not in the sealed commit does not count in any trend or study.

## 6a. Pre-seal breach check (v4, 9 Dec 2026, after K2)
Before any seal commit, the orchestrator runs

    python3 hunt-engine/tools/breach_check.py <run>/hunt

and repairs every line it prints, then records the run's output in the seal commit. It checks (`DROP-RULE.md` v4):
1. every notes bullet cites a seen-list id or claim id (`A-S03`, `B-01`), or starts with `sound:` (a check that found
   the code sound, with the reason). A bullet that names an oddity and dismisses it without an id is a breach: send it
   back to its reviewer for a test (or, if the reviewer has ended, write it as a lead);
2. every `did-not-replay` seen entry has a non-empty `observed` field; one whose observation is a wrong behaviour is a
   lead, not a drop;
3. every `known-issue` seen entry quotes a known-issues source (README section, linked known-issues list, cited prior
   audit), not an automated tool's output; a V12/bot quote alone is an eligibility note, and the item is reopened;
4. every `deps*.json` entry with `"holds": "cannot check"` has a lead (the script writes `leads-from-deps.json`).
K2 (`rust-track/runs/k2`) would have failed all four checks. A run sealed with unrepaired breaches is reported as such.

## 7. Shadow runs: the only runs that count as unseen (v3, 9 Dec 2026)
**Rule.** At most **one** shadow run per week. It hunts a **live or just-ended public contest on Sherlock or Code4rena**
(never Cantina, Immunefi or Solodit) with the rules in force (`DROP-RULE.md` v3, `VALIDITY-GATE.md` v3, the outside
dependencies step). It is sealed, **never submitted**, and graded only once the judged results are public. Practice
runs on past contests can be remembered by the model; shadow runs cannot, so only shadow runs count as unseen when a
rule's promotion condition asks for fresh contests.

**Checklist (do not start one without TSK's go-ahead for that week):**
1. Pick: Sherlock or Code4rena only; running now or ended within the last 7 days; public code; judged results not yet
   public. Record the choice and why in `shadow/<date>-<contest>/CHOICE.json` before cloning.
2. Never open the contest's findings, judging or discussion pages until step 7. Never post, comment or submit anything.
   No account is used or created.
3. Prep as for practice (`tools/practice_prep.sh`, `HACKS_BEFORE=<today>`), plus fetch the official docs of every
   outside dependency named in scope into `deps-docs/` before reviewers start.
4. Hunt: first pass, chain step (Opus + Fable), drop rule v3, outside dependencies, short fuzz confirm.
5. Gate v3: both judges, one strengthening round, precedent check if `precedent.py` exists; write the three lists.
6. Seal: commit and push everything in step 6 above with `tools/seal_predictions.py`, at once, before any result is out.
7. When the judged results are public (step 2 of this file checks), grade by root cause, write `GRADE.json` beside the
   seal (never edit sealed files), add a trend row marked `"shadow": true`, and run the autopsy (step 4).
8. Report tokens and minutes in the grade.

## Guards that never bend
- Hold-out contests feed nothing until graded. Answers are not opened before every tool and reviewer has stopped.
- "Proven" means the proof replays. Admin-only or documented behaviour is not a finding.
- No secrets in output. No live targets outside `selected.json`.
- A shadow run (step 7) is the one exception to the line above: it reads a live contest's code only, and is never submitted.
