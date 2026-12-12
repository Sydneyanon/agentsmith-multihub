# Rescue pilot R1: calibration and independent review of the reading method (CALIBRATION-1)

Date: 12 Dec 2026. Authority: TSK's conditional approval after DIAGNOSIS-1. Calibration cap was 300K billed
tokens and US$12. The review cap was 120K tokens, about US$2–4. Total ceiling: US$16.

No grading was done. The answer key was not accessed and no agent transcript was read. Nothing was run on an unseen case. No production changes were made. DIAGNOSIS-1 and MAP-PREAMBLE.txt are unchanged; corrections are in this file and in
MAP-PREAMBLE-v2.txt.

## 1. Contest change

Venus Prime was replaced by Renzo (2024-04, LW-1 dev case P08). TSK chose this.

The reason is that DIAGNOSIS-1 got the Venus size wrong. The 824 KB it quoted was the whole repository; the in-scope code is about 74.5 KB, too small to test context pressure.

The Renzo scope is 40 files, about 219 KB. The caps are the same.

## 2. Calibration run (Opus, runner v2, approach A + B)

The setup matches the pilot's base runs. It used the same wrapper (WRAPPER-R1, letter A), stage0/stage1 and AI tasks, plus the code map and MAP-PREAMBLE (v1). Limits: `--cap-new 300000 --budget-usd 12 --compact-window 160000 --peak-backstop 220000`.

| Measure | Value |
|---|---|
| Outcome | finished normally (success, exit 0), no cap hit |
| Peak context | 120,567 tokens |
| Compactions | 1 |
| New tokens (billed basis) | 176,097 of 300,000 |
| Processed tokens (incl. cache reads) | 2,840,730 |
| Requests / tool calls | 38 / 40 |
| Cost (CLI, authoritative) | US$2.60 |
| Cost (our usage estimate) | US$2.04 (about 22% low; the CLI figure is the one that counts) |
| Wall time | 459 s |
| Output | 9 claims, 10 forge tests passing (not graded, content not inspected) |

Its tool use (paths and line ranges only, in `diagnosis/calibration/tool-calls.md`):

- It read OVERVIEW once and then read code in 14 wide `sed` line ranges, up to 460 lines each.
- It never read a whole file.
- It never opened a per-contract map page and never searched the XREF.

So the agent used the map as a table of contents, not as a cross-reference. MAP-PREAMBLE-v2 (section 5) tells it to read the contract page and grep XREF.

Compared with R1: every R1 run was killed at peak context by runner v1. Here, compaction plus the new-token cap let a full run finish for about US$2.60.

## 3. Independent review (Fable, runner v2)

The prompt is `diagnosis/REVIEW-PROMPT.txt`. It includes TSK's six safeguard areas:

- internal and indirect calls;
- inherited storage;
- struct fields;
- cross-contract state;
- key-value storage;
- external calls.

The bundle held only dev cases: P01, P07, P11 and Renzo. The reviewer was told not to hunt for new bugs.

The review hit its 120K new-token cap. It stopped at 121,577 tokens after 125 s, 13 requests and 15 tool calls, with no compaction. The estimate is US$1.76, so with the 22% gap about US$2.2.

The review is therefore PARTIAL. It answered Q1 and Q2 and part of Q3. It did not verify the caps (Q5), finish the false-alarm analysis (Q4), sample at least 15 functions, or give a final verdict.

Its preliminary verdict was **ACCEPT WITH CHANGES** (`diagnosis/review1/verdict.json`). It found six real gaps in the map, all now fixed:

| # | Gap found | Fix in `tools/codemap.py` |
|---|---|---|
| 1 | Virtual overrides were not dispatched (P01 `VoteEscrow._transferFrom` showed no callers) | Overrides are added as edges and callers are marked `(virtual)` |
| 2 | `this.f()` self-calls were not followed | Self-calls are added as edges and marked `(this.)` |
| 3 | A memory-copy edit looked like a storage write (P01 `_writeCheckpoint`, the known bug) | New `MEMCOPY-EDIT(not stored unless written back)` flag. View/pure functions are skipped |
| 4 | Writes through storage-pointer parameters were missing (`removeElement`, `removeDelegation`) | New `W-via-storage-param` |
| 5 | The assembly builtin `mload` was listed as a call | Builtins are dropped |
| 6 | External calls and ETH sends were not carried through internal calls | Propagated; shown as `ext*` and `sends-ETH*` |

Also added before the review:

- key-value storage keys (`keys:` and an XREF section);
- a fix for state-variable registration order;
- the Slither 0.11 internal-call unwrap.

## 4. Regression after the fixes (free, local)

- **T3, LW-1 dev positives:** every mappable case keeps its bug function, line range and field link. P01 now shows 11 accessors. P03 still crashes Slither, as it did in LW-1.
- **T12 coverage:** every function in the source appears in the map, except interface stubs: bitvault 9 and Renzo 1. There are no bad line ranges. Virtual edges found: sukukfi 8, bitvault 27, hybra 4, Renzo 6. Unseen-case flags were counted only, not read.
- **MEMCOPY-EDIT on dev cases, after skipping view/pure:**
  - P01: 1, the known bug `_writeCheckpoint`;
  - P02: 1;
  - P07: 2, both in a test simulator;
  - P11: 1;
  - Renzo: 0;
  - all others: 0.
  
  Before the view/pure filter, P01 had 3 and Renzo had 1; those were view-function noise.

## 5. MAP-PREAMBLE-v2 (new file; v1 unchanged)

It adds:

- read the contract page before the code;
- `*` means "through a call", including virtual overrides;
- grep XREF whenever you suspect something.

It also adds a section, "WHAT THE MAP DOES NOT TELL YOU":

- W/R is per variable, not per branch, path or slot;
- a missing writer is a lead, not a finding;
- what MEMCOPY-EDIT and W-via-storage-param mean;
- the known incomplete cases;
- every claim must rest on code that was read and on tests, never on the map alone.

## 6. Spend

| Item | Cost |
|---|---|
| Calibration | US$2.60 |
| Review | about US$2.2 |
| **Total** | **about US$4.8 of the US$16 ceiling** |

## 7. Status against TSK's conditions

| Condition | Status |
|---|---|
| Calibration: record context, compaction, tokens, cost | DONE, PASS: it finished within caps and the cost was measured |
| Independent Fable challenge of the reading method | PARTIAL: cap hit. The six gaps it found are fixed. Caps check, false-alarm wording, 15-function sampling and final verdict are still open |
| R2 preparation | NOT STARTED. It waits for a completed review and for TSK's approval |

Recommendation: run a second, short Fable review pass on the fixed map and preamble-v2, covering only the open questions. The cap would be 120K new tokens, about US$2–3. That stays inside the remaining ~US$11, but it is a second run beyond the approved 120K, so it needs TSK's word.
