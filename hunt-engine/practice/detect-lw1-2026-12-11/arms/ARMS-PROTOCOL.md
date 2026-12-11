# LW-1 reviewer comparison: frozen protocol (written before any reviewer runs, 11 Dec 2026)

This fills in the operational detail of PLAN.md (pre-registered, e458fb4). It does not change PLAN.md's measures or
pass rule. The candidate (CANDIDATE.sha256), the set (set/SHA256SUMS) and the scripts in this folder are frozen from
this commit until the comparison is graded.

## Cases
There are 11 vulnerable cases: P01, P02, P03, P04, P06, P07, P08, P09, P10, P11 and P12.
- **P05 (Marginswap) is excluded as a coverage failure, not a negative.** Two source files are missing and forge
  cannot build it, so no reviewer can write a test.
- **P03 (Astaria) runs in both arms.** LW-1 crashed on it, so the candidate arm gets no extra leads and the two arms
  have identical inputs. P03 therefore measures run-to-run noise. It can only count for the candidate if noise
  happens to favour it, and that is reported as noise.

## Shared base (identical in both arms)
For each case, the real engine (hunt-engine @ 19b2313, `engine.stage0_setup` and `engine.stage1_static`) runs once
on a hardlinked copy of the compiled tree (`make_base.py`). This gives the workspace, the scope, the money map, the
promises, the known issues and `stage1/static-leads.json` (slither, aderyn, wake and xchain). The hashes are in
`BASE-LEADS.sha256`.
- **P07:** the engine found no scope files, because its foundry.toml has no `src`. The operator wrote `scope.txt`
  from the README's in-scope table (`P07-scope.txt`) before stage 1, the same for both arms.
- **Similar-patterns:** `ai-tasks/review/similar-patterns.json` is an empty list in both arms. The findings library
  may hold these very contests, and including it would leak answers into both arms. This is a known deviation from a
  live run. It makes both arms weaker equally.

## The only difference between arms
- **Current arm:** the base `static-leads.json`, unchanged.
- **Candidate arm:** the same list plus LW-1's leads from the frozen tool output (`results/tool/raw/<case>.r1.json`),
  converted by `make_runs.py:lw1_leads`:
  - `tool: lost_write`, `check: lost-write-a|b`;
  - impact `Medium` (confidence high or medium) or `Low` (init-only);
  - the tool's own evidence text as the title.
  All leads the frozen tool emits are included, low ones too.

## Reviewers
- **Model and prompt:** Opus (set explicitly in each agent file), the engine's emitted `ai-tasks/01b-review.md`, and
  the same wrapper prompt (`WRAPPER.txt`) for every run.
- **Lenses:** run 1 is reviewer A (value flows) and run 2 is reviewer C (state over time), in both arms. That makes
  4 runs per case and 44 in all.
- **Blinding:** each run folder has a random id. The arm and case map is kept outside every reviewer's reach.
- **Isolation:** a PreToolUse guard (`guard.py`) applies to every run.
  - File tools work only inside the run folder.
  - Bash must start with `cd <run>`, use only absolute paths inside the run or the forge toolchain, and contain no
    `..`, network, interpreter, git or experiment-material reference.
  - Every decision is logged.
- **Same treatment:** runs are launched in waves that contain whole cases (all 4 runs of a case together), so time
  and machine load are the same for both arms of a case.

## Scoring (fixed now)
1. **Only claims count.**
   - A claim is an entry in `claims.json` with a forge test.
   - Leads, notes, seen-low and dropped items never count as detections.
   - Longer outputs earn nothing.
2. **Independent matcher.** A separate agent holds the key. It sees every run's claims for a case shuffled and
   labelled only by run id, never by arm. Per claim, it decides whether the claim states the judged root cause (same
   mechanism, same function or field), not just the same area.
3. **Per-case detection.** A case counts as caught by an arm if at least one of its 2 runs has a matched claim
   (primary). "Both runs matched" is reported as well.
4. **Extra real bug.**
   - The case is caught by the candidate arm and not by the current arm.
   - If both arms catch it, for example because a shared static lead points both at it, it counts for neither.
   - The reverse case (current catches, candidate misses) is a loss under PLAN measure 5.
5. **Valid and reproducible.**
   - For each extra bug, the operator re-runs the reviewer's forge test on the vulnerable code. It must pass.
   - Where a fixed version builds (P01, P07, P09 and P11 have fixed clones), the test is run there and must fail or
     not apply.
   - An extra bug counts only if it reproduces.
6. **False leads and wasted investigations.** Every candidate-arm item that cites an LW-1 lead is counted:
   - claims, seen-low entries and dropped entries;
   - an item cites a lead if it names the lead's field and location, or mentions lost_write.
   Each is classified as real (matched, or confirmed by FLAG-VERIFY as never written with effect) or not real. LW-1
   leads that reviewers spent tests on without result are counted as wasted investigations.
7. **Cost.** Agent tokens and wall minutes per run, per arm.
8. **Pass (PLAN.md, unchanged).** All of the following:
   - at least 2 more cases caught than the current arm, and at least 25% relative gain;
   - the tool-level conditions (already met, see `results/TOOL-RESULTS.md`);
   - candidate-arm extra tokens of at most 15%;
   - every counted extra detection reproduces;
   - no loss.

Sentinel (an independent agent, not the matcher) re-checks the matching, the reproduction and the diagnosis before
the report. Nothing is registered, promoted or deployed. Adoption is TSK's call.
