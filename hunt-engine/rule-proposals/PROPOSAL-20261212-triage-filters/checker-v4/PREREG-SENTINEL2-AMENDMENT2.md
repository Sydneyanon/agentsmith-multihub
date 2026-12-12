# Amendment 2 to PREREG-SENTINEL2.md: attempt 2 (written before launch)

Attempt 1 is recorded as a failure (SENTINEL2-ATTEMPT1.md) and kept.

**Unchanged:**
- the subject: every hash in PREREG-SENTINEL2.md, plus the runner from amendment 1 (15e63c47…);
- model Fable, cap 90,000 (kill at 75,000), $8 backstop, 3,600 s;
- the pass rule.

**Changed (method only):**
- **Prompt:** `sentinel2/attempt2/prompt.txt` (sha256 b470d06a50bc8a5717bd7facbc654925f54192ea6348ecf9edc43c9928d83461).
  It sets the same task with a budget discipline:
  - write verdict.json first and after every step;
  - Stakehouse first;
  - no whole-file dumps;
  - suggested attack ideas beyond the fixture.

  It adds the verdict value "INCOMPLETE" for a run that stops early.
- **Helper:** `kit/run_case.py` (sha256 0bddd38039a2bde19a6fa33ef21545073a57115f98d57c4df02ea4c5ca943b45, copy in
  `sentinel2/attempt2/`). It builds the fixture workspace, freezes the manifest, adds the reviewer's files and runs
  the checker. It contains no checking logic. It was smoke-tested on one clean item (CLAIM).
- **Folder:** a fresh folder `<S>/sentinel5/root`, the same as attempt 1's plus `kit/` and an empty `sentinel-tests/`
  (file list with hashes in `sentinel2/attempt2/folder.sha256`).

If attempt 2 also stops without covering every bypass, I report what it covered and do not retry again without TSK's word.
