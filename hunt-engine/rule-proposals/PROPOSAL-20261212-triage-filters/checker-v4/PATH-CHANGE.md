# The unregistered folder-path change in attempt 2 (resolved)

**What happened.** `../checker-v3/PREREG-ATTEMPT2.md` said the case was unchanged. The checker was in fact run with a
copy of the case file (`<S>/tf-pilot/p06r2/case.json`) in which one field differed from the original case:

```
- "workspace": "<S>/tf-pilot/p06r/root/workspace"      (pilot-2 folder)
+ "workspace": "<S>/tf-pilot/p06r2/root/workspace"     (the fresh attempt-2 folder)
```

No other byte differed: the JSON was compared key by key after normalising, and only `workspace` changed. The edit
was needed because v3 read the folder only from the case file. Sentinel 1 found it; I had not stated it.

**Effect on the result: none.** The path only says where the files are. Scope, routine operations, exclusion text,
`deploy_ref`, dust and trust text were identical. The workspace contents are pinned separately: the three agent files
match `../checker-v3/retest-attempt2/agent-files.sha256`, and the frozen inputs match `pilot2/inputs/` (`Defaults.sol`
a468ac93…, `DeployRef.t.sol` 43eea346…).

**Fix in v4.**
- The checker takes `--workspace DIR`, which overrides `case["workspace"]`, so a case file is never edited to point at
  a new folder.
- A case must also carry a frozen manifest (`manifest_file` plus `manifest_sha256`, the sha256 of the manifest file's
  bytes). Every file in the workspace outside the agent's folder must match it, or the item is NONCOMPLIANT.
- The v4 Stakehouse case (`stakehouse-v4/case-v4.json`) is the committed attempt-2 input `../checker-v3/retest-inputs/case.json`,
  with three keys added (`agent_dir`, `manifest_file`, `manifest_sha256`) and nothing else changed. Its `workspace` still
  holds the placeholder `<retest root>/workspace`; the run passes the folder with `--workspace`.
- The manifest (`stakehouse-v4/manifest.json`, sha256 eeaecca1…, 697 files) was built from the clean P06 source plus the two
  pilot-2 inputs, not from the agent's folder. It equals the attempt-2 workspace minus the three agent files exactly:
  697 files, none differing, none missing.

**Rule from now on:** every change to a checker input is written into the pre-registration, however small.
