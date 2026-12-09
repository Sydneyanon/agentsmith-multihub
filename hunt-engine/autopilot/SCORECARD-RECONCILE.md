# "1 of 15" vs "0 runs count": what each number counts (9 Dec 2026)

A proposal for TSK. Neither number is changed here. Traced from committed files only.

## What "1 of 15" counted
**Judged bugs, not runs:** 1 judged High/Medium found out of 15 judged High/Medium in the code we ran, summed over three
"blind" runs on 8 Dec 2026 by the old tools-first engine (fuzzers and detectors on an AI-written harness). The table is
in `reports/BLIND-olas-2026-12-08.md` ("Cumulative scorecard (blind only; rechecks never count)"):

| Run (8 Dec 2026) | Judged H/M in what we ran | Found | Source |
|---|---|---|---|
| Brix blind #2 (Code4rena 2025-11-brix-money) | 3 | 0 | `reports/BLIND-brix-money-2026-12-08.md` |
| Megapot blind #3 (Code4rena 2025-11-megapot) | 11 | 1 (M-01, partial) | `reports/BLIND-megapot-2026-12-08.md` |
| Olas blind #4, pass 1 (Code4rena, governance repo only) | 1 | 0 | `reports/BLIND-olas-2026-12-08.md` |
| **Total** | **15** | **1** | "The blind total stays at 1 of 15" (same file; `PROGRESS.md`, `LIVE-READINESS.md`) |

Left out by TSK's own scoring decisions: Ramses A/B (2/2; "blind-ish", the author had seen a summary), the Brix recheck,
and Olas passes 2 and 3 (1/1 each; rechecks after the lessons). "Blind" then meant a procedure
(`HANDOFF-CLAUDE-2026-12-08.md` section 12): **the findings were not read before every tool finished**. All three
contests ended before the model's training cutoff (end of June 2026: Brix and Megapot in late 2025, Olas Jan-Feb
2026) and their judged reports were already public when we ran them.

## What the new rule counts
**Runs, not bugs:** `tools/run_record.py` (TSK, 9 Dec 2026, "only truly unseen graded runs count; practice never
counts") counts a run only if it is a shadow or hold-out run, graded, and **sealed before its judged results existed**.
It is 0 because no such run has been graded yet: the five records in `runs-index/records/` are Megapot blind #3 (kind
`blind`) and four practice runs (Cap, MANTRA, Monetrix, K2), all on contests whose results were public before the run.
Brix #2 and Olas #4 have no run record; they would not count either, for the same reason.

## Are they measuring different things? Is either wrong?
- **Different things.** "1 of 15" is a recall figure (bugs found / judged bugs) for one old engine on three already-judged
  contests, kept blind by procedure (nobody opened the answers early). The new scorecard counts runs that are unseen
  by construction (the answers did not exist when we sealed), which also rules out the model remembering them.
- **Neither is arithmetically wrong.** But "1 of 15" is wrong *as a label for today's engine*: it measured the tools-first
  engine that the AI-review pipeline (v3/v4 rules) replaced, and under today's rule its runs are practice (the contests
  were judged, and could be in training data, before we ran). Calling it "the blind score" since 9 Dec overstates what
  it shows. The new scorecard's 0 is correct and says only that the unseen test has not happened yet; it is not a 0%
  find rate.
- Small mismatch to note: `autopilot/scorecard.json`'s `history_note` says the 1-of-15 runs "had public results before
  they ran and are not on this scorecard": true, but only one of the three (Megapot) has a record in the runs index.

## Proposed single sentence for TSK from now on
"Unseen scorecard: 0 runs so far, because no run has yet been sealed before its contest's results came out; the old
'1 of 15' was 1 judged bug out of 15 on three already-judged contests run by the earlier tools engine on 8 Dec, and it is
kept as history, not as today's score."

(Once a shadow run is graded the sentence becomes: "Unseen scorecard: N runs, X of Y judged High/Medium found, $Z
matched in CERTAIN+PROBABLE", taken from `autopilot/scorecard.json` as written by the tool.)
