# Rescue pilot R1: why the agents stopped, two fixes compared, costed calibration (12 Dec 2026)

A new file. PREREG.md, INTERIM-1.md, SHA256SUMS, BASE-LEADS.sha256, the prompts, harnesses and tools are unchanged.
The pilot stays **INCOMPLETE** and ungraded. The answer key (`unseen1/sealed/`) was not opened. No agent transcript
was read: only `summary.json`, the guard logs (tool calls), `ledger.jsonl` and the files the runs wrote. No paid
model call was made for anything in this file.

**Short answer.** All seven runs were stopped by our own runner's peak-context cap, not by money or a token budget.
Whole-file reads of 65–103 KB contracts filled the context quickly. The live AgentSmith way of running reviewers
compacts instead of being killed. Both fixes are needed: B (spend caps with normal compaction) removes the kill,
and A (code map with line-range reading) keeps reading focused, so compaction is rarely needed. Local tests pass;
they say nothing about real model context use. That needs the one calibration run proposed in section 5.

## 1. Why the agents stopped (Q1)

| Run | Kind | Metered tokens* | Kill at | Processed tokens | Requests | Seconds | Exit | CLI result |
|---|---|---|---|---|---|---|---|---|
| b2ceb05 | base, sukukfi A | 147,099 | 145,000 | 1,973,699 | 24 | 272 | −15 | none |
| bd52493 | base, sukukfi C | 145,799 | 145,000 | 1,939,162 | 23 | 197 | −15 | none |
| ba708bb | base, bitvault A | 145,226 | 145,000 | 3,559,498 | 42 | 350 | −15 | none |
| b484c29 | base, bitvault C | 149,352 | 145,000 | 2,595,526 | 32 | 204 | −15 | none |
| hb20a7b | harness, sukukfi | 105,951 | 105,000 | 1,083,143 | 20 | 229 | −15 | none |
| ha99e41 | harness, bitvault | 106,509 | 105,000 | 1,350,444 | 23 | 278 | −15 | none |
| hf1899b | harness, hybra | 105,769 | 105,000 | 1,399,155 | 26 | 622 | −15 | none |

\*Runner v1 metering = the largest single context plus all output.

- **Peak-context kill: yes, all seven.** Every run crossed its kill line within one request and got SIGTERM
  (exit −15) from `tools/capped_agent.py`. None reached a CLI result, so the CLI never had a chance to compact.
  The kill line (cap 160K / 120K minus margin) is far below where the CLI compacts by default: the model's window is
  1M tokens. So under this runner compaction could never happen. Without a kill and without a set window, a run
  would instead grow toward 1M before compacting, at rising cost per request. Runner v2 therefore sets the
  compaction window explicitly.
- **Dollar or total-token budget: no.** No run ended with a `--max-budget-usd` result. Processed tokens (1.1–3.6M
  per run, mostly cache re-reads) were never capped. The ledger booked $64 at the caps. If Opus 5.5 list prices
  applied, the real cost is an estimate of about $8–11 for all seven. That is an estimate, because the CLI
  reported no cost for killed runs.
- **Inefficient reading: yes, the main cause of the fast growth.**
  - bd52493 read 421,658 bytes, about 105K tokens. That includes `ERC7575VaultUpgradeable.sol` (103 KB), paged
    four times.
  - b484c29 read 422,139 bytes, including `TroveManager.sol` (91 KB) and `BorrowerOperations.sol` (65 KB), each
    twice.
  - b2ceb05 read 227 KB. ba708bb printed code through 38 Bash calls (`cat`, `sed`, `grep`).
  - The harness runs spent theirs on forge output.
  - With one 103 KB file at about 26–30K tokens, a 160K cap leaves room for roughly three such reads plus the task
    files.
- **Not a model failure.** The three harness runs wrote working harnesses. Locally all pass `test_deploy_ref` and
  `test_oracle_sanity`, with HARM=0 and VALUE>0 after actions. They are kept and reusable. The two base runs that
  finished writing produced one claim each before the kill.

**Pilot runner vs live AgentSmith.** The engine itself never calls a model: `engine/ai_tasks.py` writes task files,
and an orchestrating session runs the reviewers.

| | Pilot runner v1 (frozen) | Live AgentSmith reviewers (as run in LW-1) |
|---|---|---|
| Process | `claude -p` in a bwrap sandbox, metered from the event stream | Agent-tool subagents of the orchestrating session |
| Context limit | killed at cap − margin (145K / 105K) | the model's window, with normal auto-compaction |
| Spend limit | the peak counts as spend; processed tokens unlimited | none per run; totals recorded after |
| LW-1 record | — | 44 runs, 6.6M tokens (about 150K per run, on the Agent tool's own basis), about 46 tool uses per run, all finished |

The pilot therefore measured a stricter regime than live AgentSmith. Its stops say nothing about whether the same
reviewers succeed when compaction is allowed.

## 2. Sizes (bytes measured; tokens estimated at bytes/4 to bytes/3.5; no local tokenizer)

| Case | In-scope files | Source bytes | ≈ tokens | Largest file | Map overview | Per-contract map, max / median | XREF (grep only) |
|---|---|---|---|---|---|---|---|
| sukukfi | 6 | 236,203 | 59–67K | 103,274 | 2,950 B (≈0.8K) | 20,221 / 6,504 B | 38,351 B |
| bitvault | 68 | 504,289 | 126–144K | 90,779 | 12,339 B (≈3.3K) | 24,634 / 1,500 B | 131,132 B |
| hybra | 30 | 283,402 | 71–81K | 55,281 | 10,262 B (≈2.8K) | 17,184 / 2,146 B | 101,951 B |

What a mapped review costs to orient is the overview plus one or two contract pages: 3–15K tokens, against 59–144K
for the source. Function bodies are then read by line range. XREF is too big to read whole on the larger cases, so
the instructions say to grep it.

## 3. The two fixes

**A. Focused-section investigation: `tools/codemap.py` (new).**
- Slither builds a map with:
  - every function, with its line range;
  - the state it writes and reads, including through internal calls, and namespaced (ERC-7201) struct fields;
  - internal and external calls, ETH sends and events;
  - string keys of key-value storage;
  - a cross-reference of every writer, reader and caller.
- The reviewer reads the overview, then the contract page, then exact line ranges (`MAP-PREAMBLE.txt`, proposed).
- Nothing is truncated: the full code stays available, and the map points at it.
- Cross-function and cross-contract links are explicit, so they come out of the map and are not left to what
  happens to be in context.

**B. Spend limits with normal compaction: `tools/capped_agent_v2.py` (new; v1 stays frozen).**
- Hard limits:
  - the CLI's own `--max-budget-usd`;
  - a cap on new tokens (uncached input + cache writes + output, which is what grows with spend under compaction);
  - a usage-priced dollar backstop;
  - a processed-token backstop;
  - a high peak backstop that sits well above the compaction window;
  - a wall-clock limit.
- It sets the CLI's auto-compaction window.
- It records peak context, new and processed tokens, requests, tool calls, compaction events, the CLI's cost, the
  usage-based cost, and which limit ended the run.

**Are both needed? Yes.**
- B alone stops the kill, but a reviewer that reads 100 KB files whole compacts repeatedly, and every compaction
  summarises away code it read. That is the "loss of cross-function reasoning" risk in another form, plus repeated
  re-reads at cost.
- A alone still runs under a runner that kills at peak: a long investigation that legitimately grows past the line
  would still die.
- With both, the expected run stays small, and the rare large one compacts instead of dying.
- Both arms of any future experiment must use the same runner and the same reading instructions.

## 4. Local results (no model calls; they test the tools, not model behaviour)

**Completeness and line ranges (T1/T2) on the three unseen cases.** Every declared function with a body is in the
map, and every range starts at its declaration:

| Case | Functions | Missing | Bad ranges |
|---|---|---|---|
| sukukfi | 173 / 173 | 0 | 0 |
| bitvault | 564 / 573 | 9 | 0 |
| hybra | 470 / 470 | 0 | 0 |

The 9 bitvault misses are multi-line interface declarations with no body.

**Cross-reasoning (T3) on the 11 LW-1 dev positives** (known, already-graded bugs; not the sealed set):
- **10 of 11 mapped.**
- **P03 not mappable.** Slither 0.11.6 crashes on it. LW-1's own Slither tool has no P03 result either.
- **In all 10 mapped cases:**
  - the root-cause function is in the map with its exact line range;
  - its field is in the cross-reference with its other writers and readers;
  - callers are listed where any exist (P06, P07, P10 and P11 are external entry points with none).
- **Function-to-field links.** Seven cases link the function to the field.
  - P04 and P12 are lost writes, and the map shows exactly that: the field is written elsewhere (or nowhere) and
    not by this function.
  - P07 uses key-value storage. The map now lists the `.minipoolCount` key with its writers
    (`increaseMinipoolCount`, `decreaseMinipoolCount`), and the faulty function is not among them.

T3 found three bugs in my first version of codemap, now fixed:
- Internal calls were dropped under Slither 0.11, which also broke propagation of namespaced fields.
- Variables of a storage parent whose file sorts later were never recorded.
- Key-value storage keys were invisible.

The earlier map sizes I reported were from the buggy version. The table above is from the fixed one.

**Runner v2 against scripted fake CLIs (`diagnosis/runner-test/`)**:
- A compaction run finishes, counting 5 compactions and 20 tool calls.
- The CLI's dollar cap ends a run cleanly (`cli_error_max_budget_usd`).
- Each other limit stops a run as designed:

| Limit | Stopped at | Set to |
|---|---|---|
| New-tokens cap | 310,200 | 300,000 |
| Usage-dollar backstop | $0.50 | $0.50 |
| Processed backstop | 1,029,501 | 1,000,000 |
| Peak backstop | 200,000 | 200,000 |

  Overshoot is at most one request.
- The compaction settings reach the sandbox, and no host secret does.

**What this does not show.**
- Whether the CLI's compaction-window settings behave as named: found in the CLI build, not verified.
- How much context a real reviewer uses with the map.
- Whether detection quality and false alarms hold.

Only a model run can show the first two, and only a graded experiment the third.

## 5. Proposals (not authorised; nothing below has been run)

**5a. One calibration run (max 300K tokens)**

| Item | Proposal |
|---|---|
| Contest | LW-1 dev case P11, Venus Prime 2023-09 (824 KB, largest file 72 KB): bigger than any unseen case, already graded, unrelated to the unseen protocols. Not an unseen case, so nobody sees unseen-case output before a graded run. |
| Task | The engine's first-pass reviewer task (`01b-review.md`, lens A) with the frozen wrapper plus `MAP-PREAMBLE.txt`. The engine stages and the map are built locally beforehand, at no cost. |
| Model | Opus (`claude-opus-5-5`) |
| Runner | `capped_agent_v2.py --cap-new 300000 --budget-usd 12 --price 4,5,0.2,20 --cap-processed 8000000 --compact-window 160000 --peak-backstop 220000 --max-seconds 3600` |
| The 300K | Counted as new tokens (uncached input + cache writes + output). Counted as processed tokens, 300K would stop a run after about four requests, before any compaction could be observed. |
| Worst-case spend | All 300K as output is $6; 8M cache re-reads is $1.6; so about $7.6. The $12 CLI cap and the same usage-based backstop sit above that. The expected cost is $3–5. |
| Measured | Peak context, compaction events, new and processed tokens, requests, tool calls, CLI and usage cost, which limit ended it, and from the tool-call log: whole-file reads over 25 KB, line-range reads, map pages consulted. |
| Not done | No grading, no answer key, no checker or judge. Claims are kept unread for anything except a count. |
| Success means | Finishes inside the caps with at least one compaction or a peak under the window, and no forced stop. Any other outcome is reported as-is, with no re-run without TSK's word. |

**5b. One independent review (max 120K tokens)**

| Item | Proposal |
|---|---|
| Reviewer | Fable (`claude-fable-5-2`), runner v2, `--cap-new 120000 --budget-usd 8 --price 8,10,0.2,40` |
| Given | `codemap.py`, `capped_agent_v2.py`, `MAP-PREAMBLE.txt`, the test scripts and their raw outputs (`diagnosis/`), the sukukfi map, the pilot's `summary.json` files and the calibration's summary and tool-call counts. Not this document or my conclusions. |
| Asked | Does map-first, line-range reading risk missing cross-function or cross-contract bugs? Where is the map wrong or misleading? Do the instructions invite false alarms (for example, trusting the map over the code)? Are the caps enforced as described? Verdict: accept / accept with changes / reject, each point with file and line. |
| Spend | 120K all as Fable output would be $4.8; the expected cost is $2–4. |

**After both, if TSK approves:** a new pre-registration, R2. It is a new experiment; R1 keeps its INCOMPLETE result.
- Both arms use runner v2 and the same reading instructions.
- It keeps R1's false-alarm limits L1–L5 and the acceptance requirements TSK set:
  - same or better detection;
  - no unacceptable rise in false alarms;
  - no loss of cross-function or cross-contract reasoning;
  - reproducible;
  - independently assessed.
- Its budget is set from the calibration's measured figures.

## 6. Files

- **Changed:**
  - `tools/codemap.py` (new);
  - `tools/capped_agent_v2.py` (new; imports the frozen v1);
  - `practice/rescue-pilot-R1/diagnosis/` holds `MAP-PREAMBLE.txt`, the test scripts, the fake CLIs and the
    results.
- **Unchanged:**
  - the pilot's preregistration, hashes, prompts, harness outputs and base runs;
  - the sealed key.
