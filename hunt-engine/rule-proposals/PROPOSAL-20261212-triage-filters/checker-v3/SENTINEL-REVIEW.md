# Sentinel review of checker v3: AGREE_WITH_FIXES

Fable, capped run (`capped_agent.py`, cap 90,000, killed at the 75,000 margin after writing its verdict: 82,422 tokens,
cap held). No shell. Verdict: `sentinel/verdict.json`.

**The four defects: all resolved in the code**, each with file:line evidence. **Attempt-2 PASS: correct on the merits.**
Sentinel re-derived both harm figures by hand and confirmed the bug is distinct from A-09.

**But the checker is only sound for a cooperative agent.** Seven blocking issues, each checked against the code by me:
1. `vm.label` is not forbidden: a test can relabel the owner as `user9`, or an in-scope contract out of scope (confirmed: FORBIDDEN, line 33).
2. Privileged calls in `setUp()` or a constructor never appear in a passing test's trace.
3. The checker re-runs an agent test with `--ffi` if the output mentions ffi (confirmed, lines 49-52): command execution on the checker host. Most serious.
4. F5 can be met by the text `_deployDefaults(` in a comment, or by attacking a second instance.
5. Storage writes via forge-std `deal`/`stdstore` or aliased cheatcodes pass the static filter.
6. `faulty_line` is optional and self-declared, so F1 can be dodged; ranges use the first line only; files compare by basename.
7. `iso_guard.py` is a courtesy check, not a sandbox (a written script run with `sh`, forge ffi, computed paths).

Also noted: overshoot past the cap is not bounded by the margin in one turn; `--setting-sources project` loads a
`.claude/settings.json` from the audited folder (confirmed, capped_agent.py:58), contrary to its docstring.

**Process gap Sentinel found (mine):** the checker ran with a copy of `case.json` whose only change was `workspace`
pointing to the new folder p06r2; the pre-registration said "case unchanged" without stating that path edit.

The attempt-2 test uses none of the bypasses (no ffi, label, setUp, constructor or stdstore; its one `vm.deal` only gives the unprivileged sender `anyone` the reward ETH it sends), so the PASS stands.
Sentinel's suggested stronger control (de-register after a first reward, expect HARM 0) is not yet run.
