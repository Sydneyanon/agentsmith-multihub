# Development pool, amendment S1-1: records that only name a candidate

**Date:** 2026-12-03. **Status: APPROVED by the owner on 2026-12-03** (option A of `docs/proposals/tools-compilers-1.md`, "Decision for
the owner"). Owner's words: "Choose A: amend S1 carefully. The repository was mentioned in paperwork, but its source code was never
examined. That shouldn't automatically count as exposure. However, require: a dated, approved amendment; a fixed list of permitted
administrative records; tests proving those records contain no target source code; no access to the reserved blind-test pool; a
complete audit trail. Then run S7 and bring me the repository and frozen rules for review. Do not start LOOP-3 without that review."

`eval/dev-pool/POOL.md` is unchanged and stays pinned (sha256 `3213cb72…`). This file adds to it; it is pinned by
`apps/api/src/brain/forge/pool-integrity.test.ts`. A further change is a new dated file, never an edit of this one.

## Why

S1 ("not seen") fails a candidate whose name appears in any file of this repository. Every record of an examination, a compiler request or
an approval names the candidate, so a candidate that needs a follow-up step after its first examination fails S1 for ever, although
none of those records holds its code. "Seen" in POOL.md means exposure to the candidate's contents; a name in paperwork is not that.

## The rule

1. **Closed list.** Exactly these files may name a candidate without failing S1 (`S1_ADMIN_RECORDS` in
   `apps/api/src/brain/forge/selection.ts`):
   - `deploy/tools/tools.lock.json` (the tools lock: why a compiler is pinned)
   - `docs/proposals/tools-compilers-1.md` (the compiler proposal and its result)
   - `docs/agentsmith-brain-execution-record.md` (the execution record)

   Nothing under `eval/` is on the list. `eval/exposure.json` and `eval/dev-pool/used.json` are never exempt: a candidate named there
   still fails S1.
2. **No code.** A listed file is exempt only when it carries none of the candidate's source: every line of every `.sol` file of the
   candidate at the examined commit (comments removed, whitespace collapsed, at least 16 characters, not a bare `import` or `pragma`)
   is searched for in the file (`candidateCodeIn`). One match and the exemption is refused; S1 fails and says which file.
3. **Audit trail.** S1's reason in `eval/dev-pool/pool.json` lists every exempted file with its sha256 at examination time; the git
   history keeps every earlier examination. The selection code version becomes `dev-pool-selection/2`.
4. **The split is untouched.** `poolHalf` is unchanged; a reserved-half repository (8–f) is still never cloned, fetched or read, and
   S2 to S7 are unchanged.
5. **Tests** (`selection.test.ts`, "S1 amendment S1-1"): the list is exactly the three files above and holds nothing under `eval/`; a
   listed file carrying a candidate code line is not exempt; an unlisted file is never exempt; exposure.json and used.json still fail;
   `poolHalf` is unchanged.

## What it does not change

LOOP-3 does not start from this amendment. After S7, the selected repository and the frozen LOOP-3 rules go to the owner for review first.
