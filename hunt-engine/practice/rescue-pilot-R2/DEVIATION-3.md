# R2 deviation 3: the helper library was missing from rescue workspaces (12 Dec 2026)

Found and fixed during the base-reviewer stage, **before any rescue run and before anyone has seen a rescue output or
the answer key**. Base reviewers are unaffected (they do not use the library).

**Defect.** The rescue prompt (R1 `prompts/RESCUE.txt`, rule 4) tells agents to use the frozen helper library with
`import "../hvlib/HVLib.sol";` (HVActor, HVReenter: contract-account actors and re-entrancy). But:
- `pilot2.py rescue()` did not put `test/hvlib/HVLib.sol` in the rescue workspace, so such a test could not compile;
- `freeze_case2.py` froze the manifest without it, so adding it later would have made the checker reject every item
  of the case ("added outside test/triage").
The verifier's own tests build the workspace with the library before freezing (`tests/test_harm_verifier_v2.py`,
`build()`), so this was a gap in the pilot glue inherited from R1 (whose rescue runs never reached the checker).
Left alone it would bias R2 against rescue.

**Fix.**
- `tools/install_hvlib.py` (new, sha256 14c0fe234b8b2cdb6d105cf3707664b9b15311d2063dfb134e1acb13f284ee2f): copies `tools/hvlib/HVLib.sol` (pinned sha 458f6d1f…) into
  `frozen2/<case>/ws_ref/test/hvlib/`, re-freezes the manifest with `triage_filters.py --freeze`, updates
  `case.json` `manifest_sha256`. Run once per case.
- `tools/pilot2.py` `rescue()`: two added lines copy the same file into each rescue workspace. New sha256 f2be797e87fff21fa199e144834f318d65a1b5b168d4379c300d0808e6d063e2.

| Case | Manifest before | Manifest after |
|---|---|---|
| sukukfi | 3b3dcfd6… | 891bc228… |
| bitvault | 21809a0d… | 4289c394… |
| hybra | d7c54e5d… | f3de9a6c… |

**Check.** For each case, a workspace built the way `rescue()` builds it (base code + frozen harness files + library)
gives 0 problems and 0 extra files against the new manifest (`triage_filters.workspace_diff`).

Nothing else changes: same prompts, caps, limits, pass rule and grading order. FROZEN2.sha256 below supersedes the
manifest and case.json lines of the checkpoint-1 file.
