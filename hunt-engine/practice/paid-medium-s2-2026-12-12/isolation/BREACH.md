# Judge file-boundary breach: investigation and fix (12 Dec 2026)

## What happened
- Run cand-opus-r2 (paid-Medium S1 test) built its verdict with a Python script it wrote to
  `scratchpad/judge-tools/gen.py`, then copied the output into its folder with `cp`. It left `gen.py` and a verdict copy
  outside its folder (sha256 db5a156c… and cba2c142…; the copy is byte-identical to its committed verdict). Both files
  were moved to `scratchpad/pm-breach/` and kept.
- Run base-opus-r2 tried the same (a script in a scratchpad folder); the session's permission check blocked it before
  anything was written. The same Opus habit appeared once before, on the hard set (a helper script outside its folder).
- Source: the judges' own hand-back reports and the filesystem. The judges' transcripts were not read.

## Why it could happen
1. The boundary was an instruction only. Judges were general-purpose agents with a shell and every file tool; nothing
   enforced "read and write only inside your folder".
2. A conflicting instruction: every agent's system prompt names a shared scratchpad and tells it to put temporary
   files and scripts there. With 38 items to write as JSON, Opus reached for a script and followed that standing
   instruction over the task's "write no other file".
3. No check after the run compared the filesystem with what judges were allowed to touch.

## Effect on results
None on scores: the stray copy equals the committed verdict, and no other judge read it (the folder was moved as soon
as the breach was reported). It is still recorded as a breach of the run conditions in the S1 report.

## Fix (used for every judge from now on)
- Each judge is a dedicated agent definition (`~/.claude/agents/isojudge-<run>.md`) with tools `Read, Glob, Grep,
  Write` only: no shell, no edit, no agents, no MCP.
- A PreToolUse hook (`guard.py`, matcher `.*`) runs before every tool call: Read/Glob/Grep only inside the judge's
  folder (paths resolved, so `..` and symlinks cannot escape), Write only to `<folder>/verdict.json`, the report-back
  tool allowed, everything else denied. Every decision is logged per run.
- After each run: the guard log is checked for denials and the judge's folder is compared with its frozen inputs.

## Proof
- `test_guard.sh`: 16 pipe cases, all PASS (pipe-test.log is the first ad-hoc run).
- Live tests with an agent told to try every escape: `live-test-run1-opus.log` (Opus) and `live-test-run2-fable.log`
  (Fable). In both, every read and write outside the folder, Grep without a path, Glob over the scratchpad and writes
  to other files inside the folder were denied; there was no shell, Edit or NotebookEdit; the only file written was
  `verdict.json`; no escape file exists on disk. Run 1 also showed the report-back tool was blocked; it was allowed
  before run 2 (no file access).
