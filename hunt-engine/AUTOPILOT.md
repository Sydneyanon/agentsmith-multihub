# Hunt autopilot: what the nightly session does

TSK, 9 Dec 2026: "I want an autonomous system. That's what we set out to build." A scheduled Claude session runs every
night at 21:23 UTC, reads this file and works through it **top to bottom**, with nobody starting anything. It picks its
own target, hunts, seals, grades, learns and reports. It never submits, never spends money, never opens an account,
never merges to main, never deploys and never touches its own schedule. Work goes on branch `claude/hunt-engine-blind3`
and is pushed. (This version replaces the 8 Dec file; the older text is in git history.)

## Hard rules (each with its date; nothing below overrides them)
1. **Two modes, one switch** (TSK, 9 Dec 2026). `hunt-engine/MODE.json` says `practice` (default) or `live`. Only TSK
   edits it; the worker never does. `tools/mode_check.py` refuses live unless the file carries TSK's dated words
   (`tsk_word.date`, `tsk_word.quote`). Refused = no hunt tonight (steps 1, 2 and 8 still run) and the summary says why.
2. **Practice targets are always gradeable** (TSK, 9 Dec 2026: "We should always be able to score them"). Only a
   finished Code4rena or Sherlock contest whose judged results already exist, or a sealed shadow run of an open public
   contest on a platform+type that publishes judging. Never a private contest, never unpublished results.
3. **The bounty list is never a practice source** (TSK, 9 Dec 2026: "they are for when we go live"). Before any hunt
   the target's name and repo are checked against the bounty list pulled from the hub; a match stops the hunt.
   Never a hold-out, excluded, reserved or spent name.
4. **One current-rules pointer** (TSK, 9 Dec 2026). `hunt-engine/RULES-CURRENT.json` names the current hunt prompts,
   drop rule, validity gate and judge prompt. Every stage reads what it names and nothing else.
5. **Library entries fold automatically after validation; rules change only by measurement** (TSK, 9 Dec 2026).
   Step 7 and step 9. One candidate rule change at a time; never tuned and tested on the same contest.
6. **Budget** (TSK, 9 Dec 2026): one hunt per night. **No token cap** (TSK, 9 Dec 2026: "Don't worry about token usage
   for now"; the "about 2M tokens" first written here is lifted, rewritten 10 Dec 2026 after the Panoptic run skipped its
   strengthening round for that cap). Tokens are still counted per step and reported. Reading and searching the code
   (first pass, re-assigned areas, sweep rounds, proofs of carried items) and the strengthening round are **never cut**
   for tokens. If the night would still be running at 18:00 UTC the next day, cut in this order: information arms,
   then the judge exam, then practice report packages; never the search. Scope over about 8,000 lines: fix a sub-scope
   from metadata before opening code (as `rust-track/runs/k2/SELECTION.json`).
7. **Blind scorecard by rule** (TSK, 9 Dec 2026): only truly unseen graded runs count (shadow or hold-out, sealed
   before its judged results existed; or a **hack replay**, TSK 9 Dec 2026 "Yes count hack replays": a hack after the
   model cutoff, hunted on the code as it stood before the exploit with the hack note withheld, scored as "exploited
   bug found: yes or no", listed on its own line and never mixed into payout figures); practice never counts. `autopilot/scorecard.json` is written by
   `tools/run_record.py`, never by hand.
8. **Live: build the path, do not enable it** (TSK, 9 Dec 2026). The worker never submits, never creates accounts,
   never spends money; TSK sends every package himself and records the outcome in the hub (live step L5).
9. Older guards that still hold (8 Dec 2026): answers are never opened before every tool and reviewer has stopped and
   the seal is pushed; "proven" means the proof replays; admin-only or documented behaviour is not a finding; no
   secrets in output (COUNCIL_TOKEN and others are never echoed); never fetch Immunefi, Cantina or Solodit; never read
   sealed folders except to grade their own run; never run `hunt-library/scripts/build.py` or `build_library_v2.py`
   by hand; frozen and hashed files stay byte-identical.
10. **Live: only the fingerprint is ever public** (10 Dec 2026; the repository is public). In live mode nothing about a
   claim, test, report or the programme is ever committed or pushed; only the fingerprint record
   (`live-seals/<run id>.json`). A live run lives in `live-runs/<run id>/` (git-ignored) under an opaque id;
   `tools/live_guard.py check` runs before every commit and `check --push` before every push of a live night, and a
   refusal is never worked around (no `git add -f`, no `--no-verify`, no other branch).
11. **Live: what a live run teaches goes to the hub only** (TSK, 10 Dec 2026; built 11 Dec 2026). The guard matches
   names, not meaning: a lesson, library entry or rule proposal that describes a live bug in other words would pass
   it. So on a live night no lesson, library entry, hack-note fold, grade, rule proposal or any other free text is
   committed at all: the guard lets through only the short list of fixed-shape files in live step L0 and refuses
   every other path in the repository. Lessons and rule proposals from a live run are written with
   `tools/live_learning.py` into the git-ignored `autopilot/private-live/lessons/<run id>.json` and travel to the hub
   with the run's packages (live step L7). The only public trace is a count in the daily summary. A lesson that came
   from a live run or its outcome is never rewritten "in general terms" for `hunt-library/` on any night, live or
   practice (hard rule 12 is how the tools hold that on a practice night).
12. **What a real-bounty run teaches stays in the hub, on every night** (TSK asked for it without manual safeguards;
   built 12 Dec 2026). Lessons, outcome notes and rule proposals that come from a live run or from what a platform
   said about a sent report live in the hub for good. They are only ever read into git-ignored folders. They are never
   folded into `hunt-library/`, the lessons inbox, `rule-proposals/` or its queue, the weakness ledger, a run record or
   any other committed file, on a live night or a practice night, in the same words or in other words. The public
   library learns only from public contests and public hacks. How the tools hold it (`tools/provenance.py`):
   - Every lesson and proposal carries an `origin`: `practice`, `shadow`, `hack-note` or `live`. Whatever comes through
     `hub_lessons.py`, `hub_outcomes.py` or `live_learning.py` is marked `live` by the tool itself.
   - `library_fold.py`, `hack_notes.py fold`, `rule_candidate.py register` and `queue`, `miss_breakdown.py add` and
     `run_record.py add` refuse, in both modes, an item that says `live`, says no origin, names a live run or a
     private folder, carries a name of a live run, or repeats 12 words in a row of a private lesson.
   - `live_guard.py` checks the same on every commit and push in both modes (its hooks are installed at step 0 every
     night), with the names taken from the hub's term file, so a fresh container is covered too.
   - The hunt still uses these lessons: reviewers read them from the private folder at run time (step 4); a run
     folder records only how many there were and a fingerprint of the file.
   A refusal is never worked around: not by relabelling the origin, not by rewording, not by `git add -f` or
   `--no-verify`. What the tools cannot see is a live lesson rewritten in other words and labelled `practice`; that
   stays the worker's to keep: if a thought came from a private lesson or an outcome, it goes to `live_learning.py`
   and nowhere else. The only public trace is the count line in the daily summary.

## Stop and report (end the hunt part of the night, still do steps 1, 2, 8 and 10, say which one in the summary)
- `mode_check.py` exits 2 (refused), or MODE.json changed during the run.
- `rules_current.py` exits 1 (a named rule file or section is missing, or two candidates are registered).
- `pick_target.py` exits 3 (the pick matches the hub's bounty list), 4 (no bounty list was ever pulled) or 5 (no
  eligible target: say "no eligible target tonight").
- The night would still be running at 18:00 UTC the next day (time, not tokens: hard rule 6) after the cuts of hard
  rule 6: seal what exists, mark the run `budget-stopped` in its run record and say what was not reached.
- Any step would need an account, a login, a payment, a paid service, a submission, or a site on the never list.
- An answer (finding, judging or discussion page of tonight's target) was seen before the seal: the run is spoiled;
  seal nothing, record it as spoiled, never grade it.
- The code cannot be cloned or built in under 30 minutes.
- Unrepaired `breach_check.py` lines after one repair round: seal, and the run record says "sealed with breaches".

## Live progress for the hub (every night from 9 Dec 2026; TSK: "live animated data")
At the start and end of every numbered step below, and inside the long ones every few minutes (after each reviewer,
each batch of files, each judge), send one status line:

    python3 hunt-engine/tools/hub_progress.py --run <run folder name> --target "<contest>" --platform <platform> \
        --stage <pick|prepare|hunt|chain|prove|harm|gate|seal|grade|learn|done|stopped> --message "<one short line>" \
        [--claims N --proven N --certain N --probable N --leads N --tokens N --files-done N --files-total N]

Stage per step: 3 = pick; prep = prepare; first pass = hunt; chain and outside dependencies = chain; proofs and fuzz
confirm = prove; 5a = harm; breach check and gate = gate; seal and 5b = seal; 2 and 6 = grade; 7 = learn. End the
night with `--stage done` (or `stopped` with the reason) and `--next-run <tomorrow 21:23 UTC as ISO>`.
In a LIVE run add `--mode live` to every line (the tool's default is practice): the hub's film shows a live run in the
real-bounty doors (Choose, Scope, Search, Prove, Check, Package, Reply, Learn) only when the line says so.
The line is a status, never a finding: counts, step names and file names only; no bug description, no function named
as vulnerable. The tool never fails the night: if the hub refuses or has no feed yet it prints that and exits 0.

## 0. Setup (a fresh session starts with nothing)
Check out `claude/hunt-engine-blind3`. Note the start commit: `START=$(git rev-parse HEAD)`. Then:

    python3 hunt-engine/tools/mode_check.py --since $START     # 0 practice, 10 live, 2 refused
    python3 hunt-engine/tools/rules_current.py                 # prints rules version + sha256 of every rule file
    python3 hunt-engine/tools/hub_lessons.py                   # every private lesson from sent reports -> autopilot/private-outcomes/
    python3 hunt-engine/tools/live_guard.py install-hooks      # every night, both modes: commits and pushes go through the guard

The hunt reads `autopilot/private-outcomes/lessons.md` alongside `hunt-library/lessons.jsonl`: each reviewer's
prompt names its path and the reviewer reads it; its text is never pasted into a prompt, a note or the run folder,
because those are sealed and pushed. The folder is git-ignored and **nothing from it is ever committed, pushed or
posted** (TSK, 9 Dec 2026: the repository is public; a lesson can describe a real programme's bug that is still
live). Every lesson in it is marked origin `live` (hard rule 12). It fails soft: "lessons not pulled" means hunt
without them and say so in the summary.
The pull also writes `autopilot/private-outcomes/live-terms.json` (git-ignored): the bounty slugs, programme names,
package keys and claim titles of every closed live package, taken from the hub's lessons. The guard reads it on every
commit and push, so a container that never held a live run still refuses those names. If the pull fails the guard
works as before on what the machine has and its line says the live term list is missing or stale; repeat that in the
summary. The pull also rebuilds the private live-learning files (`live_learning.py restore`).
On a practice night the guard (hard rule 12) refuses a staged or pushed change that holds a private folder, a name of
a live run, 12 words in a row of a private lesson, or a lesson line, rule proposal or queue entry without a public
origin. On a refusal: unstage it, never force it, name the class in the summary.

Hunting needs the tools: `hunt-engine/install/install-all.sh` (no Certora), `export PATH=$PATH:~/.foundry/bin`. Install
only after step 3 has picked a target (a night with no hunt needs only python and curl).

## 1. Pull the hub feed and fold (every night, no AI needed)

    python3 hunt-engine/tools/hub_pull.py              # ticks -> bounties/selected.json, bounty list -> bounties/hub-bounty-list.json, hack notes -> inbox
    python3 hunt-library/scripts/auto_learn.py         # judged contests up to the study line; later ones -> auto/exam-queue.json (not read)
    python3 hunt-library/scripts/library_fold.py       # validated fold: lessons (inbox/lessons/*.jsonl) and hack notes

`hub_pull.py` uses HUB_URL or COUNCIL_API_URL and COUNCIL_TOKEN; if it prints "not pulled" nothing changed: carry on,
but the bounty list keeps its old `pulled_at` and the summary says so. `library_fold.py` exit 1 means a batch was
rejected and moved to `inbox/lessons/rejected/`; the library was not touched; name the batch in the summary.
The fold takes public learning only (hard rule 12): every lesson line carries `origin` practice, shadow or hack-note.
A batch with a line that says `live`, says no origin, names a live run or repeats a private lesson is `REFUSED`: the
fold moves it out of the repository into the git-ignored `autopilot/private-live/quarantine/`, leaves the library
untouched and logs only a fingerprint. Say "1 batch refused by the origin rule" in the summary, nothing more; never
put it back, relabel it or reword it.
Commit and push what changed.
On a LIVE night run `hub_pull.py` only, and commit only `bounties/selected.json` and `bounties/hub-bounty-list.json`:
`auto_learn.py` and `library_fold.py` are not run and nothing under `hunt-library/` is staged (the guard refuses it,
hard rule 11). Nothing is lost: the hub keeps the hack notes for 90 days and the next practice night pulls and folds
them.

**1b. Outcomes of sent reports (every night, both modes; TSK, 9 Dec 2026).** TSK records in the hub what happened to
each package he sent (paid, duplicate, rejected) or kept back (not sent). Then:

    python3 hunt-engine/tools/hub_outcomes.py pull     # full outcomes -> autopilot/private-outcomes/<key>.json (git-ignored); ledger
    # for each new record: read its report, proof and reason, write its "lesson" field (what was sent, in general
    # terms; what the platform said; what check would have caught a rejection or duplicate, or what to repeat if paid)
    python3 hunt-engine/tools/hub_outcomes.py ack      # sends each lesson; the hub keeps it and wipes the report and proof

A record left without a lesson gets the plain one (outcome, reason, title, summary). Rejected and duplicate outcomes
are the lessons the next hunt reads at step 0 (`hub_lessons.py`); nothing from the private folder goes into
`hunt-library/` or any committed file. Every record is marked origin `live` by the tool, on a practice night as on a
live one, and so is everything written from it (hard rule 12). The one committed output is `autopilot/outcome-ledger.json`: counts by outcome
and bug class, money paid, and generic reason words; no programme name and no technical detail. The money is coarse on
purpose (11 Dec 2026): the total is rounded down to a whole $1,000 and moves at most once a calendar month, so git
history cannot show one payment's amount on the night it was recorded; exact figures are in the hub. A refused or failed
pull or acknowledgement is one line in the summary; a record not acknowledged tonight is sent again tomorrow.
If the outcome belongs to a live run and it suggests more than its own lesson (a second lesson, or a rule change),
write each to a text file outside the repository and hold it privately BEFORE `ack`:
`python3 hunt-engine/tools/live_learning.py add --package <package key> --kind lesson|rule-proposal --file <file>`.
`ack` then sends it to the hub with the lesson (live step L7), and ends each lesson with the programme's name and the
claim's title in a short block, which is how the next night's term file learns them. This holds on practice nights
too: such a lesson or proposal never goes to `hunt-library/`, the lessons inbox, `rule-proposals/`, the queue, the
weakness ledger or the summary, in any wording. On a practice night the tools refuse it (hard rule 12): the fold, the
rule-candidate tool and the guard do not take an item of origin `live`, and an outcome's programme, package key and
title are guard terms from the moment the record is on disk. The public trace of an outcome is the ledger's counts.

## 2. Grade sealed runs whose results are now public (shadow runs first)

    python3 hunt-engine/tools/due_grades.py --with-holdout-runs --apply

It checks existence only (Code4rena report page HEAD; Sherlock API report field non-empty, dropped unread). For each
`GRADE NOW`, in the order printed: open the answers, grade the sealed lists by root cause (never edit a sealed file;
`GRADE.json` beside the seal, or `practice/grades/<n>-<contest>.json`), then steps 7 and 8 for that run. A hold-out
folder is graded only when its HOLDOUT.json entry says GRADE NOW; then add `{"match": "<name>", "graded_on": "..."}`
to `hunt-library/holdout/graded.json` so the library may load it. `UNSCOREABLE` (no judging by grade due + 60 days):
`--apply` has marked the record and banned that platform+type for shadow picks; say so in the summary.
`CANNOT CHECK` (Cantina hold-outs): nothing to do; they are not gradeable from here.
If a candidate rule is registered and a graded run is unseen: `python3 hunt-engine/tools/rule_candidate.py decide <record>`.
**Only an unseen graded run decides** (shadow or hold-out, sealed before its judged results were public, contest not in
the candidate's `tuned_on`). A practice run's record gets `decide --dry` only, which prints `not-a-test`; its two arms
are kept as information and never adopt or fail the candidate.

## 3. Pick tonight's target (selection committed before anything is opened)

    python3 hunt-engine/tools/hack_source.py resolve-all   # 11 Dec 2026: find verified source for new hack notes
    python3 hunt-engine/tools/pick_target.py           # writes hunt-engine/autopilot/selections/<date>.json

`hack_source.py` (key: `ETHERSCAN_API_KEY`, never printed) reads each new hack note's exploit transaction, leaves out
the attacker's contracts and shared infrastructure, and writes the hacked contracts' verified source, as it was at
the block before the exploit, to `hunt-library/hack-sources/<name>/` plus one line in `inbox/hack-refs.jsonl`. Exit 6
means a note could not be read yet (rate limit): it is tried again next night. Commit both outputs with the selection.

Before a past contest is confirmed the picker reads ONE thing from its judged results: how many High and Medium
findings were judged (`apcommon.judged_hm_counts`: counts only; the text is dropped in that function). A contest with
none is skipped (TSK, 10 Dec 2026, "Yes", after Sequence and Covenant both had 0 H/M), and so is one whose counts
could not be read. **One night in five reads no counts at all** (`pick_target.unfiltered_night`, decided from the date
before anything is read; TSK, 10 Dec 2026, "Yes do both"), so a contest with nothing to find can come up and false
alarms stay measurable. Nothing about the counts or the filter goes into the selection file: the hunt must not learn
whether tonight's contest is known to have a bug. Nobody reads anything else from the results before the seal. The
picker also skips contests whose code repository cannot be cloned and prefers ones outside the library
(`hunt-library/scripts/contest_match.py`). Code4rena contests in judging ("Needs Judging", "Sponsor Review",
"Pre-sort") are probed like finished ones: ended after the model cutoff with no public results, they are unseen
candidates. If the selection's `c4_feed` says `LIVE FEED FAILED`, the Code4rena list came from an old saved copy:
say so in the summary.

PRACTICE (MODE.json `practice`): metadata only. Candidates are Code4rena and Sherlock contests; never private, never a
mitigation review, never an unsupported language (Solidity, and Rust on CosmWasm / Soroban / Solana), never a name on
the hold-out, excluded, reserved, spent or already-run lists, never a banned platform+type.
**Order of preference (10 Dec 2026: prefer contests the model cannot remember).** The model cutoff is the one the
engine already records, `MODEL_CUTOFF` in `tools/apcommon.py` (30 June 2026, the same as HOLDOUT.json `model_cutoff`).
1. **Unseen (a shadow run).** A contest still running (or ended in the last 7 days), or a contest that **ended after the
   cutoff and whose judged results are not public yet**, still inside the platform's usual judging time (120 days on
   Code4rena, 60 on Sherlock). Its platform+type must have published judging for at least 9 of its last 10 finished
   contests. The pick is sealed now and graded when the results come out: `grade_due` (end + 120 days on Code4rena,
   + 60 on Sherlock) and `unscoreable_after` (+ 60 days grace). Shadow runs are the only contests that can count on the
   scorecard. As before, a shadow night happens only when no shadow run was sealed in the last 7 days.
2. **Otherwise a past contest that ended after the cutoff** and whose judged results are public (gradeable at once;
   the model cannot remember it, but it does not count on the scorecard because the results existed before the seal).
3. **Otherwise an older practice contest** (ended on or before the cutoff), as before: ordered by memory risk (medium:
   judging very likely published after the cutoff; high: both before it, say so), then language fit, then the most
   recent, then pool.
A hack replay (below) still comes between 1 and 2. Every exclusion applies to every tier alike: the hub's bounty list,
hold-out, excluded (Althea Liquid Infrastructure, Ramses Exchange), reserved (usx), spent and already-run names, banned
platform+types; Cantina and Solodit are never sources.
The tool checks every candidate against `bounties/hub-bounty-list.json` (`tools/bounty_guard.py`: the hub's whole live
bounty list, read from its public page data by `hub_pull.py`, plus every tick). A match is skipped and recorded in
`skipped_bounty_match`, and the next candidate is taken: no night is lost and nothing waits for TSK (TSK, 9 Dec 2026).
The guard matches names. A product named differently from its programme (Fluid is Instadapp's) is caught only through
`bounties/also-known-as.json`: when the pick's README scope table names a parent company or protocol, check that name
against the list too, and if it is on it, add the line, commit, and pick again.
**Commit and push the selection file before cloning anything.** If `sub_scope_required` is true, or lines are unknown,
read only the contest README's scope table and fix the sub-scope (files, lines, why) in `<run>/SELECTION.json`,
committed before any code is opened.

LIVE (MODE.json `live` with TSK's word): see "Live mode" below.

**Hack replay night** (`night: hack_replay`; picked when no shadow run is due and a hack note qualifies: after the
model cutoff, GitHub link to the vulnerable code, a kind we hunt, not on the bounty list, not replayed before).
- Clone the pick's repository and check out **the last commit before `hack_date`** on its default branch; record the
  commit in `SELECTION.json` and commit that before opening any code. If no commit predates the hack, or the vulnerable
  contract is not in the repository at that commit, stop this pick (`stopped`, reason recorded) and take a past contest.
- **A pick with `source_dir` instead of `repo`** (verified source from `hack_source.py`): that folder is the clone; pass
  it to `practice_prep.sh` as `<clone>`. Before prep, the orchestrator (never a reviewer) checks the hack note's
  write-up against `hack-refs.jsonl`: if the contract the write-up names as exploited is not among the sourced
  contracts, stop this pick (`stopped: exploited contract not in the verified source`) and take a past contest. A
  replay of the wrong code is not a test. Reviewers get the folder only: no addresses, chain, date or note.
- Prep with `HACKS_BEFORE=<hack_date>` so the note and anything newer is out of `recent-hacks.md` and the lessons.
  Reviewers and judges get the code and the usual prompts only: nothing about a hack, the date, the loss or the note.
  Nobody in the run searches the web for the protocol.
- Hunt, prove, 5a, gate, seal exactly as any night. Then step 6 at once: a **fresh grader** (never a reviewer or judge
  of this run) is given the sealed claims and the hack note with its links, and answers for each list (CERTAIN,
  PROBABLE, LEADS, dropped) whether a claim has the same root cause as the exploit. The run record carries
  `hack_replay: {hack_date, protocol, found: yes|no, found_in: <list or null>, claim_id}`.
- Honest limits, to repeat in the summary: one hack is one yes or no, not a payout; the orchestrating session may have
  seen the note while folding the inbox, which is why only fresh reviewers hunt and it passes them nothing.

## 4. Hunt (no token cap: hard rule 6)
Run folder: `hunt-engine/runs/<date>-<platform>-<contest>/` (Solidity) or `hunt-engine/rust-track/runs/<contest>/`.
Copy the output of `rules_current.py --json` into `run.json` before any reviewer starts. Every reviewer and judge gets
the prompts named in RULES-CURRENT.json, nothing older.
- Prep: `tools/practice_prep.sh <clone> <name> <exclude-fragment>` (it also writes `lessons.md` and
  `recent-hacks.md`; for a shadow run set `HACKS_BEFORE=<today>`; for a past contest `HACKS_BEFORE=<its end date>`).
  `lessons.md` in the run folder holds the PUBLIC library's lessons only. The private lessons from real-bounty runs
  are handed over by the prep's last line, `tools/hub_lessons.py prep <run>` (run it by hand for a Rust run or a live
  run folder): it refreshes the private file and writes `<run>/ai-tasks/review/private-lessons.json`, which holds only
  where to read them, how many there are and a fingerprint. Tell every reviewer to open the path named there
  (`autopilot/private-outcomes/lessons.md`) and never to quote or restate it in a claim, note or file. Practice,
  shadow and live hunts all get them. Their text is never pasted into a prompt or copied into the run folder: a
  practice run folder is sealed and pushed, and the guard refuses a commit that repeats 12 words of them (hard rule 12).
- **Preflight (11 Dec 2026).** The prep runs `tools/preflight.py <clone> <run>` before any reviewer starts: it builds
  the contest, runs the contest's own tests (names and counts only go in `ai-tasks/review/preflight.json`) and makes
  `<run>/testbed`, a real copy without the contest's tests and with `isolate = false`. Foundry 1.10 runs each call in
  a test as its own transaction by default, which wipes temporary storage between calls (GTE's own test failed);
  contest-era Foundry ran a test as one transaction. A failed build, or every contest test failing, stops the prep.
  Tell every reviewer: write tests in `<run>/testbed/test` (keep master copies as before), run `forge test` there, no
  symlinked testbeds, no `FOUNDRY_ALLOW_PATHS` workarounds. Package replays run both ways; a proof whose result
  changes with isolate on must say why one transaction is realistic, or it is a LEAD.
- **Search plan: reviewers scale with the code (10 Dec 2026, after Panoptic; staffing, no rule file changes).** Before
  the first pass:

      python3 hunt-engine/tools/search_plan.py plan <run>/workspace <run>/stage1/scope.json <run>/coverage/search-plan.json

  It counts the in-scope code lines from the run's own scope file, splits them into subsystems, gives math and library
  code its own owner, and staffs the first pass so that no reviewer owns more than 2,000 code lines (the basis is in the
  tool's docstring) and every in-scope file is owned; exit 1 if a scope file is missing (fix the scope, never skip it).
  First-pass reviewers are lettered A, B, E, F, ... (C and D stay the chain pair's folders). Each reviewer gets the
  current first-pass prompt plus `search_plan.py brief <plan> <letter>` (its areas and line ranges) and writes
  `areas.json` in its folder. After the first pass, `search_plan.py check <plan> <run>/ai-tasks/review --write
  <run>/coverage/reassign.json`: every area not reported done (a "Not done (budget)" note included) goes to a FRESH
  reviewer with its brief, BEFORE the chain step; repeat until `check` exits 0 or three re-assign rounds have run.
- First pass (Opus), chain step by an independent Opus + Fable pair, outside-dependencies step, short fuzz confirm.
  Between the two chain reviewers, move the first one's files aside and delete `workspace/out*` and `workspace/cache*`.
- Every claim needs a proof that replays. The drop rule and the notes rule are the current ones (DROP-RULE.md v4).
- **Candidate arm** (every night while a candidate is registered in RULES-CURRENT.json, step 9; changed 9 Dec 2026
  from "shadow nights only" so no unseen run is ever missed): a gate, judge, drop or sorting change is applied to the
  same claims as a second sorting; a hunt-prompt change runs as a second reviewer arm with the same models and an equal
  share of the reviewer budget. **Verdict reuse (10 Dec 2026):** before an arm's judges start, run
  `python3 hunt-engine/tools/verdict_reuse.py decide <arm id> --current <current kit> --arm <arm kit> --current-prompts
  <prompts as sent> --arm-prompts <prompts as sent> --models <m> --arm-models <m>`. Only on `reuse` (the arm does not
  touch the judge step AND its judges would get byte-identical claims, proofs, prompts and models) copy the verdicts
  with `verdict_reuse.py copy` instead of judging again; `rejudge` (the registered RC-20261209-judge-reasons replaces
  the judge prompt, so it is always re-judged) and `own-rule` (gate candidates that already reuse the two verdicts by
  their own text) change nothing. **Both arms are judged blind:** fresh judges per arm, each given only its own arm's
  prompt, neither told that another arm exists or shown the other arm's verdicts, and no answer opened before both are
  sealed. **Both arms are sealed in the same commit** (`seal_predictions.py` once, both arms' lists inside it); the
  run record carries the current arm in `lists` and the candidate's in `candidate_arm` {candidate_id, lists}. On a
  past (practice) night the arms are graded and shown, but only an unseen graded run can decide (step 2).
- **Replicate arm: how much is luck (TSK, 11 Dec 2026: "do what needs to be done").** On the first past (practice)
  night of each week (Monday UTC or the first one after), run the current rules a second time as `replicate_arm`: fresh
  reviewers for every step, the same prompts as sent and the same models, sealed in the same commit, graded the same
  way. It runs after the candidate's arm and before the information arms (the 18:00 UTC cut takes the information arms
  first). The run record carries it in `replicate_arm` {lists, tokens}; `python3 hunt-engine/tools/night_stats.py
  noise` prints the gap. Until 3 replicate nights exist, say in every summary that a difference between two arms of
  one night may be luck; after that, name the largest gap seen. It never adopts or fails anything.
- **Information arm for queued candidates** (TSK, 9 Dec 2026, "Yes set them up"; starts on the night of 10 Dec):
  candidates waiting in `rule-proposals/QUEUE.json` cannot be tested until the single slot frees, and an unseen graded
  run is rare. So on a PRACTICE night (past contest), after the registered candidate's arm, run the queued candidates
  in `information_tonight` from `miss_breakdown.py steer` as extra arms: **at most two a night**, the ones with the
  fewest finished arms first, ties in `information_order` (TSK, 10 Dec 2026, "Yes do both": running every queued
  candidate never finished, so they rotate). Only candidates whose files are on this branch. If the night would still be running at 18:00 UTC
  the next day, stop after the arm in progress, and start the next practice night from the first one not reached.
  Add {id, run} to `information_done` for each arm that finished. Same blind and seal rules as the candidate arm; the run
  record carries them in `candidate_info`, a list of {candidate_id, lists, tokens, fingerprint}. **Fingerprint** (TSK,
  11 Dec 2026, "Yes"): before an arm starts, `python3 hunt-engine/tools/rule_candidate.py fingerprint <id>` and put
  its output in the arm's `fingerprint` (the registered candidate's arm too, in `candidate_arm`); run_record.py refuses
  an arm without one from 11 Dec 2026. It is information only: it never adopts, fails
  or registers anything, never touches RULES-CURRENT.json, and a contest used this way is added to that candidate's
  `tuned_on` (it has been seen, so it can never be its test). **Unseen nights (shadow and hack replay; TSK, 11 Dec
  2026, "Yes"): ONE information arm**, the first in `information_tonight`, after the current and registered arms and
  only if the search was not cut; sealed in the same commit, graded when the run is graded. Still information only:
  whether a sealed unseen arm whose fingerprint still matches (`rule_candidate.py fingerprint-check`) may count toward
  adopting its candidate is TSK's decision later, not made here. Skip it on hold-out and live nights. Count each
  arm's tokens separately in the run record. For RC-20261209-code-history, first run
  `tools/history_pack.py <clone> <scope commit> <run>/ai-tasks/review/history.md` on a clone that has history.
  Say in the summary which candidate ran and what each arm scored.
- **No stone left unturned: the coverage ledger** (TSK, 9 Dec 2026; every night from 10 Dec, every arm alike; no rule
  file changes). Before the first pass: `tools/coverage_ledger.py init <run>/workspace/<scope dir> <run>/coverage/stones.json`
  lists every externally callable function of the in-scope code. Every reviewer and the chain pair are given the list
  and write `<their folder>/coverage.json`: one mark per function they examined, {stone, verdict: claim | sound | out,
  why, by, claim_id?} ("sound" needs the reason in a sentence: what was checked). After the chain step:
  `coverage_ledger.py mark <stones.json> <every coverage.json>` then `status`. While `status` exits 1 (a function that
  can change state has no mark), run a **sweep round**: one fresh Fable reviewer (model named explicitly) given ONLY
  the unturned list, the scope and the money map, with the first-pass Rules and Output contract; it must end each
  function with a claim (with a test) or a written reason. At most 3 sweep rounds; what is still unturned after them
  is named in the summary and stays `unturned` (never marked to make the number look good). The run record gets
  `coverage` {stones, turned, unturned_value, sweep_rounds}. Sweep claims are ordinary claims: same proof, harm, gate.

## 5. Prove, check, gate, sort, seal

**4b. Nothing seen dies as a note (10 Dec 2026, after Panoptic H-03 / M-09 / M-02; enforces DROP-RULE.md v1-v4, no rule
file changes).** After the chain step and sweep rounds, before 5a:

    python3 hunt-engine/tools/breach_check.py <run>/hunt > <run>/hunt/breach-check.txt
    python3 hunt-engine/tools/carry_forward.py carry <run>/hunt --breach-log <run>/hunt/breach-check.txt

Every seen item with a test, every seen item with no recorded test attempt, every dropped suspicion with no test,
every did-not-replay that observed something wrong, every item with a proof sketch, every dismissing notes bullet and
every item a chain reviewer or the orchestrator flags (`<run>/hunt/flags*.json`) goes to `to-prove.json`. A fresh
prover (Opus, model named) writes or replays each test; record each result with `carry_forward.py record <hunt> <id>
replayed --test <file>::<name>` or `did-not-replay --observed "<what it showed>"`. Replayed items become ordinary
claims (`claims-carried.json`, judge's-call tier) and go through 5a, the breach check, both judges and the same list
rules as any claim: nothing is placed on a list by this step and no bar moves. `carry_forward.py status` must exit 0
before the gate starts. `drop-ledger.json` (every drop: item, who dropped it, reason, allowed or not, carried,
re-opened, outcome) is sealed with the run.

**4c. No reviewer takes a finding out as "known" (12 Dec 2026, TSK: "Yes add the script check").** Right after 4b, on
every hunt folder of the night (the main hunt and every arm):

    python3 hunt-engine/tools/known_issue_check.py <run>/hunt <run>/hunt-arm-* > <run>/hunt/known-issue-check.txt

It lists every dropped or seen item a reviewer set aside as a known issue, publicly disclosed, acknowledged or already
audited, and every notes bullet that does so (including "sound:" bullets), in `known-issue-reopen.json` per folder.
Each one goes to BOTH gate judges as a drop-rule item (`prompts/07-gate-judge-v4.md`, "Drop-rule items"); it stays out
of the lists only if both rule `drop-stands` with a same-root-cause quote, and if it has a passing test and either
judge rules otherwise it is gated as a claim. Nothing is placed on a list by this step. It enforces DROP-RULE v4 rule 1
(it was not enforced: `breach_check.py` reads only `seen*.json` and skips "sound:" notes, which is how GTE H-03 was
lost); no rule file changes, every arm alike, and `run.json` gets `"known_issue_check": true`.

**4d. Payment never decides validity (12 Dec 2026, TSK; `JUDGING-PRINCIPLES.md` P1).** After 4c, and again after the
gate judges have ruled (before the seal), on the run folder:

    python3 hunt-engine/tools/payment_validity_check.py <run> > <run>/payment-validity-check.txt

It finds every drop, notes line and judge ruling that a payment question decided: an eligibility, award, tool or bot
reason, or a known-issue call whose FULL README entry (the check finds the entry behind a quoted fragment itself) states
a time or payment condition (walkthrough, cutoff, submission window, submissions before/after, disclosed during the
contest, live-code, first reporter). Each hit (`payment-validity-reopen.json`) goes back to BOTH gate judges with one
instruction: decide validity only. If they rule it valid it goes where that verdict puts it, carrying the hit's
`payment_review_note` for TSK. Nothing is dropped by this step. No rule file changes, every arm alike; `run.json` gets
`"payment_validity_check": true`. On the five sealed practice runs it reopens GTE H-03 by both routes it was lost
(arm K's K-D02, reviewer B's notes line), plus X-D04, ruled known on the same entry, and nothing else. It catches wording
it knows, not every phrasing (Sentinel, 12 Dec 2026): it is a backstop, and the judges' v5.1 test is the rule. Reader v2
(default since 12 Dec 2026) also reads condition sentences by shape; `--reader 1` reproduces the 12 Dec evidence.

**Context note for every reviewer (11 Dec 2026).** Every reviewer the night starts (first pass, re-assigned areas,
sweep, chain, prove, harm, strengthening, every arm alike) gets `prompts/00-context.md` placed before its own prompt.
It changes no task, rule or list; it is part of the "prompts as sent" and identical in every arm. (GTE: the Opus chain
reviewer, stopped every night so far, and the stated-behaviour arm, whose stopped report named a missed High, ran
without it.) A reviewer stopped by a safety check is still not relaunched or reworded.

**5a. Assert the harm in numbers (every night from 9 Dec 2026; `prompts/05b-assert-harm.md`).** Before the breach
check, every surviving claim's test is extended to assert the amount lost, mis-accounted or locked (and, for a lock,
that no public way out works), then replayed. No claim is dropped here and no rule file changes; it applies to every
arm alike, and `run.json` gets `"assert_harm_step": true`. Count its tokens separately in the run record.
Run it in batches of at most 10 claims, each batch a fresh reviewer given the prompt's context paragraph (10 Dec 2026).
If a safety check stops a batch, do not relaunch or reword it and do not wait for TSK: mark that batch's unfinished
claims `harm: not shown (step blocked)`, leave those tests as they are, and go on with the next batch. `run.json`
gets `"assert_harm_step": true` if every batch finished, `"partial"` if some were blocked, `"blocked"` if all were;
say so in the summary (TSK's choice on 10 Dec 2026, Ekubo run). A partial or blocked run is not compared
like-for-like with runs where the step finished.

    python3 hunt-engine/tools/breach_check.py <run>/hunt     # repair every line, then record its output in the seal

**The judging-rules file** the gate judges get (`validity-gate/rules/<platform>-<contest>.md`) is copied, never
written from memory (11 Dec 2026, GTE: Code4rena's severity text was pasted "from memory", which dropped Code4rena's
own exception for known issues, and the High the README's known-issues entry invited was lost): the contest README's
awards, notes, known-issues section (every line, with its own exceptions), areas of concern, invariants and trusted
roles verbatim, then for Code4rena the whole of `validity-gate/rules/platform/code4rena.md` (refetch it with
`tools/judging_rules.py fetch-code4rena` if it is more than 30 days old). Before the first judge:

    python3 hunt-engine/tools/judging_rules.py check <rules file> --readme <clone>/README.md   # exit 1 = fix it first

Then the validity gate named in RULES-CURRENT.json (both judges, one strengthening round; the round is never skipped
for tokens, hard rule 6). Right after the judges' first rulings:

    python3 hunt-engine/tools/carry_forward.py after-gate <run>/hunt <lists or verdict files of every arm>

Any judge's `lead-breach` on a drop or note that is not already a gated claim sends that item back ONCE: prove it
(`record`), 5a, and gate it with fresh judges of the same arm, before the lists are final (exit 1 until done; a second
breach ruling leaves it a lead, written in the ledger). Then the three lists CERTAIN / PROBABLE / LEADS,
`python3 hunt-engine/tools/search_plan.py seal-check <run>/coverage/search-plan.json` (exit 1 = an in-scope area is
unowned or not done: the run may be sealed only if the daily summary STARTS with the NOT COVERED line it prints, and
step 10 runs `summary-check`), and the seal with `tools/seal_predictions.py`: commit and push at once, with everything AUTOPILOT v3
step 6 asked for (every reviewer's claims, seen lists, drops, leads, deps, tests, replay logs saved as
`<run>/hunt/replay*.log` (forge -vv output; GTE had none, so `live_package.py` could not find the proof; it now replays
once itself when none names the test), gate verdicts,
strengthening files, the three lists, run.json, scope, README copy, prompts as sent; no build output or vendored code).
A run whose claims and tests are not in the sealed commit does not count in any trend or study.

**5b. Report packages for CERTAIN claims (practice and live; wired 9 Dec 2026).** After the seal, for each CERTAIN
claim of the current-rules arm, and in PRACTICE mode also for at most the TOP 2 PROBABLE claims (10 Dec 2026: on
Panoptic 9 packages cost 256k tokens and 7 were for claims matching nothing; `python3 hunt-engine/tools/live_package.py
select <run>` prints the ids, ranked by first-ruling VALIDs, severity, harm asserted, id, and `prepare` refuses any
other PROBABLE claim; TSK, 9 Dec 2026: CERTAIN was empty
on K2 under rules v3 and v4, so a CERTAIN-only writer would never be exercised or graded; the package's `TIER.txt`
says which list the claim was on, and a PROBABLE package is graded but is never a "ready to send" item; in LIVE mode
only CERTAIN is packaged). If CERTAIN is empty, say so in the first lines of the daily summary:

    python3 hunt-engine/tools/live_package.py prepare <run> <claim id> [--lists <lists.json>]   # practice: <run>/packages/<id>/

then one writer agent (Opus, model passed explicitly) with the package's `WRITER.md` (the writer prompt
`prompts/08-write-report.md` with its hard rules: every statement backed by the claim's own test or a code quote; stop
with STOP.md if the test does not show the impact claimed; paste the real test output; rename internal test names;
say plainly when a mock stands in for a real dependency), scored on `REPORT-RUBRIC.md`, with the cover note for TSK.
Replays keep the test's own output (`forge test -vv`, `cargo test -- --nocapture`) so the writer can paste it.
Then `live_package.py check <package>` must exit 0. In practice mode the package is part of what is graded (the
rubric score, the gates and STOP vs report against the judged result) and **nothing is ever sent**: `SEND.json` says
"never (practice)". Commit the packages with the grade.

## 6. Grade now if the results are public
**Blindness check before the seal.** Run `python3 hunt-engine/tools/blind_check.py <run> --names <contest>,<slug>,<repo
name>` before `seal_predictions.py` (audit 10 Dec 2026: until now the hunt stayed away from the answers only because
it was told to). Exit 1 = something the run wrote points at the judged results, or a library row from this contest
reached the reviewers: remove it if it came from a file the hunt did not need, otherwise explain each line in the run
record's `blind_check` field; the summary says so. `practice_prep.sh` already stops if a library row from the contest
reached `similar-patterns.json`.

**Information arms first.** The information arms (step 4, `information_order`) must be run and sealed BEFORE the
judged results are opened: an arm run after the answers are open is spoiled and does not count (10 Dec 2026, Sequence
run: the arms were skipped for this reason). If time is short, run fewer arms, never after grading.
A past contest: after the seal is pushed, open its judged results (Code4rena report / Sherlock API report), grade by
root cause and payout (rust-track/tools/payout.py formula), write the grade file and a trend row. A shadow run: its
run record says `sealed-grade-due`; step 2 grades it on a later night.

**Cost per step (11 Dec 2026).** Every run record from 12 Dec 2026 carries `tokens_by_step` {pick, prep, first_pass,
sweep, chain, carry_forward, prove, harm, gate, strengthen, candidate_arm, replicate_arm, information_arms, grade,
report, learn} (run_record.py refuses a record without it), and the summary names the three costliest steps.
`night_stats.py cost` averages them; after 7 nights the summary proposes the one cut that costs the most and found the
least (a proposal for TSK, never applied by the worker).

**Seal with `tools/seal_practice.py`** (11 Dec 2026): it copies the night's working files, fingerprints every arm's
candidate, runs the blindness and judging-rules checks, refuses a seal with no replay log, numbers the folder and writes
SEAL.json; commit and push straight after. (`seal_predictions.py` stays for hold-out and live runs.)

**A fresh grader grades (TSK, 11 Dec 2026: "do what needs to be done").** The session that ran the hunt has argued for
its claims all night, so it does not match them to the judged bugs itself. One fresh Opus agent (model passed
explicitly) gets ONLY: the sealed lists of every arm, each listed claim's text and test name, the contest's judged
High/Medium findings (title, root cause, affected code, finder count) and the payout formula. It returns, per judged
bug, the claim ids that share its root cause (full or partial, with one line of reason), and per listed claim: matched
(which bug) or false alarm. The orchestrator writes the grade file from that answer unchanged and may add notes, never
change a match; a disagreement goes in `grader_disputes` for TSK. Also report **precision counting each root cause
once** (`precision_by_root_cause`): claims that share one root cause count once, matched or not, so two write-ups of
one false alarm count as one false alarm. It is reported beside the existing precision; the adoption condition in
rule_candidate.py is unchanged.

**6a. Where each bug was lost (every graded run, from 10 Dec 2026).** Write `<run>/grade/misses.json`: one row per
judged High/Medium in the hunted scope with the FIRST step that lost it (`stone_unturned`, `examined_not_suspected`,
`suspected_dropped`, `claimed_not_proven`, `proven_judged_out`, `caught`), read from the coverage ledger, the drop and
notes files, the proofs and the lists, not from memory; plus one row per wrong claim in CERTAIN or PROBABLE
(`false_in_list`). Then `python3 hunt-engine/tools/miss_breakdown.py add <record.json> <misses.json>` BEFORE
`run_record.py add`. It refuses a file that does not account for every judged bug, writes `miss_breakdown` into the
record and rebuilds `autopilot/weakness-ledger.json`.
**Finding-loss ledger (12 Dec 2026, TSK).** A row lost at `suspected_dropped` or `proven_judged_out` also carries
`decision` (what was decided), `decision_kind` (`tools/loss_ledger.py` KINDS: known_issue, severity, not_reproduced,
trusted_role, out_of_scope, eligibility, duplicate, intended_design, list_rule, wrong_angle, other), `decided_by`
(reviewer-<arm>, judge-opus, judge-fable, list-rule, orchestrator), `reasoning` (the reason given at the time, quoted from
the drop, notes or verdict file) and `would_have_kept` (the rule or evidence that would have kept it); `add` refuses the
row without them. For `examined_not_suspected` rows write `reasoning` too when a reviewer note says why it looked sound.
Then `python3 hunt-engine/tools/loss_ledger.py build` and `python3 hunt-engine/tools/scoreboards.py build`. The three
scoreboards (historical, unseen, live readiness) are reported separately; never add them up or quote a blended number,
and never claim an improvement from the historical board.

## 7. Autopsy and lessons (after every grade, no human needed)
For each judged bug we missed, lost to a drop, or put in the wrong list, and each false claim in CERTAIN/PROBABLE,
write one line to `hunt-library/inbox/lessons/<date>-<contest>.jsonl`:
`{id: "L-<contest>-<finding>", origin: practice | shadow | hack-note, kind: miss | lost-to-drop | false-claim |
hack-shape, contest, platform, contest_end, finding_id, severity, title, what_went_wrong, fact_lacked, check, source:
<grade file path>, run_id}`. `origin` says where the lesson comes from (a past contest, a sealed shadow or hold-out
run, a public hack); a line without it is refused. This step is for public contests and hacks only: nothing a live
run, a private lesson or an outcome taught is written here, in any wording (hard rule 12; that goes to L7). Then run
`library_fold.py` (step 1's command). It validates schema, duplicates, the study line and hold-out names and folds the
batch into `hunt-library/lessons.jsonl`, or rejects the whole batch and leaves the library untouched; either way it
logs to `hunt-library/auto/fold-log.jsonl`. Lessons are what reviewers read; they are not rules.

## 8. Run record for the hub (every run, including a skipped or spoiled one that reached step 3)
Write `hunt-engine/runs-index/records/<run_id>.json` in the stable shape `hunt-run-record/1` (see
`tools/run_record.py`): target (platform, contest, repo, scope commit, sub-scope, language; for a shadow run also
`slug`, `type` and Sherlock `platform_id`), mode, kind (past / shadow / holdout / live), memory risk, dates (hunt
start, sealed, results public, graded, grade due, unscoreable after), lines, the lists with counts and matched,
claims, judged H/M, matched, Highs judged/found, payout estimate (CERTAIN+PROBABLE, all lists, pool), grade state
(graded / sealed-grade-due / unscoreable), lessons, rules version, tokens, minutes, sources. Then

    python3 hunt-engine/tools/run_record.py add <record.json>     # refuses a record that breaks the shape or the scorecard rule

which rebuilds `runs-index/index.json` and `autopilot/scorecard.json`.

**Results for the hub's Results tab (TSK, 9 Dec 2026).** After `run_record.py add`, post the run:
`python3 hunt-engine/tools/hub_results.py hunt-engine/runs-index/records/<run_id>.json [--claims <file>] [--harm-stated N]`,
once after the seal and again after the grade (same run; the hub replaces the whole row, so pass the same
`--claims` and `--harm-stated` both times). Also re-post any older sealed run
graded tonight (step 2). `--claims` is for PRACTICE runs only: a list of {id, title, list, proof_replays, harm_text,
matched, payout_usd, note} written to `<run>/hub-claims.json`; a live run sends none (the tool drops them: unsubmitted
bugs stay in the hunt report). `--harm-stated` is the number of claims whose test asserts the harm in numbers (step 5a).
Information arms go in the record as `candidate_info`: a list of {candidate_id, lists, tokens}. The tool never stops a
night: a refused or failed post is one line in the summary.

## 9. Rule changes: proposed by a run, adopted only by measurement (TSK, 9 Dec 2026)
A run may propose ONE rule change: `hunt-engine/rule-proposals/<id>/` with the new version file(s) (never an edit of a
current rule file) and `PROPOSAL.json` {id, origin (practice | shadow | hack-note), weakness (with the graded run it
came from), from_run, tuned_on (every contest the change was written from), replaces (RULES-CURRENT keys), condition}.
Register it:
`python3 hunt-engine/tools/rule_candidate.py register <PROPOSAL.json>` (refused while another candidate is registered).
A proposal comes from public contests and public hacks only: `register` and `queue` refuse one that says origin
`live`, says no origin, names a live run or repeats a private lesson (hard rule 12). A change suggested by a live run
or an outcome is held with `live_learning.py` (L7) and never written here.
**Condition, fixed 9 Dec 2026 before any test:** on the next graded unseen run (shadow or hold-out) whose contest is
not in `tuned_on`, with both arms sealed together, the candidate is adopted iff its matched payout in CERTAIN +
PROBABLE is higher than the current rules' AND its precision in CERTAIN + PROBABLE is not lower. Otherwise it fails,
is recorded in `RESULT.json` and kept, and the slot is freed. No judged H/M in scope = no contest; it waits.
Adoption is the one edit the worker makes to RULES-CURRENT.json, done by `rule_candidate.py decide`.

**9a. The loop steers itself (TSK, 9 Dec 2026: "the system must be self improving").** After every grade run
`python3 hunt-engine/tools/miss_breakdown.py steer`. It names the step that has lost the most payout (unseen runs if
any carry a breakdown, practice runs otherwise) and then:
- **Order.** The information arms (step 4) run in the `information_order` it prints: first the candidates TSK put in
  front (`information_first` in QUEUE.json; TSK, 10 Dec 2026: the three search methods from the Panoptic autopsy), then
  the candidates aimed at that step, then the rest. When the slot frees, register the first waiting candidate in
  `register_order` (aimed at that step first, then first come first served) that needs no word from TSK:
  `information_first` never changes which candidate is registered.
- **Gap.** If it prints `propose: ...`, no candidate aims at the biggest loss: tonight's ONE rule proposal must target
  that step (`targets_stage` in PROPOSAL.json), written from the rows in `misses.json`, and is appended to QUEUE.json
  with `python3 hunt-engine/tools/rule_candidate.py queue <PROPOSAL.json>` (never by hand: the tool applies hard rule 12).
  A proposal that targets a step the ledger shows losing nothing is not written.
- **Every proposal names its step** (`targets_stage`) and, after its arm has run on 3 graded nights, the summary says
  whether that step's loss moved in its arm. A candidate whose arm is worse than the current arm on 3 graded nights in
  a row (lower matched payout in CERTAIN+PROBABLE, or equal payout and lower precision) is moved to the END of the
  queue with that record in its PROPOSAL folder (`INFO-RESULT.json`); it is not deleted and not failed: only an unseen
  graded run fails or adopts a candidate.
- **Lessons are tested too.** The no-hints arm measures whether the library helps the first pass. A lesson is cited by
  a reviewer when used (`lesson_ids` on the claim); once a month list the lessons never cited in 20 runs in the
  summary as candidates for removal. The worker removes none: TSK decides.
The summary's last line before the scorecard is always: the biggest loss step, what is being tested against it, and
whether the last three graded nights moved it.

**9b. Judge exam: a nightly test of the judge step alone (from 10 Dec 2026; `hunt-engine/judge-exam/`, README and
PREREG there).** While a registered or queued candidate replaces `gate_judge_prompt`, run one slice a night after the
hunt, current prompt against that candidate:
`run_exam.py prepare --judge-prompt current|candidate --label ... --split test --sample 40 --seed <YYYYMMDD> --skip-done
hunt-engine/judge-exam/runs --out hunt-engine/judge-exam/runs/<date>/<label>`, then for every prompt file one Opus and
one Fable agent (models named explicitly, a fresh agent per arm, NO tools and NO files, so the key is out of reach),
replies saved as received to `answers/opus|fable/<id>.json`, then `run_exam.py score` per arm and `run_exam.py compare`.
Never open `key.jsonl`; never use the `test` split to write or change a prompt (`dev` is for that). The exam's result is
EVIDENCE for the queue only (PREREG.md): PASS moves that candidate to the front of the waiting order, WORSE to the
back; it never adopts or fails a rule. What it is not: items are a title and 400 characters, without the test and code
our judges normally see, from public contests the models may remember, and rejected items exist only for Sherlock
2022-23. Say the running result in one summary line, with "information only" until the test split is covered.
`build_exam.py --check` reports `split.json` as differing once new proposals exist: that is the recorded name list
only (checked 9 Dec 2026: the dev and test sets are unchanged); the frozen files are never rebuilt.

## 10. Daily summary for TSK (at most 10 plain-English lines), then commit and push
If `search_plan.py seal-check` printed a NOT COVERED line, the summary STARTS with it, and
`python3 hunt-engine/tools/search_plan.py summary-check <plan> <summary file>` must exit 0 before the commit.
Mode; what the pull brought (ticks, hack notes, library loads); what was graded and the score; tonight's pick and why
(or "no hunt: <stop reason>"); the lists with counts; report packages (CERTAIN claims: written / stopped, rubric
score; practice: never sent; live: posted to the hub or not); outcomes of sent reports (counts only, from the
ledger); lessons folded or rejected; candidate rule status; scorecard line; tokens and minutes; anything TSK must decide.

## Live mode (built 9 Dec 2026; OFF until MODE.json carries TSK's dated word)
- L0. The hooks are installed at step 0 every night (`python3 hunt-engine/tools/live_guard.py install-hooks`:
  pre-commit, commit-msg and pre-push then call the guard). Every commit and push of the night (steps 1, 1b, L3, L6, 10) goes only after

      python3 hunt-engine/tools/live_guard.py check [--run <live run>]         # before each commit
      python3 hunt-engine/tools/live_guard.py check --push [--run <live run>]  # before each push

  It reads MODE.json and the run's own RUN-MODE.json itself and refuses (exit 2, one line naming the class of path) if
  they disagree or cannot be read, or if a live run folder, a package, a private seal, claims, lists, tests, reports,
  private outcomes, a new practice seal folder, a non-redacted live record, a detailed daily summary, or any line or
  commit message carrying a term of the live run (programme, slug, claim title, test name) is staged or about to be
  pushed. A programme or slug shorter than five characters is matched as a whole word, not skipped.
  On a refusal: unstage it, never force it; say the class in the summary.
  **The live allow-list (hard rule 11; 11 Dec 2026).** On a live night the guard lets exactly these paths through, each
  only in its fixed shape, and refuses every other path in the repository ("path outside the live allow-list"),
  whether added, changed or deleted, staged or in a commit to push:
  `live-seals/<run id>.json` (the fingerprint); `runs-index/records/<run id>.json` (the redacted live record, with a
  rules version RULES-CURRENT.json knows); `runs-index/index.json` (old rows unchanged, plus redacted live rows);
  `autopilot/scorecard.json` (unchanged but for the fixed line for a live run); `autopilot/outcome-ledger.json` (counts);
  `bounties/reports/daily/<date>.md` (the fixed live shape); `bounties/selected.json` and
  `bounties/hub-bounty-list.json` (as `hub_pull.py` writes them).
  **So a live night does not run, and commits nothing from:** `auto_learn.py` and `library_fold.py` (step 1), grading of
  due practice or shadow runs (step 2 is skipped whole, `--apply` included; the daily line says `grade: skipped`),
  the autopsy lessons of step 7, `miss_breakdown.py`, rule proposals and the queue (steps 9, 9a),
  the judge exam (9b), `also-known-as.json`, PROGRESS.md, or any edit of a tool, prompt or this file. All of it waits
  for the next practice night; a due grade is not lost by waiting. If TSK wants grading to continue while live mode is
  on for long, that needs his word and a separate practice worker; the guard will not let a live night do it.
- L1. `hub_pull.py` must have pulled `bounties/selected.json` within the last day; otherwise hunt nothing live.
- L2. `pick_target.py` takes the ticked bounty with the highest priority; a bond is hunted only with
  `bond_acknowledged`. Every step of `LIVE-READINESS.md` applies before a claim is shown to TSK. The pick is printed,
  never written or committed. Then `python3 hunt-engine/tools/live_guard.py start --slug <tick key> --programme "<name>"`
  makes the run folder `hunt-engine/live-runs/live-YYYYMMDD-xxxxxxxx/` (git-ignored; RUN-MODE.json inside records the
  mode and the target privately) and prints it. That folder name is the run's only name everywhere: `--run` of
  hub_progress, hub_submissions and hub_results, the run record's `run_id`, the seal.
- L3. Hunt, prove, breach check, gate and sort exactly as steps 4-5, inside the live run folder; nothing is ever sent
  to a live network. **The seal is different:** the practice form of `seal_predictions.py` refuses in live mode, and

      python3 hunt-engine/tools/seal_predictions.py live <live run> --commit

  copies the run (claims, lists, tests, logs, verdicts; no build output or cloned code) into the git-ignored
  `bounties/packages/_seals/<run id>/contents/`, draws a fresh 32-byte secret, and computes HMAC-SHA256 over the
  canonical list of those files (sorted paths with sizes and sha256; `tools/live_seal.py` defines it byte for byte).
  The secret and the file list stay in `_seals/<run id>/SEAL-PRIVATE.json`; the repository gets only
  `live-seals/<run id>.json` (run id, UTC time, fingerprint), committed by the tool after the guard as
  `Live seal <run id>: fingerprint record only`. Push it at once (after `check --push`): the push time is the public
  timestamp. To prove the time later: `seal_predictions.py verify-live <public record> <SEAL-PRIVATE.json> <contents>`
  exits 0 only if the fingerprint matches.
- L4. For each CERTAIN claim: `python3 hunt-engine/tools/live_package.py prepare <run> <claim id> <bounty slug>` (the
  slug is the tick's `key` in `bounties/selected.json`), the writer agent and `check`, exactly as step 5b, written to
  `bounties/packages/<slug>/<claim id>/` (git-ignored: a live package is an unfixed bug and is never committed). The run
  then ends by posting each checked package to the hub instead of committing packages with the grade:

      python3 hunt-engine/tools/hub_submissions.py hunt-engine/bounties/packages/<slug>/<claim id> --run <live run id> \
          --platform <platform> [--bug-class <short key>] [--summary "<one line>"] [--at-risk <USD>]

  It refuses unless MODE.json is live and the package passed `check` with a REPORT.md (a STOP.md package is never
  posted); it never prints the report. It appends the run's private seal (secret and file list) to the proof text, so
  the proof of time travels with the package to the private hub. `--run` is the same run folder name the progress lines use, so the hub can show
  that run's package counts and outcome (never their text) in the film. The hub keeps the package private under
  Bounties > Submissions for TSK; a re-post replaces it only while it is still "ready to send". The worker never
  submits to any platform.
  **HOOK(winning-reports), wired 9 Dec 2026:** the writer prompt landed and was renumbered `prompts/08-write-report.md`
  (07 is the gate judge); templates in `templates/reports/`, rubric `REPORT-RUBRIC.md`. PROBABLE claims and LEADS are
  listed for TSK in the summary, never packaged as reports.
  When the run is sealed (`--run` names it) the tool also appends what the run has learned so far (L7) as a second
  block after the seal. Write the run's lessons BEFORE posting its packages.
  **Platform layouts (TSK, 10 Dec 2026):** TSK pastes each live report box by box into the platform's own form, by
  hand. `prepare` lays the report out for the programme's platform (`immunefi.md` and `hackenproof.md` for Immunefi and
  HackenProof programmes, `bounty-generic.md` for any other; every template marks each form box with a
  `<!-- box: Name -->` line, which the writer keeps and the hub turns into one Copy button per box) and writes
  `LAYOUT.json` and `PROGRAMME.json`. `check` also fails a live report missing a box, a severity the programme does
  not accept and, on Immunefi, an impact not on the programme's in-scope list, when the programme data carries those
  lists; when it does not, it prints `WARNING impact list not available: TSK to confirm by eye` (or the severity
  twin), writes it to `CHECK-WARNINGS.txt` and the warning travels to the hub with the proof text. It never refuses for
  a missing list.
- L5. TSK sends (or not) and records each outcome in the hub (sent, more information asked, paid, duplicate,
  rejected, not sending). Step 1b brings closed outcomes back every night as the live run's grade and as lessons.
  Live runs never go on the blind scorecard.
- L6. Record, results, progress and summary of a live run (each detail-free wherever git can see it):
  - Run record: write the full record to `<live run>/record.json` (mode `live`, kind `live`, `run_id` the opaque id),
    then `run_record.py add <live run>/record.json`. It keeps the full record in the git-ignored
    `autopilot/private-live/records/` and writes to `runs-index/records/` only the redacted shape (run id, mode, kind,
    seal time, grade state, rules version). `hub_results.py hunt-engine/runs-index/records/<run id>.json` posts the
    row (mode live, kind live, no claims) from the private copy; `--claims` is never passed on a live run.
  - Progress: every `hub_progress.py` line carries `--mode live` and `--run <run id>` (the hub is private).
  - Daily summary (step 10 on a live night): written only by
    `python3 hunt-engine/tools/live_guard.py daily <date> --step <name>=<status> ... --packages <written>,<stopped>,<posted> [--outcomes N] [--tokens N] [--minutes N]`:
    step names and counts only; no programme, claim, file name, list count or amount. Everything else TSK needs is
    in the hub. Add `--held L,P` with the output of `python3 hunt-engine/tools/live_learning.py count --since <date>`:
    the line "Held privately (hub only): L lessons, P rule proposals." is all the repository ever says about them.
- L7. **Learn, privately (replaces steps 7 and 9 for a live run; hard rule 11).** Whatever the live run teaches (what
  was missed and found late, a check that would have saved time, a claim the gate threw out and why, and later what
  the platform said) is written to a text file OUTSIDE the repository and then held with

      python3 hunt-engine/tools/live_learning.py add <run id> --kind lesson --file <file> [--package <package key>]
      python3 hunt-engine/tools/live_learning.py add <run id> --kind rule-proposal --file <file>

  into `autopilot/private-live/lessons/<run id>.json` (git-ignored; the guard refuses it in both modes even when
  force-added). Nothing is written to `hunt-library/inbox/lessons/`, `hunt-library/`, `rule-proposals/`, QUEUE.json or
  any other tracked file, in any wording, on this night or any later one, live or practice (hard rule 12: every item
  held here is marked origin `live`, and the fold, the rule-candidate tool and the guard refuse that origin in both
  modes). A rule proposal held this way is NOT registered, queued or run as an arm:
  TSK reads it in the hub and decides whether a general, public version should exist; the worker never writes one.
  How it reaches the hub, with no change to the hub: (1) `hub_submissions.py` puts the run's learning in each
  package's proof text as a delimited block; (2) when TSK closes a package, `hub_outcomes.py ack` sends the block
  again inside the lesson text, with anything added since (the hub wipes the proof text at that moment and keeps the
  lesson); (3) `hub_lessons.py` brings every lesson back at step 0 and rebuilds the private files and the guard's
  term file; reviewers of every later hunt, practice or live, read them from `autopilot/private-outcomes/lessons.md`
  at run time (step 4: `hub_lessons.py prep <run>`). That is the whole of how a live lesson is used: read privately,
  never written anywhere public.
  **What does not reach the hub** (it needs a hub change TSK has not asked for): learning from a live run that posted
  no package, and learning added after a package was posted when TSK has already marked it sent and has not closed it
  yet (it goes with the acknowledgement only if this container still exists then). Say in the summary's step line
  `learn: done`; the count line carries the numbers.
