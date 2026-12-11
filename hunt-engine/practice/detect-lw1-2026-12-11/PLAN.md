# Detection candidate LW-1: lost writes (pre-registered 11 Dec 2026, before the tool or the test set exists)

**Why.** Diagnosis (practice/miss-diagnosis-2026-12-11): GTE H-01 was read by the reviewer that owned the file, executed
unobserved by four tests, and still missed. A field (`prevOrderId`) is set on a memory copy after the storage write, so
storage never holds it, while other logic reads it from storage. Class K4 ("stale, unsaved or early-captured value") is
the only missed-clue class with evidence from two contests. LW-1 targets its mechanical core.

**Candidate (one change).** A deterministic static check, `tools/lost_write.py`, run in prep. Its findings are appended
to the reviewers' existing input `stage1/static-leads.json` as leads (not claims). Nothing else in the engine changes.
It flags:
 (a) a struct/array copied from storage to memory, a field of the copy assigned, and no write-back to storage
     afterwards on that path, where that field is read from storage elsewhere; and
 (b) a storage field that is read by logic but has no write anywhere in scope (reader-without-writer).
Development examples only: GTE (code-423n4/2025-07-gte-clob @ 92a8839) and synthetic cases the tool builder writes.
The tool builder never sees the test set; the set builder never sees the tool.

**Test set (built blind, frozen before any arm runs).** Real judged High/Medium bugs from public past contests whose
root cause is a lost or unsaved write (a modified memory copy never stored, a field never persisted, a stored value
never updated where the logic assumes it is), at least 10, each with repo, vulnerable commit, file and function, and
the fixed commit where one exists. Controls: (i) each bug's fixed version; (ii) at least 10 clean real contract files
that use memory copies of storage structs correctly (near misses); (iii) at least 5 whole in-scope codebases from past
contests with no judged lost-write bug (false-alarm load). Excluded: every contest in our practice grades and sealed
runs, every project on the hub bounty list, hold-out/blind/sealed material, GTE.

**Arms (identical conditions).** On each vulnerable case's scope files: the current first-pass reviewer (prompt
01b-review.md as used now, Opus, model passed explicitly) with the current static leads, vs the same reviewer with
the same static leads plus LW-1's leads. Two runs per arm per case. The tool also runs alone on every case and control.

**Measures.**
1. Extra real bugs: cases where the candidate arm makes a claim matching the judged root cause and the current arm does
   not (matched by an independent matcher holding the key; per run, then per case by majority).
2. False alarms: LW-1 flags on fixed versions and clean controls (per file and per 1,000 lines); candidate-arm claims
   that cite an LW-1 lead and are not real (no match and not confirmed by a passing test that fails on the fixed version).
3. Cost: tokens and minutes per case for each arm; LW-1 run time.
4. Reproducibility: LW-1 output is byte-identical on two runs. Each extra detection has a forge test that passes on the
   vulnerable commit and fails on the fixed commit (where the fixed commit builds).
5. No loss: the current arm's other matched bugs are not lost in the candidate arm.

**Pass (all):** candidate catches ≥ 2 more judged bugs than current (case-level) and ≥ 25% relative gain on the set;
LW-1 flags ≤ 1 false alarm per 1,000 lines across controls (iii) and flags ≤ 20% of near-miss files (ii) and of fixed
versions; candidate-arm extra cost ≤ 15% tokens; every counted extra detection reproduces; no loss (5).
A failure is kept and reported. Nothing is registered or promoted; adoption is TSK's call.
