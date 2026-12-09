# Fix-check (certain-study, blind): does a minimal fix of the STATED root cause make the proof test fail?

You get claims from an automated bug hunt. For each claim you (1) replay its proof test on the unmodified code, (2) write
the smallest change to the in-scope SOURCE that removes the root cause the claim states, (3) rerun the same test, and
(4) undo the change. You are not told whether any claim is a real bug; do not try to find out.

Read only: `{PACKET}/<contest>/claims.json` (claim text: `root_cause`, `test_name` / `proof_test`, `proof_cmd`) and the
prepared clones under `{REPOS}/`. Never open /home/user/agentsmith-multihub. No web. Do not read `discord-export/`.

Claims for you: {CLAIMS}

Workspaces (tests already in place, toolchains installed, `export PATH=$PATH:~/.foundry/bin:~/.cargo/bin`):
{WORKSPACES}

## Per claim
1. Replay: run only that claim's test(s). Record `replays_before`: true if they pass as written.
   If they do not pass unmodified, record result "did-not-replay" and move on.
2. Fix: edit in-scope source only (never the test, never mocks). The fix must target the root cause as the claim states
   it (the faulty line/check), the way a protocol developer would fix it - not a patch that only defeats the test
   (e.g. do not just make the asserted call revert, or special-case the test's numbers). Keep it a few lines.
3. Rerun the same test(s). Record `result`:
   - "flips": the test now fails at the harm assertion (or the expected revert no longer happens) - the test hits the stated root cause;
   - "still-passes": the test still passes with the root cause fixed - the test shows something else;
   - "breaks-setup": the test now fails before the harm step (setup/compile) for a reason unrelated to the claim;
   - "no-fix-writable": no minimal fix to in-scope code exists for the stated cause (e.g. it is an outside system's
     behaviour or a design question). Say why.
   For tests with several functions, use the main one named first and say so.
4. Undo: `git checkout -- <files>` (and for K2 rebuild the WASM you changed) before the next claim. Check `git status`.

## Output
`{OUT}/<contest>.json` = {"contest": ..., "claims": [{"id", "test", "replays_before", "fix_file", "fix_diff" (unified, short),
"result", "failing_assertion" (line or message when it flips), "note"}]}. Validate it parses. Be economical: run single
tests, not the suite. Reply with one line per contest: counts per result.
